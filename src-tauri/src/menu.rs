use tauri::{
    menu::{ContextMenu, Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Manager,
};

pub const ACTIONS: &[(&str, &str, &str)] = &[
    ("bookmark-add", "收藏当前页面", "CmdOrCtrl+D"),
    ("bookmarks", "显示收藏夹", "CmdOrCtrl+Shift+B"),
    ("bookmarks-manage", "管理收藏夹", "CmdOrCtrl+Alt+B"),
    ("close", "关闭当前浏览页面", "CmdOrCtrl+W"),
    ("reopen", "重新打开关闭的页面", "CmdOrCtrl+Shift+T"),
    ("back", "返回上一页", "CmdOrCtrl+BracketLeft"),
    ("forward", "前进下一页", "CmdOrCtrl+BracketRight"),
    ("reload", "刷新页面", "CmdOrCtrl+R"),
    ("force-reload", "强制刷新", "CmdOrCtrl+Shift+R"),
    ("top", "回到页面顶部", "CmdOrCtrl+ArrowUp"),
    ("bottom", "前往页面底部", "CmdOrCtrl+ArrowDown"),
    ("focus-address", "聚焦地址栏", "CmdOrCtrl+L"),
    ("find", "搜索当前页面", "CmdOrCtrl+F"),
    ("find-next", "查找下一个", "CmdOrCtrl+G"),
    ("find-previous", "查找上一个", "CmdOrCtrl+Shift+G"),
    ("history", "打开历史记录", "CmdOrCtrl+Y"),
    ("zoom-in", "放大页面", "CmdOrCtrl+Equal"),
    ("zoom-in-plus", "放大页面（加号）", "CmdOrCtrl+Shift+Equal"),
    ("zoom-out", "缩小页面", "CmdOrCtrl+Minus"),
    ("zoom-reset", "恢复默认缩放", "CmdOrCtrl+0"),
];
fn item(app: &tauri::AppHandle, id: &str) -> tauri::Result<MenuItem<tauri::Wry>> {
    let (_, label, key) = ACTIONS.iter().find(|(action, _, _)| *action == id).unwrap();
    MenuItem::with_id(app, id, *label, true, Some(*key))
}
pub fn create(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let application = Submenu::with_items(
        app,
        "ShellBro",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("关于 ShellBro"), None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("隐藏 ShellBro"))?,
            &PredefinedMenuItem::hide_others(app, Some("隐藏其他应用"))?,
            &PredefinedMenuItem::show_all(app, Some("显示所有应用"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("退出 ShellBro"))?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        "文件",
        true,
        &[&item(app, "close")?, &item(app, "reopen")?],
    )?;
    let edit = Submenu::with_items(
        app,
        "编辑",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &item(app, "find")?,
            &item(app, "find-next")?,
            &item(app, "find-previous")?,
        ],
    )?;
    let navigation = Submenu::with_items(
        app,
        "浏览",
        true,
        &[
            &item(app, "back")?,
            &item(app, "forward")?,
            &item(app, "reload")?,
            &item(app, "force-reload")?,
            &PredefinedMenuItem::separator(app)?,
            &item(app, "focus-address")?,
            &item(app, "top")?,
            &item(app, "bottom")?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "显示",
        true,
        &[
            &item(app, "zoom-in")?,
            &item(app, "zoom-in-plus")?,
            &item(app, "zoom-out")?,
            &item(app, "zoom-reset")?,
        ],
    )?;
    let history = Submenu::with_items(app, "历史记录", true, &[&item(app, "history")?])?;
    let bookmarks = Submenu::with_items(
        app,
        "收藏夹",
        true,
        &[
            &item(app, "bookmark-add")?,
            &item(app, "bookmarks")?,
            &item(app, "bookmarks-manage")?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "窗口",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
        ],
    )?;
    Menu::with_items(
        app,
        &[
            &application,
            &file,
            &edit,
            &navigation,
            &view,
            &history,
            &bookmarks,
            &window,
        ],
    )
}
pub fn dispatch(app: &tauri::AppHandle, id: &str) {
    if id == "close" {
        if let Some(settings) = app
            .get_window("settings")
            .filter(|window| window.is_focused().unwrap_or(false))
        {
            let _ = settings.close();
            return;
        }
    }
    if let Some(id) = id
        .strip_prefix("bookmark-open:")
        .and_then(|id| id.parse::<u64>().ok())
    {
        let url = {
            let state = app.state::<crate::browser_state::BrowserState>();
            let state = state.0.lock().unwrap();
            state
                .session
                .bookmarks
                .iter()
                .find(|item| item.id == id)
                .map(|item| item.url.clone())
        };
        if let Some(url) = url {
            let _ = app.emit_to("shell", "bookmark-open", url);
        }
        return;
    }
    if [
        "bookmark-add",
        "bookmarks",
        "bookmarks-manage",
        "ua-desktop",
        "ua-mobile",
        "focus-address",
        "find",
        "find-next",
        "find-previous",
        "history",
        "top",
        "bottom",
    ]
    .contains(&id)
    {
        if [
            "focus-address",
            "find",
            "history",
            "bookmarks",
            "bookmark-add",
            "bookmarks-manage",
        ]
        .contains(&id)
        {
            if let Some(shell) = app.get_webview("shell") {
                let _ = shell.set_focus();
            }
        }
        let _ = app.emit_to("shell", "browser-shortcut", id);
        return;
    }
    if !ACTIONS.iter().any(|(action, _, _)| *action == id) {
        return;
    }
    let action = if id == "zoom-in-plus" { "zoom-in" } else { id }.to_owned();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = crate::browser_actions::perform(
            &app,
            crate::browser_actions::Request {
                action,
                ..Default::default()
            },
        )
        .await
        {
            let _ = app.emit_to("shell", "browser-error", error);
        }
    });
}

