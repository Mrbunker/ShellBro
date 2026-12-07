#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Intersect a DOM rectangle with the latest native viewport. DOM measurements
/// can arrive after the window has resized, so an oversized rectangle is normal.
pub fn fit_to_viewport(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    viewport_width: f64,
    viewport_height: f64,
) -> Result<Option<Bounds>, &'static str> {
    if ![x, y, width, height, viewport_width, viewport_height]
        .iter()
        .all(|value| value.is_finite())
        || width < 0.0
        || height < 0.0
    {
        return Err("Invalid browser bounds");
    }
    let left = x.max(0.0);
    let top = y.max(0.0);
    let right = (x + width).min(viewport_width);
    let bottom = (y + height).min(viewport_height);
    if right - left < 1.0 || bottom - top < 1.0 {
        return Ok(None);
    }
    Ok(Some(Bounds {
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clips_a_measurement_from_before_the_window_shrank() {
        assert_eq!(
            fit_to_viewport(333.0, 54.0, 947.0, 724.0, 860.0, 560.0),
            Ok(Some(Bounds {
                x: 333.0,
                y: 54.0,
                width: 527.0,
                height: 506.0
            }))
        );
    }

    #[test]
    fn keeps_fractional_css_coordinates_inside_the_viewport() {
        let bounds = fit_to_viewport(300.25, 52.0, 980.75, 848.5, 1280.0, 900.0)
            .unwrap()
            .unwrap();
        assert_eq!(bounds.x + bounds.width, 1280.0);
        assert_eq!(bounds.y + bounds.height, 900.0);
    }

    #[test]
    fn skips_minimized_or_temporarily_hidden_layouts() {
        assert_eq!(
            fit_to_viewport(300.0, 52.0, 900.0, 700.0, 0.0, 0.0),
            Ok(None)
        );
        assert_eq!(
            fit_to_viewport(300.0, 52.0, 0.0, 0.0, 1280.0, 900.0),
            Ok(None)
        );
        assert_eq!(
            fit_to_viewport(1300.0, 52.0, 100.0, 100.0, 1280.0, 900.0),
            Ok(None)
        );
    }

    #[test]
    fn rejects_corrupt_coordinates() {
        assert!(fit_to_viewport(f64::NAN, 0.0, 100.0, 100.0, 1280.0, 900.0).is_err());
        assert!(fit_to_viewport(0.0, 0.0, -100.0, 100.0, 1280.0, 900.0).is_err());
    }
}
