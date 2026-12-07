use std::path::Path;
use tauri::Manager;

#[tauri::command]
pub async fn allow_avatar_files(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    paths: Vec<String>,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    if paths.len() > 200 {
        return Err("最多支持 200 个本地头像".into());
    }
    let scope = app.asset_protocol_scope();
    for path in paths {
        if path.len() > 16_384
            || path.contains(['\0', '\r', '\n'])
            || !Path::new(&path).is_absolute()
        {
            return Err("本地头像必须使用当前电脑上的绝对路径".into());
        }
        // Tauri escapes glob characters and handles canonical paths itself.
        scope.allow_file(&path).map_err(|error| error.to_string())?;
    }
    Ok(())
}
