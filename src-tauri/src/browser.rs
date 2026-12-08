use crate::browser_bounds;
use crate::browser_state::{BrowserState, ClosedPage, OpenMode, Visit};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, LogicalPosition, LogicalSize, Manager};

pub struct BrowserVisibility(pub AtomicBool);

pub fn require_shell(webview: &tauri::Webview) -> Result<(), String> {
    if matches!(webview.label(), "shell" | "settings") {
        Ok(())
    } else {
        Err("Only the local shell can control the browser".into())
    }
}

pub fn is_home(app: &tauri::AppHandle, url: &tauri::Url) -> bool {
    is_app_page(url, "/start.html", dev_url(app))
}
fn dev_url(app: &tauri::AppHandle) -> Option<&tauri::Url> {
    if tauri::is_dev() {
        app.config().build.dev_url.as_ref()
    } else {
        None
    }
}
fn is_app_page(url: &tauri::Url, path: &str, dev_url: Option<&tauri::Url>) -> bool {
    let packaged = if cfg!(any(windows, target_os = "android")) {
        matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost")
    } else {
        url.scheme() == "tauri" && url.host_str() == Some("localhost")
    };
    url.path() == path
        && url.username().is_empty()
        && url.password().is_none()
        && ((packaged && url.port().is_none())
            || dev_url.is_some_and(|local| local.origin() == url.origin()))
}
pub fn is_history(app: &tauri::AppHandle, url: &tauri::Url) -> bool {
    is_app_page(url, "/history.html", dev_url(app))
}
fn record_visit(app: &tauri::AppHandle, url: &tauri::Url, title: String) {
    if !matches!(url.scheme(), "http" | "https") || is_home(app, url) || is_history(app, url) {
        return;
    }
    let state = app.state::<BrowserState>();
    let mut state = state.0.lock().unwrap();
    state.session.visit(url.to_string(), title);
    let _ = state.session.save(app);
}
pub fn create_view(
    app: &tauri::AppHandle,
    window: &tauri::Window,
    page: Option<ClosedPage>,
) -> Result<(), anyhow::Error> {
    let ua = crate::user_agent::load(app);
    create_view_with_ua(app, window, page, &ua)
}
pub fn create_view_with_ua(
    app: &tauri::AppHandle,
    window: &tauri::Window,
    page: Option<ClosedPage>,
    ua: &crate::user_agent::Configuration,
) -> Result<(), anyhow::Error> {
    let home = page.as_ref().is_none_or(|page| page.home);
    let zoom = page.as_ref().map_or(1.0, |page| page.zoom);
    let url = if home {
        tauri::WebviewUrl::App("start.html".into())
    } else {
        tauri::WebviewUrl::External(tauri::Url::parse(&page.as_ref().unwrap().url)?)
    };
    let generation = {
        let state = app.state::<BrowserState>();
        let mut state = state.0.lock().unwrap();
        state.generation += 1;
        state.generation
    };
    let navigation = app.clone();
    let popup = app.clone();
    let loaded = app.clone();
    let mut builder = tauri::webview::WebviewBuilder::new("browser", url)
        .initialization_script_for_all_frames(crate::url_policy::CAPTURE)
        .initialization_script_for_all_frames(crate::url_policy::flag(
            app.state::<BrowserState>()
                .0
                .lock()
                .unwrap()
                .session
                .open_mode,
        ))
        .on_navigation(move |_| {
            navigation
                .state::<BrowserState>()
                .0
                .lock()
                .unwrap()
                .generation
                == generation
        })
        .on_new_window(move |url, _| {
            if popup.state::<BrowserState>().0.lock().unwrap().generation != generation {
                return tauri::webview::NewWindowResponse::Deny;
            }
            if matches!(url.scheme(), "http" | "https") {
                let app = popup.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = open_url(&app, url).await {
                        let _ = app.emit_to("shell", "browser-error", error);
                    }
                });
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .on_page_load(move |webview, payload| {
            if loaded.state::<BrowserState>().0.lock().unwrap().generation != generation {
                return;
            }
            let url = payload.url().clone();
            let home = is_home(&loaded, &url);
            {
                let state = loaded.state::<BrowserState>();
                let mut state = state.0.lock().unwrap();
                let zoom = state.session.zoom;
                state.session.current = Some(ClosedPage {
                    url: url.to_string(),
                    home,
                    zoom,
                });
                let _ = state.session.save(&loaded);
            }
            let _ = loaded.emit_to("shell", "url-changed", url.as_str());
            let _ = crate::site_settings::apply_page_styles(&loaded, &webview, &url);
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                let mode = loaded
                    .state::<BrowserState>()
                    .0
                    .lock()
                    .unwrap()
                    .session
                    .open_mode;
                let _ = crate::url_policy::apply(&loaded, mode);
                #[cfg(target_os = "macos")]
                {
                    let _ = crate::site_settings::apply_loaded_agent(&loaded, &webview, &url);
                    let app = loaded.clone();
                    let fallback = url.host_str().unwrap_or(url.as_str()).to_owned();
                    let _ = webview.with_webview(move |platform| {
                        let title = unsafe {
                            let view: &objc2_web_kit::WKWebView = &*platform.inner().cast();
                            view.title()
                                .map(|value| value.to_string())
                                .unwrap_or(fallback)
                        };
                        record_visit(&app, &url, title);
                    });
                }
                #[cfg(not(target_os = "macos"))]
                record_visit(&loaded, &url, url.host_str().unwrap_or(url.as_str()).into());
            }
        });
    builder = builder.initialization_script(crate::site_settings::initialization_script(app));
    let selected_agent = if let Some(page) = page.as_ref().filter(|page| !page.home) {
        crate::site_settings::agent_for_url(app, ua, &tauri::Url::parse(&page.url)?)
    } else {
        crate::user_agent::agent(ua).map(str::to_owned)
    };
    if let Some(agent) = selected_agent {
        builder = builder.user_agent(&agent);
    }
    let bounds = app.state::<BrowserState>().0.lock().unwrap().bounds;
    {
        let state = app.state::<BrowserState>();
        let mut state = state.0.lock().unwrap();
        state.session.zoom = zoom;
        state.session.current = page;
    }
    let (position, size) = bounds
        .map(|b| {
            (
                LogicalPosition::new(b.x, b.y),
                LogicalSize::new(b.width, b.height),
            )
        })
        .unwrap_or((LogicalPosition::new(0.0, 0.0), LogicalSize::new(1.0, 1.0)));
    let view = window.add_child(builder, position, size)?;
    #[cfg(target_os = "macos")]
    view.with_webview(|platform| unsafe {
        // Tauri runs this callback on the main thread with the live WKWebView.
        let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
        page.setAllowsBackForwardNavigationGestures(true);
    })?;
    view.set_zoom(zoom)?;
    if bounds.is_none() || !app.state::<BrowserVisibility>().0.load(Ordering::Acquire) {
        view.hide()?;
    }
    let _ = app.emit_to("shell", "browser-opened", home);
    Ok(())
}
pub async fn ensure_view(app: &tauri::AppHandle, page: ClosedPage) -> Result<(), String> {
    if app.get_webview("browser").is_some() {
        return Ok(());
    }
    let handle = app.clone();
    let window = app.get_window("main");
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(), String> {
            if window.is_none() {
                {
                    let state = handle.state::<BrowserState>();
                    state.0.lock().unwrap().session.current = Some(page.clone());
                }
                crate::window::create(&handle).map_err(|e| e.to_string())?;
            }
            if handle.get_webview("browser").is_none() {
                create_view(
                    &handle,
                    &handle.get_window("main").ok_or("主窗口尚未就绪")?,
                    Some(page),
                )
                .map_err(|e| e.to_string())?;
            }
            Ok(())
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())?
}
#[derive(Serialize)]
pub struct OpenResult {
    pub url: String,
    pub external: bool,
}
fn open_external(app: &tauri::AppHandle, url: &tauri::Url) -> Result<(), String> {
    open::that_detached(url.as_str()).map_err(|e| e.to_string())?;
    record_visit(app, url, url.host_str().unwrap_or(url.as_str()).into());
    Ok(())
}
pub async fn open_url(app: &tauri::AppHandle, url: tauri::Url) -> Result<OpenResult, String> {
    let mode = app
        .state::<BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .open_mode;
    if mode == OpenMode::External {
        open_external(app, &url)?;
        return Ok(OpenResult {
            url: url.to_string(),
            external: true,
        });
    }
    navigate_inside(app, url.clone()).await?;
    Ok(OpenResult {
        url: url.to_string(),
        external: false,
    })
}
pub async fn navigate_inside(app: &tauri::AppHandle, url: tauri::Url) -> Result<(), String> {
    let zoom = app.state::<BrowserState>().0.lock().unwrap().session.zoom;
    let home = is_home(app, &url);
    ensure_view(
        app,
        ClosedPage {
            url: url.to_string(),
            home,
            zoom,
        },
    )
    .await?;
    crate::site_settings::apply_before_navigation(app, &url).await?;
    app.get_webview("browser")
        .ok_or("网页视图尚未就绪")?
        .navigate(url)
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn navigate(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    address: String,
) -> Result<OpenResult, String> {
    require_shell(&webview)?;
    let address = address.trim();
    if address.is_empty() {
        return Err("请输入网址".into());
    }
    let address = if address.contains("://") {
        address.to_owned()
    } else {
        format!("https://{address}")
    };
    let url = tauri::Url::parse(&address).map_err(|_| "网址格式不正确")?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err("请输入 http 或 https 网址".into());
    }
    open_url(&app, url).await
}
#[tauri::command]
pub async fn get_open_mode(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<OpenMode, String> {
    require_shell(&webview)?;
    Ok(app
        .state::<BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .open_mode)
}
#[tauri::command]
pub async fn set_open_mode(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    mode: OpenMode,
) -> Result<(), String> {
    require_shell(&webview)?;
    crate::config_store::update_general(
        &app,
        &[(
            "openMode",
            serde_json::to_value(mode).map_err(|e| e.to_string())?,
        )],
    )?;
    let state = app.state::<BrowserState>();
    let mut state = state.0.lock().unwrap();
    state.session.open_mode = mode;
    state.session.save(&app)?;
    drop(state);
    crate::url_policy::apply(&app, mode)
}
#[tauri::command]
pub async fn get_history(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<Vec<Visit>, String> {
    if webview.label() != "shell"
        && (webview.label() != "browser"
            || !is_history(&app, &webview.url().map_err(|e| e.to_string())?))
    {
        return Err("Only the local history page can read browsing history".into());
    }
    Ok(app
        .state::<BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .history
        .clone())
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub exists: bool,
    pub current: Option<ClosedPage>,
    pub zoom: f64,
}
#[tauri::command]
pub async fn get_browser_status(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<Status, String> {
    require_shell(&webview)?;
    let exists = app.get_webview("browser").is_some();
    let state = app.state::<BrowserState>();
    let state = state.0.lock().unwrap();
    Ok(Status {
        exists,
        current: state.session.current.clone(),
        zoom: state.session.zoom,
    })
}

#[tauri::command]
pub async fn show_start(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    theme: String,
) -> Result<(), String> {
    require_shell(&webview)?;
    let mut url = webview
        .url()
        .map_err(|error| error.to_string())?
        .join("start.html")
        .map_err(|error| error.to_string())?;
    url.query_pairs_mut().append_pair("theme", &theme);
    navigate_inside(&app, url).await
}

#[tauri::command]
pub async fn show_history(app: tauri::AppHandle, webview: tauri::Webview) -> Result<(), String> {
    require_shell(&webview)?;
    let url = webview
        .url()
        .map_err(|e| e.to_string())?
        .join("history.html")
        .map_err(|e| e.to_string())?;
    navigate_inside(&app, url).await?;
    if let Some(browser) = app.get_webview("browser") {
        browser.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn history_action(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    action: String,
) -> Result<(), String> {
    if webview.label() != "browser" || !is_history(&app, &webview.url().map_err(|e| e.to_string())?)
    {
        return Err("Only the local history page can use these controls".into());
    }
    if action != "back" {
        return Err("Unsupported history page action".into());
    }
    crate::browser_actions::perform(
        &app,
        crate::browser_actions::Request {
            action,
            ..Default::default()
        },
    )
    .await
}

#[cfg(test)]
mod history_tests {
    use super::*;
    #[test]
    fn history_access_requires_the_exact_local_page() {
        let dev = tauri::Url::parse("http://127.0.0.1:1420").unwrap();
        let packaged = if cfg!(any(windows, target_os = "android")) {
            "http://tauri.localhost/history.html"
        } else {
            "tauri://localhost/history.html"
        };
        for address in [packaged, "http://127.0.0.1:1420/history.html"] {
            assert!(is_app_page(
                &tauri::Url::parse(address).unwrap(),
                "/history.html",
                Some(&dev)
            ));
        }
        for address in [
            "https://example.com/history.html",
            "https://example.com/path/history.html",
            "http://127.0.0.1:1421/history.html",
            "http://127.0.0.1:1420/start.html",
            "tauri://other/history.html",
        ] {
            assert!(!is_app_page(
                &tauri::Url::parse(address).unwrap(),
                "/history.html",
                Some(&dev)
            ));
        }
        assert!(!is_app_page(
            &tauri::Url::parse("http://127.0.0.1:1420/history.html").unwrap(),
            "/history.html",
            None
        ));
    }
    #[test]
    fn start_page_requires_the_exact_app_address_and_accepts_a_theme_query() {
        let dev = tauri::Url::parse("http://127.0.0.1:1420").unwrap();
        let http_app = cfg!(any(windows, target_os = "android"));
        for (address, expected) in [
            ("tauri://localhost/start.html?theme=wechat", !http_app),
            ("http://tauri.localhost/start.html?theme=wechat", http_app),
            ("http://127.0.0.1:1420/start.html", true),
            ("tauri://other/start.html", false),
            ("tauri://localhost/nested/start.html", false),
            ("http://tauri.localhost:8080/start.html", false),
            ("http://127.0.0.1:1421/start.html", false),
            ("https://example.com/start.html", false),
        ] {
            assert_eq!(
                is_app_page(
                    &tauri::Url::parse(address).unwrap(),
                    "/start.html",
                    Some(&dev)
                ),
                expected,
                "{address}"
            );
        }
    }
}

#[tauri::command]
pub async fn set_browser_bounds(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    require_shell(&webview)?;
    let window = webview.window();
    let ui_window = window.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    window
        .run_on_main_thread(move || {
            let result = (|| -> Result<(), String> {
                // Read size and scale in the same UI-thread turn, including monitor
                // DPI changes. A previously measured DOM rectangle is clipped safely.
                let size = ui_window
                    .inner_size()
                    .map_err(|error| error.to_string())?
                    .to_logical::<f64>(
                        ui_window
                            .scale_factor()
                            .map_err(|error| error.to_string())?,
                    );
                let Some(bounds) =
                    browser_bounds::fit_to_viewport(x, y, width, height, size.width, size.height)?
                else {
                    return Ok(());
                };
                app.state::<BrowserState>().0.lock().unwrap().bounds = Some(bounds);
                let Some(browser) = app.get_webview("browser") else {
                    return Ok(());
                };
                browser
                    .set_bounds(tauri::Rect {
                        position: LogicalPosition::new(bounds.x, bounds.y).into(),
                        size: LogicalSize::new(bounds.width, bounds.height).into(),
                    })
                    .map_err(|error| error.to_string())?;
                if app.state::<BrowserVisibility>().0.load(Ordering::Acquire) {
                    browser.show()
                } else {
                    browser.hide()
                }
                .map_err(|error| error.to_string())
            })();
            let _ = tx.send(result);
        })
        .map_err(|error| error.to_string())?;
    rx.recv().map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn set_browser_visible(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    visible: bool,
) -> Result<(), String> {
    require_shell(&webview)?;
    let (tx, rx) = std::sync::mpsc::channel();
    webview
        .window()
        .run_on_main_thread(move || {
            let result = (|| -> Result<(), String> {
                app.state::<BrowserVisibility>()
                    .0
                    .store(visible, Ordering::Release);
                let Some(browser) = app.get_webview("browser") else {
                    return Ok(());
                };
                if visible {
                    browser.show()
                } else {
                    browser.hide()
                }
                .map_err(|error| error.to_string())?;
                app.state::<BrowserVisibility>()
                    .0
                    .store(visible, Ordering::Release);
                Ok(())
            })();
            let _ = tx.send(result);
        })
        .map_err(|error| error.to_string())?;
    rx.recv().map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn set_message_gap(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    gap: u8,
) -> Result<(), String> {
    require_shell(&webview)?;
    app.emit_to("browser", "message-gap", gap.clamp(10, 36))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn set_self_avatar(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    avatar: Option<String>,
) -> Result<(), String> {
    require_shell(&webview)?;
    if let Some(value) = &avatar {
        if value.len() > 2_000_000
            || ![
                "data:image/jpeg;base64,",
                "data:image/png;base64,",
                "data:image/webp;base64,",
            ]
            .iter()
            .any(|prefix| value.starts_with(prefix))
        {
            return Err("头像格式不正确".into());
        }
    }
    let browser = app.get_webview("browser").ok_or("网页视图尚未就绪")?;
    let browser_url = browser.url().map_err(|error| error.to_string())?;
    let home_url = webview
        .url()
        .map_err(|error| error.to_string())?
        .join("start.html")
        .map_err(|error| error.to_string())?;
    // Avatar updates belong to the local conversation, never an external site.
    if browser_url.scheme() == home_url.scheme()
        && browser_url.host_str() == home_url.host_str()
        && browser_url.port() == home_url.port()
        && browser_url.path() == home_url.path()
    {
        app.emit_to("browser", "self-avatar", avatar)
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}
