use crate::browser_state::BrowserState;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager};
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bookmark {
    pub id: u64,
    pub url: String,
    pub title: String,
    pub created_at: u64,
}
#[derive(Deserialize)]
pub struct BookmarkInput {
    pub id: Option<u64>,
    pub url: String,
    pub title: String,
}
#[derive(Serialize)]
pub struct PageInfo {
    pub url: String,
    pub title: String,
}
pub fn validate_url(value: &str) -> Result<tauri::Url, String> {
    let url = tauri::Url::parse(value.trim()).map_err(|_| "网址格式不正确")?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err("请输入 http 或 https 网址".into());
    }
    Ok(url)
}
pub fn save(items: &mut Vec<Bookmark>, input: BookmarkInput) -> Result<Bookmark, String> {
    let url = validate_url(&input.url)?;
    let title = if input.title.trim().is_empty() {
        url.host_str().unwrap().to_owned()
    } else {
        input.title.trim().chars().take(200).collect()
    };
    if let Some(id) = input.id {
        let item = items
            .iter_mut()
            .find(|item| item.id == id)
            .ok_or("收藏不存在")?;
        item.url = url.to_string();
        item.title = title;
        return Ok(item.clone());
    }
    if let Some(item) = items.iter_mut().find(|item| item.url == url.as_str()) {
        item.title = title;
        return Ok(item.clone());
    }
    let id = items
        .iter()
        .map(|item| item.id)
        .max()
        .unwrap_or(0)
        .saturating_add(1);
    let item = Bookmark {
        id,
        url: url.to_string(),
        title,
        created_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    };
    items.insert(0, item.clone());
    Ok(item)
}
#[tauri::command]
pub async fn get_bookmarks(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<Vec<Bookmark>, String> {
    crate::require_shell(&webview)?;
    Ok(app
        .state::<BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .bookmarks
        .clone())
}
#[tauri::command]
pub async fn save_bookmark(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    bookmark: BookmarkInput,
) -> Result<Bookmark, String> {
    crate::require_shell(&webview)?;
    let state = app.state::<BrowserState>();
    let mut state = state.0.lock().unwrap();
    let item = save(&mut state.session.bookmarks, bookmark)?;
    state.session.save(&app)?;
    drop(state);
    let _ = app.emit_to("shell", "bookmarks-changed", ());
    Ok(item)
}
#[tauri::command]
pub async fn delete_bookmark(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    id: u64,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    let state = app.state::<BrowserState>();
    let mut state = state.0.lock().unwrap();
    state.session.bookmarks.retain(|item| item.id != id);
    state.session.save(&app)?;
    drop(state);
    let _ = app.emit_to("shell", "bookmarks-changed", ());
    Ok(())
}
#[tauri::command]
pub async fn get_page_info(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<Option<PageInfo>, String> {
    crate::require_shell(&webview)?;
    let Some(view) = app.get_webview("browser") else {
        return Ok(None);
    };
    let url = view.url().map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https") || crate::browser::is_home(&app, &url) {
        return Ok(None);
    }
    let state = app.state::<BrowserState>();
    let state = state.0.lock().unwrap();
    let title = state
        .session
        .history
        .iter()
        .find(|item| item.url == url.as_str())
        .map_or_else(
            || url.host_str().unwrap_or(url.as_str()).to_owned(),
            |item| item.title.clone(),
        );
    Ok(Some(PageInfo {
        url: url.to_string(),
        title,
    }))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bookmarks_deduplicate_update_and_validate_urls() {
        let mut items = vec![];
        let first = save(
            &mut items,
            BookmarkInput {
                id: None,
                url: "https://example.com".into(),
                title: "First".into(),
            },
        )
        .unwrap();
        let again = save(
            &mut items,
            BookmarkInput {
                id: None,
                url: "https://example.com/".into(),
                title: "Again".into(),
            },
        )
        .unwrap();
        assert_eq!(first.id, again.id);
        assert_eq!(items.len(), 1);
        save(
            &mut items,
            BookmarkInput {
                id: Some(first.id),
                url: "https://example.com/new".into(),
                title: "Edited".into(),
            },
        )
        .unwrap();
        assert_eq!(items[0].title, "Edited");
        assert!(save(
            &mut items,
            BookmarkInput {
                id: None,
                url: "file:///tmp/test".into(),
                title: "".into()
            }
        )
        .is_err());
        assert_eq!(items.len(), 1);
    }
}