#[tauri::command]
pub async fn show_browser_menu(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    x: f64,
    y: f64,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    if !x.is_finite() || !y.is_finite() || x < 0.0 || y < 0.0 {
        return Err("菜单位置无效".into());
    }
    let menu = Menu::with_items(
        &app,
        &[
            &item(&app, "back").map_err(|e| e.to_string())?,
            &item(&app, "forward").map_err(|e| e.to_string())?,
            &item(&app, "reload").map_err(|e| e.to_string())?,
            &item(&app, "force-reload").map_err(|e| e.to_string())?,
            &PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?,
            &MenuItem::with_id(&app, "ua-desktop", "使用桌面端 UA", true, None::<&str>)
                .map_err(|e| e.to_string())?,
            &MenuItem::with_id(&app, "ua-mobile", "使用移动端 UA", true, None::<&str>)
                .map_err(|e| e.to_string())?,
            &PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?,
            &item(&app, "focus-address").map_err(|e| e.to_string())?,
            &item(&app, "find").map_err(|e| e.to_string())?,
            &item(&app, "find-next").map_err(|e| e.to_string())?,
            &item(&app, "find-previous").map_err(|e| e.to_string())?,
            &item(&app, "top").map_err(|e| e.to_string())?,
            &item(&app, "bottom").map_err(|e| e.to_string())?,
            &PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?,
            &item(&app, "bookmark-add").map_err(|e| e.to_string())?,
            &item(&app, "bookmarks").map_err(|e| e.to_string())?,
            &item(&app, "bookmarks-manage").map_err(|e| e.to_string())?,
            &item(&app, "history").map_err(|e| e.to_string())?,
            &PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?,
            &item(&app, "zoom-in").map_err(|e| e.to_string())?,
            &item(&app, "zoom-out").map_err(|e| e.to_string())?,
            &item(&app, "zoom-reset").map_err(|e| e.to_string())?,
            &PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?,
            &item(&app, "close").map_err(|e| e.to_string())?,
            &item(&app, "reopen").map_err(|e| e.to_string())?,
        ],
    )
    .map_err(|e| e.to_string())?;
    menu.popup_at(webview.window(), tauri::LogicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn show_bookmarks_menu(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    x: f64,
    y: f64,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    if !x.is_finite() || !y.is_finite() || x < 0.0 || y < 0.0 {
        return Err("菜单位置无效".into());
    }
    let bookmarks = app
        .state::<crate::browser_state::BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .bookmarks
        .clone();
    let menu = Menu::new(&app).map_err(|e| e.to_string())?;
    if bookmarks.is_empty() {
        let empty = MenuItem::with_id(&app, "bookmarks-empty", "暂无收藏", false, None::<&str>)
            .map_err(|e| e.to_string())?;
        menu.append(&empty).map_err(|e| e.to_string())?;
    }
    for bookmark in bookmarks {
        let entry = MenuItem::with_id(
            &app,
            format!("bookmark-open:{}", bookmark.id),
            bookmark.title,
            true,
            None::<&str>,
        )
        .map_err(|e| e.to_string())?;
        menu.append(&entry).map_err(|e| e.to_string())?;
    }
    menu.append(&PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    menu.append(&item(&app, "bookmark-add").map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    menu.append(&item(&app, "bookmarks-manage").map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    menu.popup_at(webview.window(), tauri::LogicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}
