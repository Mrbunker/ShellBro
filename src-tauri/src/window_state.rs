use serde::{Deserialize, Serialize};
use std::path::Path;

pub const MIN_WIDTH: f64 = 560.0;
pub const MIN_HEIGHT: f64 = 560.0;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
pub struct WindowSize {
    pub width: f64,
    pub height: f64,
}

impl Default for WindowSize {
    fn default() -> Self {
        Self {
            width: 1280.0,
            height: 900.0,
        }
    }
}

impl WindowSize {
    fn valid(self) -> bool {
        self.width.is_finite()
            && self.height.is_finite()
            && self.width >= MIN_WIDTH
            && self.height >= MIN_HEIGHT
    }

    pub fn load(path: &Path) -> Self {
        std::fs::read(path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok())
            .filter(|size| size.valid())
            .unwrap_or_default()
    }

    pub fn save(self, path: &Path) -> Result<(), String> {
        if !self.valid() {
            return Ok(());
        }
        if let Some(directory) = path.parent() {
            std::fs::create_dir_all(directory).map_err(|e| e.to_string())?;
        }
        let temporary = path.with_extension("tmp");
        std::fs::write(
            &temporary,
            serde_json::to_vec(&self).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        std::fs::rename(temporary, path).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn size_survives_restart_and_invalid_resize_keeps_saved_size() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("settings/window-size.json");
        assert_eq!(WindowSize::load(&path), WindowSize::default());
        let size = WindowSize {
            width: MIN_WIDTH,
            height: 720.0,
        };
        size.save(&path).unwrap();
        assert_eq!(WindowSize::load(&path), size);
        for invalid in [
            WindowSize {
                width: 0.0,
                height: 0.0,
            },
            WindowSize {
                width: MIN_WIDTH - 1.0,
                height: 720.0,
            },
            WindowSize {
                width: f64::NAN,
                height: 720.0,
            },
        ] {
            invalid.save(&path).unwrap();
            assert_eq!(WindowSize::load(&path), size);
        }
    }

    #[test]
    fn corrupted_or_invalid_saved_size_uses_defaults() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("window-size.json");
        for contents in [
            "{",
            "{}",
            r#"{"width":-1,"height":900}"#,
            r#"{"width":1280,"height":0}"#,
        ] {
            std::fs::write(&path, contents).unwrap();
            assert_eq!(WindowSize::load(&path), WindowSize::default());
        }
    }
}
