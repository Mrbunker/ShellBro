use crate::browser_state::{next_zoom, BrowserState, ClosedPage};
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager};

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub action: String,
    pub query: Option<String>,
    pub backwards: Option<bool>,
    pub request_id: Option<u64>,
}
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FindResult {
    query: String,
    found: bool,
    request_id: u64,
}

pub async fn perform(app: &tauri::AppHandle, request: Request) -> Result<(), String> {
    match request.action.as_str() {
        "close" => {
            if let Some(view) = app.get_webview("browser") {
                let url = view.url().map_err(|e| e.to_string())?;
                // The local conversation is part of the main window, not an open tab.
                if crate::browser::is_home(app, &url) {
                    if let Some(window) = app.get_window("main") {
                        window.close().map_err(|e| e.to_string())?;
                    }
                    return Ok(());
                }
                let state = app.state::<BrowserState>();
                let mut state = state.0.lock().unwrap();
                let page = ClosedPage {
                    url: url.to_string(),
                    home: false,
                    zoom: state.session.zoom,
                };
                state.generation += 1;
                state.session.close(page);
                state.session.save(app)?;
                drop(state);
                view.close().map_err(|e| e.to_string())?;
                app.emit_to("shell", "browser-closed", ())
                    .map_err(|e| e.to_string())?;
            } else if let Some(window) = app.get_window("main") {
                window.close().map_err(|e| e.to_string())?;
            }
            return Ok(());
        }
        "reopen" => {
            let state = app.state::<BrowserState>();
            let page = {
                let mut state = state.0.lock().unwrap();
                let page = state.session.closed.pop();
                state.session.save(app)?;
                page
            };
            if let Some(page) = page {
                let existed = app.get_webview("browser").is_some();
                {
                    let mut state = state.0.lock().unwrap();
                    state.session.current = Some(page.clone());
                    state.session.zoom = page.zoom;
                }
                crate::browser::ensure_view(app, page.clone()).await?;
                if existed {
                    if page.home {
                        let shell = app.get_webview("shell").ok_or("外壳尚未就绪")?;
                        let url = shell
                            .url()
                            .map_err(|e| e.to_string())?
                            .join("start.html")
                            .map_err(|e| e.to_string())?;
                        crate::browser::navigate_inside(app, url).await?;
                    } else {
                        crate::browser::navigate_inside(
                            app,
                            tauri::Url::parse(&page.url).map_err(|e| e.to_string())?,
                        )
                        .await?;
                    }
                }
                if let Some(view) = app.get_webview("browser") {
                    view.set_zoom(page.zoom).map_err(|e| e.to_string())?;
                    view.set_focus().map_err(|e| e.to_string())?;
                }
                let _ = app.emit_to("shell", "browser-opened", page.home);
            }
            return Ok(());
        }
        "focus-shell" => {
            if let Some(view) = app.get_webview("shell") {
                view.set_focus().map_err(|e| e.to_string())?;
            }
            return Ok(());
        }
        "focus-page" => {
            if let Some(view) = app.get_webview("browser") {
                view.set_focus().map_err(|e| e.to_string())?;
            }
            return Ok(());
        }
        _ => {}
    }
    let Some(view) = app.get_webview("browser") else {
        return Ok(());
    };
    match request.action.as_str() {
        "reload" => view.reload().map_err(|e| e.to_string()),
        "zoom-in" | "zoom-out" | "zoom-reset" => {
            let state = app.state::<BrowserState>();
            let state = state.0.lock().unwrap();
            let zoom = if request.action == "zoom-reset" {
                1.0
            } else {
                next_zoom(state.session.zoom, request.action == "zoom-in")
            };
            drop(state);
            view.set_zoom(zoom).map_err(|e| e.to_string())?;
            let state = app.state::<BrowserState>();
            let mut state = state.0.lock().unwrap();
            state.session.zoom = zoom;
            if let Some(current) = state.session.current.as_mut() {
                current.zoom = zoom;
            }
            state.session.save(app)?;
            let _ = app.emit_to("shell", "zoom-changed", zoom);
            Ok(())
        }
        "top" | "bottom" => {
            #[cfg(target_os = "macos")]
            {
                let top = request.action == "top";
                view.with_webview(move |platform| unsafe {
                    let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
                    // Standard Cocoa commands preserve WebKit's focused editor
                    // and scroll-container behavior without inspecting the DOM.
                    let selector = if top {
                        objc2::sel!(moveToBeginningOfDocument:)
                    } else {
                        objc2::sel!(moveToEndOfDocument:)
                    };
                    page.tryToPerform_with(selector, None);
                })
                .map_err(|e| e.to_string())
            }
            #[cfg(not(target_os = "macos"))]
            {
                let top = request.action == "top";
                let script = format!(
                    r#"(()=>{{const a=document.activeElement;if(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA')&&typeof a.selectionStart==='number'){{const p={};a.setSelectionRange(p,p);return;}}if(a?.isContentEditable){{window.getSelection()?.modify('move','{}','documentboundary');return;}}let node=a;while(node&&node!==document.body){{if(node.scrollHeight>node.clientHeight&&/(auto|scroll)/.test(getComputedStyle(node).overflowY))break;node=node.parentElement;}}const target=node&&node!==document.body?node:document.scrollingElement;if(target)target.scrollTop={};}})();"#,
                    if top { "0" } else { "a.value.length" },
                    if top { "backward" } else { "forward" },
                    if top { "0" } else { "target.scrollHeight" }
                );
                view.eval(script).map_err(|e| e.to_string())
            }
        }
        "back" | "forward" | "force-reload" | "find" => {
            #[cfg(target_os = "macos")]
            {
                let action = request.action;
                let query = request.query.unwrap_or_default();
                let backwards = request.backwards.unwrap_or(false);
                let request_id = request.request_id.unwrap_or(0);
                let handle = app.clone();
                view.with_webview(move |platform| unsafe {
                    let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
                    match action.as_str() {
                        "back" | "forward" => {
                            if action == "back" {
                                page.goBack();
                            } else {
                                page.goForward();
                            }
                        }
                        "force-reload" => {
                            page.reloadFromOrigin();
                        }
                        "find" => {
                            let configuration = objc2_web_kit::WKFindConfiguration::new(
                                objc2::MainThreadMarker::new()
                                    .expect("WebView callback runs on main thread"),
                            );
                            configuration.setBackwards(backwards);
                            configuration.setWraps(true);
                            configuration.setCaseSensitive(false);
                            let value = objc2_foundation::NSString::from_str(&query);
                            let done = block2::RcBlock::new(
                                move |result: std::ptr::NonNull<objc2_web_kit::WKFindResult>| {
                                    let found = result.as_ref().matchFound();
                                    let _ = handle.emit_to(
                                        "shell",
                                        "find-result",
                                        FindResult {
                                            query: query.clone(),
                                            found,
                                            request_id,
                                        },
                                    );
                                },
                            );
                            page.findString_withConfiguration_completionHandler(
                                &value,
                                Some(&configuration),
                                &done,
                            );
                        }
                        _ => {}
                    }
                })
                .map_err(|e| e.to_string())
            }
            #[cfg(not(target_os = "macos"))]
            {
                match request.action.as_str() {
                    "back" => view.eval("history.back()"),
                    "forward" => view.eval("history.forward()"),
                    "force-reload" => view.reload(),
                    "find" => {
                        let query = serde_json::to_string(&request.query.unwrap_or_default())
                            .map_err(|e| e.to_string())?;
                        view.eval(format!(
                            "window.find({query},false,{})",
                            request.backwards.unwrap_or(false)
                        ))
                    }
                    _ => Ok(()),
                }
                .map_err(|e| e.to_string())
            }
        }
        _ => Err("不支持的浏览器操作".into()),
    }
}
#[tauri::command]
pub async fn browser_action(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    request: Request,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    perform(&app, request).await
}
