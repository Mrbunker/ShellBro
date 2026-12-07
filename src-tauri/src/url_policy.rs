use crate::browser_state::OpenMode;
use tauri::Manager;
pub const CAPTURE: &str = include_str!("url_policy.js");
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
    {
        let source = flag(mode);
        view.with_webview(move |platform| unsafe {
            use objc2::MainThreadOnly;
            let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
            let controller = page.configuration().userContentController();
            let scripts = controller.userScripts();
            controller.removeAllUserScripts();
            for script in scripts.iter() {
                if !script.source().to_string().contains(MARKER) {
                    controller.addUserScript(&script);
                }
            }
            let script = objc2_web_kit::WKUserScript::initWithSource_injectionTime_forMainFrameOnly(
                objc2_web_kit::WKUserScript::alloc(
                    objc2::MainThreadMarker::new().expect("WebView callback runs on main thread"),
                ),
                &objc2_foundation::NSString::from_str(&source),
                objc2_web_kit::WKUserScriptInjectionTime::AtDocumentStart,
                false,
            );
            controller.addUserScript(&script);
        })
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}
