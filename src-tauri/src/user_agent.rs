use serde::{Deserialize, Serialize};
use tauri::{Manager, Webview};

pub const DESKTOP_SAFARI: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";
pub const MOBILE_SAFARI: &str = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Desktop,
    Mobile,
}
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct Configuration {
    pub mode: Mode,
    pub agent: Option<String>,
}

pub fn load(app: &tauri::AppHandle) -> Configuration {
    app.path()
        .app_data_dir()
        .ok()
        .and_then(|path| std::fs::read(path.join("user-agent.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn agent(config: &Configuration) -> Option<&str> {
    #[cfg(target_os = "macos")]
    {
        Some(if config.mode == Mode::Mobile {
            MOBILE_SAFARI
        } else {
            DESKTOP_SAFARI
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        if config.mode == Mode::Mobile {
            Some(config.agent.as_deref().unwrap_or(MOBILE_SAFARI))
        } else {
            None
        }
    }
}

#[tauri::command]
pub async fn get_browser_ua(app: tauri::AppHandle, webview: Webview) -> Result<Mode, String> {
    crate::require_shell(&webview)?;
    Ok(load(&app).mode)
}

#[tauri::command]
pub async fn set_browser_ua(
    app: tauri::AppHandle,
    webview: Webview,
    mode: Mode,
    mobile_agent: String,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    if mobile_agent.len() > 1024 || mobile_agent.contains(['\r', '\n', '\0']) {
        return Err("UA 格式不正确".into());
    }
    let config = Configuration {
        mode,
        agent: (mode == Mode::Mobile).then_some(mobile_agent),
    };
    let browser = app.get_webview("browser");
    #[cfg(target_os = "macos")]
    if let Some(browser) = browser {
        let value = agent(&config).unwrap().to_owned();
        let (tx, rx) = std::sync::mpsc::channel();
        browser
            .with_webview(move |platform| {
                // Tauri runs this callback on the main thread; the pointer is its live WKWebView.
                unsafe {
                    let view: &objc2_web_kit::WKWebView = &*platform.inner().cast();
                    view.setCustomUserAgent(Some(&objc2_foundation::NSString::from_str(&value)));
                }
                let _ = tx.send(());
            })
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?;
        browser.reload().map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(browser) = browser {
        let url = browser.url().map_err(|e| e.to_string())?;
        let page = {
            let state = app.state::<crate::browser_state::BrowserState>();
            let state = state.0.lock().unwrap();
            crate::browser_state::ClosedPage {
                url: url.to_string(),
                home: crate::browser::is_home(&app, &url),
                zoom: state.session.zoom,
            }
        };
        let window = webview.window();
        let window_handle = window.clone();
        let app_handle = app.clone();
        let selected = config.clone();
        let (tx, rx) = std::sync::mpsc::channel();
        window
            .run_on_main_thread(move || {
                let result = (|| -> Result<(), String> {
                    browser.close().map_err(|e| e.to_string())?;
                    crate::browser::create_view_with_ua(
                        &app_handle,
                        &window_handle,
                        Some(page),
                        &selected,
                    )
                    .map_err(|e| e.to_string())
                })();
                let _ = tx.send(result);
            })
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())??;
    }
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    std::fs::write(
        directory.join("user-agent.json"),
        serde_json::to_vec(&config).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ua_mode_serializes_and_mobile_safari_identifies_an_iphone() {
        assert_eq!(serde_json::to_string(&Mode::Mobile).unwrap(), "\"mobile\"");
        assert!(serde_json::from_str::<Mode>("\"unknown\"").is_err());
        assert!(MOBILE_SAFARI.contains("iPhone") && MOBILE_SAFARI.contains("Mobile/"));
        assert!(DESKTOP_SAFARI.contains("Macintosh") && !DESKTOP_SAFARI.contains("Mobile/"));
    }
}
