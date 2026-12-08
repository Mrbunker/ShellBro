use serde::{Deserialize, Serialize};
use std::{
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::Manager;

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum OpenMode {
    #[default]
    App,
    External,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClosedPage {
    pub url: String,
    pub home: bool,
    pub zoom: f64,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Visit {
    pub url: String,
    pub title: String,
    pub visited_at: u64,
}
#[derive(Default, Deserialize, Serialize)]
#[serde(default)]
pub struct Session {
    pub current: Option<ClosedPage>,
    pub closed: Vec<ClosedPage>,
    pub history: Vec<Visit>,
    pub site_settings: Vec<crate::site_settings::Rule>,
    pub site_settings_initialized_examples: Vec<String>,
    pub bookmarks: Vec<crate::bookmarks::Bookmark>,
    pub open_mode: OpenMode,
    pub zoom: f64,
}
pub struct RuntimeState {
    pub generation: u64,
    pub session: Session,
    pub bounds: Option<crate::browser_bounds::Bounds>,
}
pub struct BrowserState(pub Mutex<RuntimeState>);

impl BrowserState {
    pub fn load(app: &tauri::AppHandle) -> Self {
        let mut session: Session = app
            .path()
            .app_data_dir()
            .ok()
            .and_then(|path| std::fs::read(path.join("state/browser-session.json")).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        if let Ok(config) = crate::config_store::general(app) {
            if let Some(mode) = config.get("openMode") {
                if let Ok(mode) = serde_json::from_value(mode.clone()) {
                    session.open_mode = mode;
                }
            }
        }
        if !(0.25..=5.0).contains(&session.zoom) {
            session.zoom = 1.0;
        }
        if session.initialize_site_settings_examples() {
            if let Err(error) = session.save(app) {
                eprintln!("保存默认网站示例失败：{error}");
            }
        }
        Self(Mutex::new(RuntimeState {
            generation: 0,
            session,
            bounds: None,
        }))
    }
}
impl Session {
    fn initialize_site_settings_examples(&mut self) -> bool {
        let defaults: Vec<crate::site_settings::Rule> =
            serde_json::from_str(include_str!("../../src/site-settings-defaults.json"))
                .expect("Bundled website examples must be valid");
        let mut changed = false;
        for example in defaults {
            const LEGACY_XHS_CSS: &str = "/* 示例：隐藏小红书的发现入口 */\na#link-guide[href=\"/explore\"] {\n  display: none !important;\n}";
            const LEGACY_X_CSS: &str = "/* 示例：隐藏 X 左侧导航、右侧栏及底部导航 */\nheader[role=\"banner\"],\n[data-testid=\"sidebarColumn\"],\n[data-testid=\"BottomBar\"] {\n  display: none !important;\n}\n\n/* 主内容居中 */\n[data-testid=\"primaryColumn\"] {\n  margin-inline: auto !important;\n}";
            let legacy_css = match example.domain.as_str() {
                "xiaohongshu.com" => Some(LEGACY_XHS_CSS),
                "x.com" => Some(LEGACY_X_CSS),
                _ => None,
            };
            if let Some(legacy_css) = legacy_css {
                if let Some(existing) = self
                    .site_settings
                    .iter_mut()
                    .find(|rule| rule.domain == example.domain && rule.css == legacy_css)
                {
                    existing.css = example.css.clone();
                    changed = true;
                }
            }
            if self
                .site_settings_initialized_examples
                .contains(&example.domain)
            {
                continue;
            }
            self.site_settings_initialized_examples
                .push(example.domain.clone());
            changed = true;
            if !self
                .site_settings
                .iter()
                .any(|rule| rule.domain == example.domain)
            {
                self.site_settings.push(example);
            }
        }
        changed
    }
    pub fn save(&self, app: &tauri::AppHandle) -> Result<(), String> {
        let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        let directory = directory.join("state");
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        let temporary = directory.join("browser-session.tmp");
        std::fs::write(
            &temporary,
            serde_json::to_vec(self).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        std::fs::rename(temporary, directory.join("browser-session.json"))
            .map_err(|e| e.to_string())
    }
    pub fn visit(&mut self, url: String, title: String) {
        let visited_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        if self.history.first().is_some_and(|item| item.url == url) {
            self.history[0] = Visit {
                url,
                title,
                visited_at,
            };
        } else {
            self.history.insert(
                0,
                Visit {
                    url,
                    title,
                    visited_at,
                },
            );
            self.history.truncate(500);
        }
    }
    pub fn close(&mut self, page: ClosedPage) {
        self.closed.push(page);
        if self.closed.len() > 20 {
            self.closed.remove(0);
        }
        self.current = None;
    }
}
pub const ZOOM_LEVELS: &[f64] = &[
    0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 4.0, 5.0,
];
pub fn next_zoom(current: f64, up: bool) -> f64 {
    if up {
        ZOOM_LEVELS
            .iter()
            .copied()
            .find(|value| *value > current + 0.001)
            .unwrap_or(5.0)
    } else {
        ZOOM_LEVELS
            .iter()
            .copied()
            .rev()
            .find(|value| *value < current - 0.001)
            .unwrap_or(0.25)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn website_examples_initialize_once_and_preserve_user_changes() {
        let mut session: Session = serde_json::from_str(r#"{"site_settings":[]}"#).unwrap();
        assert!(session.initialize_site_settings_examples());
        let example = session.site_settings[0].clone();
        assert_eq!(example.domain, "xiaohongshu.com");
        assert!(example.enabled && example.include_subdomains);
        assert_eq!(example.ua_mode(), crate::site_settings::UaMode::Inherit);
        assert!(example.css.contains("a#link-guide[href=\"/explore\"]"));
        assert!(example.css.contains("visibility: hidden !important"));
        session.site_settings.clear();
        let mut restored: Session =
            serde_json::from_slice(&serde_json::to_vec(&session).unwrap()).unwrap();
        assert!(!restored.initialize_site_settings_examples());
        assert!(restored.site_settings.is_empty());

        let mut existing = Session::default();
        let mut changed = example;
        changed.css = "body { color: red; }".into();
        changed.enabled = false;
        existing.site_settings.push(changed.clone());
        assert!(existing.initialize_site_settings_examples());
        assert_eq!(
            existing
                .site_settings
                .iter()
                .find(|rule| rule.domain == changed.domain),
            Some(&changed)
        );
    }
    #[test]
    fn legacy_initialization_marker_does_not_skip_missing_examples() {
        let mut session: Session = serde_json::from_str(
            r#"{"site_settings_examples_initialized":true,"site_settings":[{"domain":"x.com","css":"existing","enabled":false}]}"#,
        ).unwrap();
        assert!(session.initialize_site_settings_examples());
        assert!(session
            .site_settings
            .iter()
            .any(|rule| rule.domain == "xiaohongshu.com"));
        let x = session
            .site_settings
            .iter()
            .find(|rule| rule.domain == "x.com")
            .unwrap();
        assert_eq!(x.css, "existing");
        assert!(!x.enabled);
        assert!(!session.initialize_site_settings_examples());
    }
    #[test]
    fn legacy_xiaohongshu_example_updates_css_and_keeps_rule_preferences() {
        let mut session = Session::default();
        session.initialize_site_settings_examples();
        let rule = session
            .site_settings
            .iter_mut()
            .find(|rule| rule.domain == "xiaohongshu.com")
            .unwrap();
        rule.css = "/* 示例：隐藏小红书的发现入口 */\na#link-guide[href=\"/explore\"] {\n  display: none !important;\n}".into();
        rule.enabled = false;
        assert!(session.initialize_site_settings_examples());
        let rule = session
            .site_settings
            .iter()
            .find(|rule| rule.domain == "xiaohongshu.com")
            .unwrap();
        assert!(rule.css.contains("visibility: hidden !important"));
        assert!(!rule.enabled);
        assert!(!session.initialize_site_settings_examples());
    }
    #[test]
    fn legacy_x_example_reserves_top_nav_space_without_changing_ua() {
        let mut session = Session::default();
        session.initialize_site_settings_examples();
        let rule = session
            .site_settings
            .iter_mut()
            .find(|rule| rule.domain == "x.com")
            .unwrap();
        rule.css = "/* 示例：隐藏 X 左侧导航、右侧栏及底部导航 */\nheader[role=\"banner\"],\n[data-testid=\"sidebarColumn\"],\n[data-testid=\"BottomBar\"] {\n  display: none !important;\n}\n\n/* 主内容居中 */\n[data-testid=\"primaryColumn\"] {\n  margin-inline: auto !important;\n}".into();
        rule.ua_mode = Some(crate::site_settings::UaMode::Mobile);
        rule.enabled = false;
        assert!(session.initialize_site_settings_examples());
        let rule = session
            .site_settings
            .iter()
            .find(|rule| rule.domain == "x.com")
            .unwrap();
        assert!(rule.css.contains("TopNavBar"));
        assert_eq!(rule.ua_mode(), crate::site_settings::UaMode::Mobile);
        assert!(!rule.enabled);
        assert!(!session.initialize_site_settings_examples());
        let rule = session
            .site_settings
            .iter_mut()
            .find(|rule| rule.domain == "x.com")
            .unwrap();
        rule.css = format!("{}\n/* user styling */", "/* 示例：隐藏 X 左侧导航、右侧栏及底部导航 */\nheader[role=\"banner\"],\n[data-testid=\"sidebarColumn\"],\n[data-testid=\"BottomBar\"] {\n  display: none !important;\n}\n\n/* 主内容居中 */\n[data-testid=\"primaryColumn\"] {\n  margin-inline: auto !important;\n}");
        let custom = rule.css.clone();
        assert!(!session.initialize_site_settings_examples());
        assert_eq!(
            session
                .site_settings
                .iter()
                .find(|rule| rule.domain == "x.com")
                .unwrap()
                .css,
            custom
        );
    }
    #[test]
    fn zoom_and_closed_pages_follow_browser_bounds_and_lifo() {
        assert_eq!(next_zoom(1.0, true), 1.1);
        assert_eq!(next_zoom(1.0, false), 0.9);
        assert_eq!(next_zoom(5.0, true), 5.0);
        let mut s = Session::default();
        s.close(ClosedPage {
            url: "a".into(),
            home: false,
            zoom: 1.0,
        });
        s.close(ClosedPage {
            url: "b".into(),
            home: false,
            zoom: 1.25,
        });
        assert_eq!(s.closed.pop().unwrap().url, "b");
        assert_eq!(s.closed.pop().unwrap().url, "a");
    }
    #[test]
    fn history_deduplicates_reload_and_keeps_newest_first() {
        let mut s = Session::default();
        s.visit("a".into(), "A".into());
        s.visit("a".into(), "A again".into());
        s.visit("b".into(), "B".into());
        assert_eq!(s.history.len(), 2);
        assert_eq!(s.history[0].url, "b");
        assert_eq!(s.history[1].title, "A again");
    }
}
