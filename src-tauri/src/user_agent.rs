use serde::{Deserialize, Serialize};
#[cfg(not(target_os = "macos"))]
use tauri::Manager;
use tauri::Webview;

pub const DESKTOP_SAFARI: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";
pub const MOBILE_SAFARI: &str = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Desktop,
    Mobile,
    Custom,
}
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct Configuration {
    pub mode: Mode,
    pub agent: Option<String>,
    #[serde(default, rename = "customAgent")]
    pub custom_agent: Option<String>,
}

pub fn load(app: &tauri::AppHandle) -> Configuration {
    let config = crate::config_store::general(app).unwrap_or_default();
    Configuration {
        mode: config
            .get("userAgentMode")
            .and_then(|v| serde_json::from_value(v.clone()).ok())
            .unwrap_or_default(),
        agent: config
            .get("mobileUserAgent")
            .and_then(|v| v.as_str())
            .map(str::to_owned),
        custom_agent: config
            .get("customUserAgent")
            .and_then(|v| v.as_str())
            .map(str::to_owned),
    }
}

pub fn agent(config: &Configuration) -> Option<&str> {
    if config.mode == Mode::Custom {
        if let Some(value) = config
            .custom_agent
            .as_deref()
            .filter(|value| !value.is_empty())
        {
            return Some(value);
        }
    }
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
pub async fn get_browser_ua_config(
    app: tauri::AppHandle,
    webview: Webview,
) -> Result<Configuration, String> {
    crate::require_shell(&webview)?;
    Ok(load(&app))
}

#[tauri::command]
pub async fn set_browser_ua(
    app: tauri::AppHandle,
    webview: Webview,
    mode: Mode,
    mobile_agent: String,
    custom_agent: Option<String>,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    if mobile_agent.len() > 1024 || mobile_agent.contains(['\r', '\n', '\0']) {
        return Err("UA 格式不正确".into());
    }
    let custom_agent = custom_agent
        .or_else(|| load(&app).custom_agent)
        .map(|value| value.trim().to_owned());
    if custom_agent
        .as_ref()
        .is_some_and(|value| value.len() > 1024 || value.contains(['\r', '\n', '\0']))
    {
        return Err("自定义 UA 格式不正确".into());
    }
    if mode == Mode::Custom && custom_agent.as_ref().is_none_or(|value| value.is_empty()) {
        return Err("请输入自定义 UA".into());
    }
    let config = Configuration {
        mode,
        agent: (mode == Mode::Mobile).then_some(mobile_agent),
        custom_agent,
    };
    crate::config_store::update_general(
        &app,
        &[
            (
                "mobileUserAgent",
                serde_json::to_value(config.agent).map_err(|e| e.to_string())?,
            ),
            (
                "userAgentMode",
                serde_json::to_value(config.mode).map_err(|e| e.to_string())?,
            ),
            (
                "customUserAgent",
                serde_json::to_value(config.custom_agent.unwrap_or_default())
                    .map_err(|e| e.to_string())?,
            ),
        ],
    )?;
    crate::site_settings::refresh_current(&app).await
}

#[cfg(not(target_os = "macos"))]
pub async fn recreate_at(app: &tauri::AppHandle, url: tauri::Url) -> Result<(), String> {
    let Some(browser) = app.get_webview("browser") else {
        return Ok(());
    };
    let zoom = app
        .state::<crate::browser_state::BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .zoom;
    let page = crate::browser_state::ClosedPage {
        home: crate::browser::is_home(app, &url),
        url: url.to_string(),
        zoom,
    };
    let config = load(app);
    let handle = app.clone();
    let window = app.get_window("main").ok_or("主窗口尚未就绪")?;
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| {
            browser.close().map_err(|error| error.to_string())?;
            crate::browser::create_view_with_ua(&handle, &window, Some(page), &config)
                .map_err(|error| error.to_string())
        })();
        let _ = tx.send(result);
    })
    .map_err(|error| error.to_string())?;
    rx.recv().map_err(|error| error.to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn global_custom_agent_persists_and_presets_keep_its_value() {
        let mut config = Configuration {
            mode: Mode::Custom,
            agent: None,
            custom_agent: Some("Global/1".into()),
        };
        assert_eq!(agent(&config), Some("Global/1"));
        let restored: Configuration =
            serde_json::from_slice(&serde_json::to_vec(&config).unwrap()).unwrap();
        assert_eq!(restored.custom_agent.as_deref(), Some("Global/1"));
        config.mode = Mode::Mobile;
        assert_eq!(agent(&config), Some(MOBILE_SAFARI));
        assert_eq!(config.custom_agent.as_deref(), Some("Global/1"));
        let legacy: Configuration =
            serde_json::from_str(r#"{"mode":"desktop","agent":null}"#).unwrap();
        assert_eq!(legacy.custom_agent, None);
    }
    #[test]
    fn ua_mode_serializes_and_mobile_safari_identifies_an_iphone() {
        assert_eq!(serde_json::to_string(&Mode::Mobile).unwrap(), "\"mobile\"");
        assert!(serde_json::from_str::<Mode>("\"unknown\"").is_err());
        assert!(MOBILE_SAFARI.contains("iPhone") && MOBILE_SAFARI.contains("Mobile/"));
        assert!(DESKTOP_SAFARI.contains("Macintosh") && !DESKTOP_SAFARI.contains("Mobile/"));
    }
}
