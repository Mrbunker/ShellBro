use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::{Emitter, Manager};

const MIN_WIDTH: f64 = 560.0;
const MIN_HEIGHT: f64 = 420.0;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
struct State {
    width: f64,
    height: f64,
    x: f64,
    y: f64,
}
impl State {
    fn valid(&self) -> bool {
        [self.width, self.height, self.x, self.y]
            .iter()
            .all(|value| value.is_finite())
            && self.width >= MIN_WIDTH
            && self.height >= MIN_HEIGHT
    }
    fn load(path: &Path) -> Option<Self> {
        std::fs::read(path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok())
            .filter(Self::valid)
    }
    fn save(&self, path: &Path) -> Result<(), String> {
        if !self.valid() {
            return Ok(());
        }
        if let Some(directory) = path.parent() {
            std::fs::create_dir_all(directory).map_err(|e| e.to_string())?;
        }
        let temporary = path.with_extension("tmp");
        std::fs::write(
            &temporary,
            serde_json::to_vec(self).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        std::fs::rename(temporary, path).map_err(|e| e.to_string())
    }
}

pub fn on_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if !matches!(
        event,
        tauri::WindowEvent::Resized(_)
            | tauri::WindowEvent::Moved(_)
            | tauri::WindowEvent::CloseRequested { .. }
    ) || window.is_minimized().unwrap_or(true)
        || window.is_maximized().unwrap_or(true)
        || window.is_fullscreen().unwrap_or(true)
    {
        return;
    }
    let result = (|| -> Result<(), String> {
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let size = window
            .inner_size()
            .map_err(|e| e.to_string())?
            .to_logical::<f64>(scale);
        let position = window
            .outer_position()
            .map_err(|e| e.to_string())?
            .to_logical::<f64>(scale);
        State {
            width: size.width,
            height: size.height,
            x: position.x,
            y: position.y,
        }
        .save(
            &window
                .app_handle()
                .path()
                .app_data_dir()
                .map_err(|e| e.to_string())?
                .join("state/settings-window.json"),
        )
    })();
    if let Err(error) = result {
        eprintln!("保存设置窗口位置失败：{error}");
    }
}

fn show(app: &tauri::AppHandle, category: String) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("settings") {
        window.unminimize().map_err(|e| e.to_string())?;
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        app.emit_to(
            "settings",
            "settings-response",
            serde_json::json!({"category": category}),
        )
        .map_err(|e| e.to_string())?;
        return Ok(());
    }
    let saved = app
        .path()
        .app_data_dir()
        .ok()
        .and_then(|directory| State::load(&directory.join("state/settings-window.json")));
    let dev_origin = app.config().build.dev_url.as_ref().map(|url| url.origin());
    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        "settings",
        tauri::WebviewUrl::App("settings.html".into()),
    )
    .title("设置 — ShellBro")
    .inner_size(
        saved.map_or(760.0, |state| state.width),
        saved.map_or(620.0, |state| state.height),
    )
    .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
    .on_navigation(move |url| {
        url.path() == "/settings.html"
            && (url.scheme() == "tauri"
                || url.host_str() == Some("tauri.localhost")
                || (cfg!(debug_assertions) && dev_origin.as_ref() == Some(&url.origin())))
    })
    .resizable(true)
    .visible(false);
    if let Some(state) = saved.filter(|state| {
        app.available_monitors()
            .unwrap_or_default()
            .iter()
            .any(|monitor| {
                let position = monitor.position().to_logical::<f64>(monitor.scale_factor());
                let size = monitor.size().to_logical::<f64>(monitor.scale_factor());
                state.x + 80.0 > position.x
                    && state.x < position.x + size.width - 80.0
                    && state.y >= position.y
                    && state.y < position.y + size.height - 40.0
            })
    }) {
        builder = builder.position(state.x, state.y);
    } else {
        builder = builder.center();
    }
    let window = builder.build().map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn show_settings(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    category: Option<String>,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    let (tx, rx) = std::sync::mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = tx.send(show(&handle, category.unwrap_or_else(|| "general".into())));
    })
    .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn close_settings(app: tauri::AppHandle, webview: tauri::Webview) -> Result<(), String> {
    crate::require_shell(&webview)?;
    if let Some(window) = app.get_window("settings") {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn saved_geometry_survives_reopening_and_invalid_geometry_keeps_last_state() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("state/settings-window.json");
        assert_eq!(State::load(&path), None);
        let saved = State {
            width: 620.0,
            height: 480.0,
            x: -500.0,
            y: 120.0,
        };
        saved.save(&path).unwrap();
        assert_eq!(State::load(&path), Some(saved));
        State {
            width: 0.0,
            ..saved
        }
        .save(&path)
        .unwrap();
        assert_eq!(State::load(&path), Some(saved));
        std::fs::write(&path, "{}").unwrap();
        assert_eq!(State::load(&path), None);
    }
}
