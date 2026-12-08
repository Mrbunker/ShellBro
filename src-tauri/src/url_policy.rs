use crate::browser_state::OpenMode;
use tauri::Manager;
pub const CAPTURE: &str = include_str!(concat!(env!("OUT_DIR"), "/url-policy.js"));
const MARKER: &str = "/*shell-browser-open-mode*/";
pub fn flag(mode: OpenMode) -> String {
    format!(
        "{MARKER}window.__shellBrowserOpenMode={};",
        serde_json::to_string(&mode).unwrap()
    )
}
pub fn apply(app: &tauri::AppHandle, mode: OpenMode) -> Result<(), String> {
    let Some(view) = app.get_webview("browser") else {
        return Ok(());
    };
    let value = serde_json::to_string(&mode).unwrap();
    view.eval(format!("window.__shellBrowserOpenMode={value};for(let i=0;i<window.frames.length;i++)window.frames[i].postMessage({{type:'shell-browser-open-mode',mode:{value}}},'*');")).map_err(|e|e.to_string())?;
    #[cfg(target_os = "macos")]
    crate::native_scripts::replace(&view, MARKER, flag(mode), false)?;
    Ok(())
}
