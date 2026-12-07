use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, Webview};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub api_version: u32,
    pub id: String,
    pub name: String,
    pub version: String,
    pub entry: String,
    #[serde(default)]
    pub styles: Vec<String>,
    #[serde(default)]
    pub features: Vec<String>,
    #[serde(default)]
    pub settings: Vec<serde_json::Value>,
    #[serde(default)]
    pub default_avatar: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPlugin {
    pub manifest: Manifest,
    pub repository: String,
    pub revision: String,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.as_bytes()[0].is_ascii_lowercase()
        && id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

fn relative_file(path: &str) -> Result<&Path, String> {
    let path = Path::new(path);
    if path.as_os_str().is_empty()
        || path
            .components()
            .any(|c| !matches!(c, Component::Normal(_)))
    {
        return Err("插件文件路径必须是仓库内的相对路径".into());
    }
    Ok(path)
}

pub fn validate_manifest(manifest: &Manifest, directory: &Path) -> Result<(), String> {
    if manifest.api_version != 1
        || !valid_id(&manifest.id)
        || manifest.name.trim().is_empty()
        || manifest.version.trim().is_empty()
        || matches!(manifest.id.as_str(), "wechat" | "minimal")
    {
        return Err("插件 ID、名称、版本或 API 版本不正确，且不能覆盖内置主题".into());
    }
    if !manifest.entry.ends_with(".js") && !manifest.entry.ends_with(".mjs") {
        return Err("插件 entry 必须是预构建的 ES module（.js 或 .mjs）".into());
    }
    for file in std::iter::once(&manifest.entry)
        .chain(&manifest.styles)
        .chain(manifest.default_avatar.iter())
    {
        if !directory.join(relative_file(file)?).is_file() {
            return Err(format!("插件文件不存在：{file}"));
        }
    }
    Ok(())
}

pub fn validate_repository(repository: &str) -> Result<String, String> {
    let repository = repository.trim();
    let scp = repository.strip_prefix("git@").is_some_and(|rest| {
        rest.split_once(':').is_some_and(|(host, path)| {
            !host.is_empty()
                && !host.starts_with('-')
                && host
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'.' || c == b'-')
                && !path.is_empty()
                && !path.starts_with('-')
        })
    });
    let url = tauri::Url::parse(repository).ok();
    let valid_url = url.as_ref().is_some_and(|url| {
        matches!(url.scheme(), "https" | "ssh")
            && url.host_str().is_some()
            && url.password().is_none()
            && (url.scheme() == "ssh" || url.username().is_empty())
            && url.query().is_none()
            && url.fragment().is_none()
            && url.path() != "/"
    });
    if repository.contains(['\n', '\r', '\0']) || (!scp && !valid_url) {
        return Err("请输入 HTTPS 或 SSH Git 仓库 URL".into());
    }
    Ok(repository.to_owned())
}

fn root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("theme-plugins"))
        .map_err(|e| e.to_string())
}

fn read_record(directory: &Path) -> Result<InstalledPlugin, String> {
    let bytes = fs::read(directory.join("_installation.json")).map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

pub fn list_at(root: &Path) -> Result<Vec<InstalledPlugin>, String> {
    if !root.exists() {
        return Ok(vec![]);
    }
    let mut plugins = Vec::new();
    for entry in fs::read_dir(root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        if entry.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        if let Ok(record) = read_record(&entry.path()) {
            plugins.push(record);
        }
    }
    plugins.sort_by(|a, b| a.manifest.id.cmp(&b.manifest.id));
    Ok(plugins)
}

// Drain command output on a worker thread; Git never waits for interactive credentials.
fn git(args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .args([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "http.lowSpeedLimit=1000",
            "-c",
            "http.lowSpeedTime=30",
        ])
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env(
            "GIT_SSH_COMMAND",
            "ssh -o BatchMode=yes -o ConnectTimeout=15",
        )
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("无法运行 Git：{e}"))?;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Git 下载失败：{}",
            error.chars().take(1200).collect::<String>().trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

fn validate_tree(directory: &Path, files: &mut usize, size: &mut u64) -> Result<(), String> {
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        if entry.file_name() == ".git" {
            continue;
        }
        let metadata = fs::symlink_metadata(entry.path()).map_err(|e| e.to_string())?;
        if metadata.file_type().is_symlink() {
            return Err("插件资源不能包含符号链接".into());
        }
        if metadata.is_dir() {
            validate_tree(&entry.path(), files, size)?;
        } else if metadata.is_file() {
            *files += 1;
            *size += metadata.len();
        } else {
            return Err("插件包含不支持的文件类型".into());
        }
        if *files > 10000 || *size > 64 * 1024 * 1024 {
            return Err("插件文件过多或超过 64MB".into());
        }
    }
    Ok(())
}

