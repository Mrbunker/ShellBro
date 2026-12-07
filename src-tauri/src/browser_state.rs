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
            .and_then(|path| std::fs::read(path.join("browser-session.json")).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        if !(0.25..=5.0).contains(&session.zoom) {
            session.zoom = 1.0;
        }
        Self(Mutex::new(RuntimeState {
            generation: 0,
            session,
            bounds: None,
        }))
    }
}
impl Session {
    pub fn save(&self, app: &tauri::AppHandle) -> Result<(), String> {
        let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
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
