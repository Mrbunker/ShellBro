use crate::window_state::{WindowSize, MIN_HEIGHT, MIN_WIDTH};
use tauri::{LogicalPosition, Manager, WebviewUrl};

pub fn on_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() == "settings" {
        crate::settings_window::on_event(window, event);
        return;
    }
    if window.label() != "main" {
        return;
    }
    if matches!(event, tauri::WindowEvent::Destroyed) {
        if let Some(settings) = window.app_handle().get_window("settings") {
            let _ = settings.close();
        }
    }
    let tauri::WindowEvent::Resized(size) = event else {
        return;
    };
    // Preserve the normal window size when minimizing or entering fullscreen/maximized mode.
    if window.is_minimized().unwrap_or(true)
        || window.is_maximized().unwrap_or(true)
        || window.is_fullscreen().unwrap_or(true)
    {
        return;
    }
    let result = (|| -> Result<(), String> {
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let size = size.to_logical::<f64>(scale);
        let directory = window
            .app_handle()
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?;
        WindowSize {
            width: size.width,
            height: size.height,
        }
        .save(&directory.join("state/window-size.json"))
    })();
    if let Err(error) = result {
        eprintln!("保存窗口尺寸失败：{error}");
    }
}

pub fn create(app: &tauri::AppHandle) -> tauri::Result<()> {
    if app.get_window("main").is_some() {
        return Ok(());
    }
    let saved_size = app
        .path()
        .app_data_dir()
        .ok()
        .map(|directory| WindowSize::load(&directory.join("state/window-size.json")))
        .unwrap_or_default();
    let builder = tauri::window::WindowBuilder::new(app, "main")
        .title("ShellBro")
        .inner_size(saved_size.width, saved_size.height)
        .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
        .visible(false);
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    let window = builder.build()?;
    let size = window
        .inner_size()?
        .to_logical::<f64>(window.scale_factor()?);
    window.add_child(
        tauri::webview::WebviewBuilder::new("shell", WebviewUrl::App("index.html".into()))
            .auto_resize(),
        LogicalPosition::new(0.0, 0.0),
        size,
    )?;
    let current = app
        .state::<crate::browser_state::BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .current
        .clone();
    crate::browser::create_view(app, &window, current).map_err(tauri::Error::Anyhow)?;
    window.show()?;
    window.set_focus()?;
    Ok(())
}