pub fn install_at(root: &Path, repository: &str) -> Result<InstalledPlugin, String> {
    let repository = repository.to_owned();
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let staging = root.join(format!(".install-{nonce}"));
    let staging_path = staging.to_string_lossy().to_string();
    let result = (|| {
        git(&["clone", "--depth", "1", "--", &repository, &staging_path])?;
        validate_tree(&staging, &mut 0, &mut 0)?;
        let bytes =
            fs::read(staging.join("plugin.json")).map_err(|_| "仓库根目录缺少 plugin.json")?;
        let manifest: Manifest =
            serde_json::from_slice(&bytes).map_err(|e| format!("plugin.json 格式不正确：{e}"))?;
        validate_manifest(&manifest, &staging)?;
        let revision = git(&["-C", &staging_path, "rev-parse", "HEAD"])?;
        let target = root.join(&manifest.id);
        if target.exists() && read_record(&target)?.repository != repository {
            return Err("已有同 ID 插件来自不同仓库，请先卸载".into());
        }
        fs::remove_dir_all(staging.join(".git")).map_err(|e| e.to_string())?;
        let record = InstalledPlugin {
            manifest,
            repository: repository.clone(),
            revision,
        };
        fs::write(
            staging.join("_installation.json"),
            serde_json::to_vec_pretty(&record).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        let backup = root.join(format!(".backup-{nonce}"));
        if target.exists() {
            fs::rename(&target, &backup).map_err(|e| e.to_string())?;
        }
        if let Err(error) = fs::rename(&staging, &target) {
            if backup.exists() {
                let _ = fs::rename(&backup, &target);
            }
            return Err(error.to_string());
        }
        if backup.exists() {
            let _ = fs::remove_dir_all(backup);
        }
        Ok(record)
    })();
    if staging.exists() {
        let _ = fs::remove_dir_all(staging);
    }
    result
}

#[tauri::command]
pub async fn list_plugins(
    app: tauri::AppHandle,
    webview: Webview,
) -> Result<Vec<InstalledPlugin>, String> {
    if webview.label() != "shell" {
        let shell = app.get_webview("shell").ok_or("外壳尚未就绪")?;
        let url = webview.url().map_err(|e| e.to_string())?;
        let local = shell.url().map_err(|e| e.to_string())?;
        if webview.label() != "browser"
            || url.origin() != local.origin()
            || !url.path().ends_with("/start.html")
        {
            return Err("Only local app pages can read plugins".into());
        }
    }
    list_at(&root(&app)?)
}

#[tauri::command]
pub async fn install_plugin(
    app: tauri::AppHandle,
    webview: Webview,
    repository: String,
) -> Result<InstalledPlugin, String> {
    crate::require_shell(&webview)?;
    let repository = validate_repository(&repository)?;
    let directory = root(&app)?;
    tauri::async_runtime::spawn_blocking(move || install_at(&directory, &repository))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn remove_plugin(
    app: tauri::AppHandle,
    webview: Webview,
    id: String,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    remove_at(&root(&app)?, &id)
}

pub fn remove_at(root: &Path, id: &str) -> Result<(), String> {
    if !valid_id(id) || matches!(id, "wechat" | "minimal") {
        return Err("不能卸载内置主题".into());
    }
    let directory = root.join(id);
    if directory.exists() {
        fs::remove_dir_all(directory).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn read_resource(root: &Path, path: &str) -> Result<(Vec<u8>, String), String> {
    let path = percent_encoding::percent_decode_str(path)
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    let mut parts = path.trim_start_matches('/').splitn(3, '/');
    let id = parts.next().ok_or("缺少插件 ID")?;
    let revision = parts.next().ok_or("缺少插件版本")?;
    let file = parts.next().ok_or("缺少资源路径")?;
    if !valid_id(id) || file.split('/').any(|p| p.starts_with('.')) {
        return Err("资源路径不正确".into());
    }
    let directory = root.join(id);
    if read_record(&directory)?.revision != revision {
        return Err("插件版本已更新".into());
    }
    let canonical_root = directory.canonicalize().map_err(|e| e.to_string())?;
    let resource = directory
        .join(relative_file(file)?)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if !resource.starts_with(canonical_root) {
        return Err("资源路径超出插件目录".into());
    }
    Ok((
        fs::read(&resource).map_err(|e| e.to_string())?,
        mime_guess::from_path(resource)
            .first_or_octet_stream()
            .to_string(),
    ))
}

pub fn resource(
    app: &tauri::AppHandle,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let result = root(app).and_then(|root| read_resource(&root, request.uri().path()));
    let (status, body, content_type) = match result {
        Ok((body, mime)) => (200, body, mime),
        Err(_) => (
            404,
            b"Plugin resource not found".to_vec(),
            "text/plain".into(),
        ),
    };
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Access-Control-Allow-Origin", "*")
        .header("Cache-Control", "no-cache")
        .body(body)
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn repository(id: &str) -> TempDir {
        let directory = TempDir::new().unwrap();
        let path = directory.path().to_str().unwrap();
        git(&["init", "-b", "main", path]).unwrap();
        fs::write(directory.path().join("plugin.json"), format!(r#"{{"apiVersion":1,"id":"{id}","name":"Test theme","version":"1.0.0","entry":"theme.mjs","styles":["theme.css"]}}"#)).unwrap();
        fs::write(
            directory.path().join("theme.mjs"),
            "export default { renderShell() { return ''; }, renderStart() { return ''; } };",
        )
        .unwrap();
        fs::write(
            directory.path().join("theme.css"),
            ".test-theme { color: #333; }",
        )
        .unwrap();
        commit(directory.path());
        directory
    }
    fn commit(path: &Path) {
        let path = path.to_str().unwrap();
        git(&["-C", path, "add", "."]).unwrap();
        git(&[
            "-C",
            path,
            "-c",
            "user.name=Plugin Test",
            "-c",
            "user.email=plugin-test@example.invalid",
            "commit",
            "-m",
            "fixture",
        ])
        .unwrap();
    }

    #[test]
    fn repository_urls_and_relative_paths_are_checked() {
        for url in [
            "https://github.com/example/theme.git",
            "ssh://git@example.com/team/theme.git",
            "git@example.com:team/theme.git",
        ] {
            assert!(validate_repository(url).is_ok());
        }
        for url in [
            "/tmp/theme",
            "file:///tmp/theme",
            "http://example.com/theme",
            "https://token@example.com/theme",
            "git@-option:theme",
            "--upload-pack=bad",
            "https://example.com/",
        ] {
            assert!(validate_repository(url).is_err(), "{url}");
        }
        for file in ["../theme.mjs", "/tmp/theme.mjs", "assets/../../outside", ""] {
            assert!(relative_file(file).is_err());
        }
    }

    #[test]
    fn git_install_update_and_invalid_update_preserve_existing_plugin() {
        let repo = repository("test-theme");
        let store = TempDir::new().unwrap();
        let url = repo.path().to_str().unwrap();
        let first = install_at(store.path(), url).unwrap();
        assert_eq!(list_at(store.path()).unwrap().len(), 1);
        assert!(!store.path().join("test-theme/.git").exists());
        fs::write(
            repo.path().join("theme.css"),
            ".test-theme { color: #555; }",
        )
        .unwrap();
        commit(repo.path());
        let second = install_at(store.path(), url).unwrap();
        assert_ne!(first.revision, second.revision);
        assert!(
            fs::read_to_string(store.path().join("test-theme/theme.css"))
                .unwrap()
                .contains("#555")
        );
        fs::write(repo.path().join("plugin.json"), "{invalid}").unwrap();
        commit(repo.path());
        assert!(install_at(store.path(), url).is_err());
        assert_eq!(
            read_record(&store.path().join("test-theme"))
                .unwrap()
                .revision,
            second.revision
        );
        assert_eq!(fs::read_dir(store.path()).unwrap().count(), 1);
    }

    #[test]
    fn duplicate_repositories_and_builtin_ids_cannot_replace_a_theme() {
        let first = repository("test-theme");
        let other = repository("test-theme");
        let builtin = repository("wechat");
        let store = TempDir::new().unwrap();
        install_at(store.path(), first.path().to_str().unwrap()).unwrap();
        assert!(install_at(store.path(), other.path().to_str().unwrap()).is_err());
        assert!(install_at(store.path(), builtin.path().to_str().unwrap()).is_err());
        assert_eq!(list_at(store.path()).unwrap().len(), 1);
    }

    #[test]
    fn installed_resources_use_versioned_paths_and_uninstall_removes_them() {
        let repo = repository("resource-theme");
        let store = TempDir::new().unwrap();
        let record = install_at(store.path(), repo.path().to_str().unwrap()).unwrap();
        let prefix = format!("/resource-theme/{}/", record.revision);
        let (bytes, mime) = read_resource(store.path(), &format!("{prefix}theme.mjs")).unwrap();
        assert!(String::from_utf8(bytes).unwrap().contains("renderShell"));
        assert!(mime.contains("javascript"));
        for path in [
            format!("{prefix}%2e%2e/plugin.json"),
            format!("{prefix}.git/config"),
            "/resource-theme/old/theme.mjs".into(),
        ] {
            assert!(read_resource(store.path(), &path).is_err());
        }
        assert!(remove_at(store.path(), "wechat").is_err());
        remove_at(store.path(), "resource-theme").unwrap();
        assert!(list_at(store.path()).unwrap().is_empty());
        assert!(read_resource(store.path(), &format!("{prefix}theme.mjs")).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn symlink_resources_are_rejected_before_installing() {
        let repo = repository("symlink-theme");
        std::os::unix::fs::symlink("/etc/hosts", repo.path().join("outside.txt")).unwrap();
        commit(repo.path());
        let store = TempDir::new().unwrap();
        assert!(install_at(store.path(), repo.path().to_str().unwrap()).is_err());
        assert!(list_at(store.path()).unwrap().is_empty());
    }
}
