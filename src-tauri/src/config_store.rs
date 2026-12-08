use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::{collections::BTreeMap, fs, path::Path, sync::Mutex};
use tauri::{Emitter, Manager};

pub struct ConfigStore(pub Mutex<()>);
#[derive(Serialize)]
pub struct Snapshot {
    directory: String,
    values: BTreeMap<String, String>,
    #[serde(rename = "avatarFiles")]
    avatar_files: Vec<String>,
    #[serde(rename = "avatarAliases")]
    avatar_aliases: BTreeMap<String, String>,
}
const GENERAL: &[(&str, &str)] = &[
    ("shell-browser.theme", "theme"),
    ("shell-browser.appearance", "appearance"),
    ("shell-browser.hide-current-url", "hideCurrentUrl"),
    ("shell-browser.user-agent", "userAgentMode"),
    ("shell-browser.custom-user-agent", "customUserAgent"),
    ("shell-browser.url-opening", "openMode"),
];

pub fn read_json(path: &Path) -> Result<Option<Value>, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|e| format!("{}：{e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{}：{e}", path.display())),
    }
}
pub fn write_json(path: &Path, value: &Value) -> Result<(), String> {
    write_bytes(
        path,
        &serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?,
    )
}
fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    fs::create_dir_all(path.parent().ok_or("配置路径错误")?).map_err(|e| e.to_string())?;
    let temporary = path.with_extension("tmp");
    fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
    fs::rename(&temporary, path).map_err(|e| e.to_string())
}
fn object(path: &Path) -> Result<Map<String, Value>, String> {
    match read_json(path)? {
        None => Ok(Map::new()),
        Some(Value::Object(value)) => Ok(value),
        Some(_) => Err(format!("{} 必须是 JSON 对象", path.display())),
    }
}
fn remove_file(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
fn theme_route(key: &str) -> Option<(&str, &str)> {
    if key == "shell-browser.preferences" {
        return Some(("wechat", "layout"));
    }
    if key == "shell-browser.wechat.messages" {
        return Some(("wechat", "messages"));
    }
    if key == "shell-browser.wechat.messages.draft" {
        return Some(("wechat", "messages.draft"));
    }
    let (id, field) = key.strip_prefix("shell-browser.plugin.")?.split_once('.')?;
    if id.is_empty()
        || id.len() > 64
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    {
        return None;
    }
    matches!(field, "settings" | "layout" | "messages" | "messages.draft").then_some((id, field))
}
fn theme_key(id: &str, field: &str) -> String {
    if id == "wechat" && field == "layout" {
        return "shell-browser.preferences".into();
    }
    if id == "wechat" && field.starts_with("messages") {
        format!("shell-browser.wechat.{field}")
    } else {
        format!("shell-browser.plugin.{id}.{field}")
    }
}
fn parse_value(value: &str) -> Result<Value, String> {
    serde_json::from_str(value).map_err(|e| e.to_string())
}

fn set_at(root: &Path, key: &str, value: Option<&str>, only_missing: bool) -> Result<(), String> {
    if let Some((_, field)) = GENERAL.iter().find(|(name, _)| *name == key) {
        let path = root.join("config.json");
        let mut config = object(&path)?;
        if only_missing && config.contains_key(*field) {
            return Ok(());
        }
        match value {
            Some(value) => {
                let parsed = if matches!(*field, "hideCurrentUrl" | "wechatLayout") {
                    parse_value(value)?
                } else {
                    Value::String(value.into())
                };
                config.insert((*field).into(), parsed);
            }
            None => {
                config.remove(*field);
            }
        }
        return write_json(&path, &Value::Object(config));
    }
    if key == "shell-browser.self-avatar" {
        let formats = [("jpg", "jpeg"), ("png", "png"), ("webp", "webp")];
        if only_missing
            && formats
                .iter()
                .any(|(ext, _)| root.join(format!("avatars/self.{ext}")).exists())
        {
            return Ok(());
        }
        if let Some(value) = value {
            let (ext, data) = formats
                .iter()
                .find_map(|(ext, mime)| {
                    value
                        .strip_prefix(&format!("data:image/{mime};base64,"))
                        .map(|data| (*ext, data))
                })
                .ok_or("头像必须是 JPEG、PNG 或 WebP")?;
            let bytes = STANDARD.decode(data).map_err(|e| e.to_string())?;
            if bytes.len() > 2_000_000 {
                return Err("头像过大".into());
            }
            write_bytes(&root.join(format!("avatars/self.{ext}")), &bytes)?;
            for (other, _) in formats {
                if other != ext {
                    remove_file(&root.join(format!("avatars/self.{other}")))?;
                }
            }
        } else {
            for (ext, _) in formats {
                remove_file(&root.join(format!("avatars/self.{ext}")))?;
            }
        }
        return Ok(());
    }
    let (id, field) = theme_route(key).ok_or("未知配置项")?;
    let directory = root.join("themes").join(id);
    if field == "messages.draft" {
        let path = directory.join("messages.draft.txt");
        if only_missing && path.exists() {
            return Ok(());
        }
        return match value {
            Some(value) => write_bytes(&path, value.as_bytes()),
            None => remove_file(&path),
        };
    }
    if field == "messages" {
        let path = directory.join("messages.json");
        if only_missing && path.exists() {
            return Ok(());
        }
        return match value {
            Some(value) => {
                let value = parse_value(value)?;
                let sessions = value.get("sessions");
                let valid_object = if sessions.is_some() {
                    sessions.is_some_and(Value::is_array)
                        && value.get("users").is_some_and(Value::is_array)
                } else {
                    value.get("contacts").is_some_and(Value::is_array)
                };
                if !value.is_array() && !valid_object {
                    return Err("消息配置必须包含 users 和 sessions 数组（兼容旧 contacts）".into());
                }
                write_json(&path, &value)
            }
            None => remove_file(&path),
        };
    }
    let path = directory.join("settings.json");
    let mut settings = object(&path)?;
    if field == "layout" {
        if only_missing && settings.contains_key("layout") {
            return Ok(());
        }
        if let Some(value) = value {
            settings.insert("layout".into(), parse_value(value)?);
        } else {
            settings.remove("layout");
        }
    } else {
        if only_missing && path.exists() {
            return Ok(());
        }
        let layout = settings.remove("layout");
        settings = match value {
            Some(value) => parse_value(value)?
                .as_object()
                .ok_or("主题设置必须是对象")?
                .clone(),
            None => Map::new(),
        };
        if let Some(layout) = layout {
            settings.insert("layout".into(), layout);
        }
    }
    write_json(&path, &Value::Object(settings))
}
fn avatar_files(directory: &Path, base: &Path, files: &mut Vec<String>) -> Result<(), String> {
    if !directory.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        if kind.is_dir() {
            avatar_files(&entry.path(), base, files)?;
        } else if kind.is_file() {
            let path = entry.path();
            if path
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| {
                    ["jpg", "jpeg", "png", "gif", "svg", "webp", "avif", "ico"]
                        .contains(&ext.to_ascii_lowercase().as_str())
                })
            {
                files.push(
                    path.strip_prefix(base)
                        .map_err(|e| e.to_string())?
                        .to_string_lossy()
                        .replace('\\', "/"),
                );
            }
        }
    }
    Ok(())
}
fn snapshot(root: &Path) -> Result<Snapshot, String> {
    let mut values = BTreeMap::new();
    let config = object(&root.join("config.json"))?;
    for (key, field) in GENERAL {
        if let Some(value) = config.get(*field) {
            values.insert(
                (*key).into(),
                value
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| value.to_string()),
            );
        }
    }
    for (ext, mime) in [("jpg", "jpeg"), ("png", "png"), ("webp", "webp")] {
        let avatar = root.join(format!("avatars/self.{ext}"));
        if avatar.exists() {
            values.insert(
                "shell-browser.self-avatar".into(),
                format!(
                    "data:image/{mime};base64,{}",
                    STANDARD.encode(fs::read(&avatar).map_err(|e| e.to_string())?)
                ),
            );
            break;
        }
    }
    let themes = root.join("themes");
    if themes.exists() {
        for entry in fs::read_dir(themes).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            if !entry.file_type().map_err(|e| e.to_string())?.is_dir() {
                continue;
            }
            let id = entry.file_name().to_string_lossy().into_owned();
            if theme_route(&theme_key(&id, "settings")).is_none() {
                continue;
            }
            let dir = entry.path();
            if dir.join("settings.json").exists() {
                let mut settings = object(&dir.join("settings.json"))?;
                if let Some(layout) = settings.remove("layout") {
                    values.insert(theme_key(&id, "layout"), layout.to_string());
                }
                values.insert(
                    theme_key(&id, "settings"),
                    Value::Object(settings).to_string(),
                );
            }
            if let Some(messages) = read_json(&dir.join("messages.json"))? {
                values.insert(theme_key(&id, "messages"), messages.to_string());
            }
            let draft = dir.join("messages.draft.txt");
            if draft.exists() {
                values.insert(
                    theme_key(&id, "messages.draft"),
                    fs::read_to_string(draft).map_err(|e| e.to_string())?,
                );
            }
        }
    }
    let mut files = Vec::new();
    avatar_files(&root.join("avatars"), &root.join("avatars"), &mut files)?;
    files.sort();
    let avatar_aliases = read_json(&root.join("state/avatar-renames.json"))?
        .and_then(|value| value.get("aliases").cloned())
        .map(serde_json::from_value)
        .transpose()
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
    Ok(Snapshot {
        avatar_aliases,
        avatar_files: files,
        directory: root.to_string_lossy().into_owned(),
        values,
    })
}
pub fn migrate_native(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let path = root.join("config.json");
    let mut config = object(&path)?;
    if let Some(ua) = read_json(&root.join("user-agent.json"))? {
        if let Some(agent) = ua.get("agent").filter(|value| value.is_string()) {
            config.entry("mobileUserAgent").or_insert(agent.clone());
        }
        if let Some(mode) = ua.get("mode") {
            config.entry("userAgentMode").or_insert(mode.clone());
        }
        if let Some(custom) = ua.get("customAgent").filter(|value| value.is_string()) {
            config.entry("customUserAgent").or_insert(custom.clone());
        }
    }
    if let Some(session) = read_json(&root.join("browser-session.json"))? {
        if let Some(mode) = session.get("open_mode") {
            config.entry("openMode").or_insert(mode.clone());
        }
    }
    write_json(&path, &Value::Object(config))?;
    // Keep the originals as migration backups; new writes only use the organized files.
    for name in [
        "window-size.json",
        "settings-window.json",
        "browser-session.json",
    ] {
        let source = root.join(name);
        let target = root.join("state").join(name);
        if source.exists() && !target.exists() {
            fs::create_dir_all(target.parent().unwrap()).map_err(|e| e.to_string())?;
            fs::copy(source, target).map_err(|e| e.to_string())?;
        }
    }
    let backup = root.join("state/legacy-backup");
    for name in [
        "user-agent.json",
        "window-size.json",
        "settings-window.json",
        "browser-session.json",
    ] {
        let source = root.join(name);
        let target = backup.join(name);
        if source.exists() {
            fs::create_dir_all(&backup).map_err(|e| e.to_string())?;
            if !target.exists() {
                fs::copy(&source, &target).map_err(|e| e.to_string())?;
            }
            fs::remove_file(&source).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
pub fn general(app: &tauri::AppHandle) -> Result<Map<String, Value>, String> {
    object(
        &app.path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("config.json"),
    )
}
pub fn update_general(app: &tauri::AppHandle, fields: &[(&str, Value)]) -> Result<(), String> {
    let store = app.state::<ConfigStore>();
    let _guard = store.0.lock().map_err(|e| e.to_string())?;
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("config.json");
    let mut config = object(&path)?;
    for (key, value) in fields {
        config.insert((*key).into(), value.clone());
    }
    write_json(&path, &Value::Object(config))
}
fn require_reader(app: &tauri::AppHandle, webview: &tauri::Webview) -> Result<(), String> {
    if crate::require_shell(webview).is_ok() {
        return Ok(());
    }
    let url = webview.url().map_err(|e| e.to_string())?;
    if crate::browser::is_home(app, &url) || crate::browser::is_history(app, &url) {
        return Ok(());
    }
    Err("配置仅供应用内部页面访问".into())
}
#[tauri::command]
pub fn load_configuration(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<Snapshot, String> {
    require_reader(&app, &webview)?;
    let store = app.state::<ConfigStore>();
    let _guard = store.0.lock().map_err(|e| e.to_string())?;
    snapshot(&app.path().app_data_dir().map_err(|e| e.to_string())?)
}
fn migrate_legacy(root: &Path, legacy: BTreeMap<String, String>) -> Result<Snapshot, String> {
    let marker = root.join("state/local-storage-migrated.json");
    if !marker.exists() {
        write_json(
            &root.join("state/legacy-backup/local-storage.json"),
            &serde_json::to_value(&legacy).map_err(|e| e.to_string())?,
        )?;
        // Layout must be migrated after theme settings, which share the same file.
        for (key, value) in legacy.iter().filter(|(key, _)| {
            !key.ends_with(".layout") && key.as_str() != "shell-browser.preferences"
        }) {
            if GENERAL.iter().any(|(name, _)| *name == key)
                || theme_route(key).is_some()
                || key == "shell-browser.self-avatar"
            {
                set_at(&root, key, Some(value), true)?;
            }
        }
        for (key, value) in legacy.iter().filter(|(key, _)| {
            key.ends_with(".layout") || key.as_str() == "shell-browser.preferences"
        }) {
            if theme_route(key).is_some() {
                set_at(&root, key, Some(value), true)?;
            }
        }
        let path = root.join("config.json");
        let mut config = object(&path)?;
        for (key, value) in [
            ("theme", json!("wechat")),
            ("appearance", json!("system")),
            ("hideCurrentUrl", json!(false)),
            ("userAgentMode", json!("desktop")),
            ("customUserAgent", json!("")),
            ("openMode", json!("app")),
        ] {
            config.entry(key).or_insert(value);
        }
        write_json(&path, &Value::Object(config))?;
        write_json(&marker, &json!({"version": 1}))?;
    }
    snapshot(&root)
}
#[tauri::command]
pub fn migrate_configuration(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    legacy: BTreeMap<String, String>,
) -> Result<Snapshot, String> {
    crate::require_shell(&webview)?;
    let store = app.state::<ConfigStore>();
    let _guard = store.0.lock().map_err(|e| e.to_string())?;
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    migrate_legacy(&root, legacy)
}
#[tauri::command]
pub fn save_configuration(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    key: String,
    value: Option<String>,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    let store = app.state::<ConfigStore>();
    {
        let _guard = store.0.lock().map_err(|e| e.to_string())?;
        set_at(
            &app.path().app_data_dir().map_err(|e| e.to_string())?,
            &key,
            value.as_deref(),
            false,
        )?;
    }
    for label in ["shell", "settings", "browser"] {
        let _ = app.emit_to(label, "configuration-changed", ());
    }
    Ok(())
}

fn message_file(root: &Path, theme_id: &str) -> Result<std::path::PathBuf, String> {
    let key = theme_key(theme_id, "messages");
    if theme_route(&key) != Some((theme_id, "messages")) {
        return Err("主题 ID 不正确".into());
    }
    Ok(root.join("themes").join(theme_id).join("messages.json"))
}
#[tauri::command]
pub fn open_message_configuration(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    theme_id: String,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    let path = message_file(
        &app.path().app_data_dir().map_err(|e| e.to_string())?,
        &theme_id,
    )?;
    if !path.is_file() {
        return Err("消息配置文件尚未创建".into());
    }
    open::that(path).map_err(|e| format!("无法打开配置文件：{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn message_file_is_restricted_to_a_single_theme_directory() {
        let root = Path::new("/config");
        assert_eq!(
            message_file(root, "wechat").unwrap(),
            root.join("themes/wechat/messages.json")
        );
        assert_eq!(
            message_file(root, "theme-feishu").unwrap(),
            root.join("themes/theme-feishu/messages.json")
        );
        for id in [
            "",
            "../wechat",
            "wechat/settings",
            "wechat.messages",
            "/tmp",
        ] {
            assert!(message_file(root, id).is_err());
        }
    }
    #[test]
    fn organized_settings_preserve_independent_fields_and_layout() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        set_at(root, "shell-browser.theme", Some("wechat"), false).unwrap();
        set_at(root, "shell-browser.appearance", Some("dark"), false).unwrap();
        set_at(
            root,
            "shell-browser.plugin.feishu.settings",
            Some(r#"{"colorMode":"light"}"#),
            false,
        )
        .unwrap();
        set_at(
            root,
            "shell-browser.plugin.feishu.layout",
            Some(r#"{"sidebarWidth":220}"#),
            false,
        )
        .unwrap();
        set_at(
            root,
            "shell-browser.plugin.feishu.settings",
            Some(r#"{"colorMode":"dark"}"#),
            false,
        )
        .unwrap();
        let data = snapshot(root).unwrap();
        assert_eq!(data.values["shell-browser.theme"], "wechat");
        assert!(data.values["shell-browser.plugin.feishu.layout"].contains("220"));
        assert_eq!(
            data.values["shell-browser.plugin.feishu.settings"],
            r#"{"colorMode":"dark"}"#
        );
        assert!(set_at(root, "shell-browser.plugin../settings", Some("{}"), false).is_err());
    }
    #[test]
    fn users_and_sessions_round_trip_and_invalid_structure_preserves_saved_data() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let data = r#"{"users":[{"id":"u","name":"Alice"}],"sessions":[{"id":"g","name":"群聊","isGroup":true,"messages":[{"direction":"incoming","senderId":"u","text":"你好"}]}]}"#;
        for key in [
            "shell-browser.wechat.messages",
            "shell-browser.plugin.feishu.messages",
        ] {
            set_at(root, key, Some(data), false).unwrap();
            let saved: Value = serde_json::from_str(&snapshot(root).unwrap().values[key]).unwrap();
            assert_eq!(saved["users"][0]["id"], "u");
            assert_eq!(saved["sessions"][0]["messages"][0]["senderId"], "u");
            for invalid in [
                r#"{"users":{},"sessions":[]}"#,
                r#"{"users":[],"sessions":{}}"#,
                r#"{"sessions":[]}"#,
            ] {
                assert!(set_at(root, key, Some(invalid), false).is_err());
                assert_eq!(
                    serde_json::from_str::<Value>(&snapshot(root).unwrap().values[key]).unwrap(),
                    saved
                );
            }
        }
    }

    #[test]
    fn migration_does_not_replace_files_edited_by_user_and_drafts_can_be_invalid() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let original = r#"{"contacts":[{"name":"新配置","messages":[]}]}"#;
        set_at(root, "shell-browser.wechat.messages", Some(original), false).unwrap();
        set_at(
            root,
            "shell-browser.wechat.messages",
            Some(r#"{"contacts":[],"messages":[]}"#),
            true,
        )
        .unwrap();
        set_at(
            root,
            "shell-browser.wechat.messages.draft",
            Some("{ unfinished"),
            false,
        )
        .unwrap();
        let data = snapshot(root).unwrap();
        assert!(data.values["shell-browser.wechat.messages"].contains("新配置"));
        assert_eq!(
            data.values["shell-browser.wechat.messages.draft"],
            "{ unfinished"
        );
        fs::write(root.join("config.json"), "broken").unwrap();
        assert!(set_at(root, "shell-browser.theme", Some("feishu"), false).is_err());
        assert_eq!(
            fs::read_to_string(root.join("config.json")).unwrap(),
            "broken"
        );
    }
    #[test]
    fn full_migration_keeps_backups_and_does_not_repeat_or_override_new_files() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::write(
            root.join("user-agent.json"),
            r#"{"mode":"custom","customAgent":"Native UA"}"#,
        )
        .unwrap();
        fs::write(
            root.join("window-size.json"),
            r#"{"width":900,"height":700}"#,
        )
        .unwrap();
        migrate_native(root).unwrap();
        let legacy = BTreeMap::from([
            ("shell-browser.theme".into(), "feishu".into()),
            (
                "shell-browser.custom-user-agent".into(),
                "Old frontend UA".into(),
            ),
            (
                "shell-browser.preferences".into(),
                r#"{"messageGap":20}"#.into(),
            ),
            ("shell-browser.plugin.wechat.settings".into(), "{}".into()),
            (
                "shell-browser.plugin.feishu.settings".into(),
                r#"{"colorMode":"dark"}"#.into(),
            ),
            (
                "shell-browser.plugin.feishu.layout".into(),
                r#"{"sidebarWidth":210}"#.into(),
            ),
        ]);
        let migrated = migrate_legacy(root, legacy.clone()).unwrap();
        assert_eq!(migrated.values["shell-browser.theme"], "feishu");
        assert_eq!(
            migrated.values["shell-browser.custom-user-agent"],
            "Native UA"
        );
        assert!(migrated.values["shell-browser.preferences"].contains("20"));
        assert!(root.join("state/window-size.json").exists());
        assert!(root.join("state/legacy-backup/user-agent.json").exists());
        assert!(!root.join("user-agent.json").exists());
        set_at(root, "shell-browser.theme", Some("minimal"), false).unwrap();
        migrate_native(root).unwrap();
        assert_eq!(
            migrate_legacy(root, legacy).unwrap().values["shell-browser.theme"],
            "minimal"
        );
    }
    #[test]
    fn avatar_is_an_image_file_and_can_be_removed() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        set_at(
            root,
            "shell-browser.self-avatar",
            Some("data:image/jpeg;base64,/9j/"),
            false,
        )
        .unwrap();
        assert_eq!(
            fs::read(root.join("avatars/self.jpg")).unwrap(),
            [255, 216, 255]
        );
        set_at(root, "shell-browser.self-avatar", None, false).unwrap();
        assert!(!snapshot(root)
            .unwrap()
            .values
            .contains_key("shell-browser.self-avatar"));
    }
}
