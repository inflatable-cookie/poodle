//! Pointer geometry for audio controls.

use super::value_controls::FaderOrientation;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AudioPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AudioRect {
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
}

pub fn hit_test_rect(point: AudioPoint, rect: AudioRect) -> bool {
    point.x >= rect.left
        && point.x <= rect.left + rect.width
        && point.y >= rect.top
        && point.y <= rect.top + rect.height
}

pub fn hit_test_circle(point: AudioPoint, rect: AudioRect) -> bool {
    let radius = rect.width.min(rect.height) / 2.0;
    let center_x = rect.left + rect.width / 2.0;
    let center_y = rect.top + rect.height / 2.0;
    (point.x - center_x).hypot(point.y - center_y) <= radius
}

/// Standard 270 degree knob sweep: -135 degrees is zero and +135 degrees is one.
pub fn knob_point_to_norm(point: AudioPoint, rect: AudioRect) -> f64 {
    let x = point.x - (rect.left + rect.width / 2.0);
    let y = point.y - (rect.top + rect.height / 2.0);
    let mut degrees = y.atan2(x) * 180.0 / std::f64::consts::PI + 90.0;
    if degrees < -180.0 {
        degrees += 360.0;
    }
    if degrees > 180.0 {
        degrees -= 360.0;
    }
    ((degrees + 135.0) / 270.0).clamp(0.0, 1.0)
}

pub fn fader_point_to_norm(
    point: AudioPoint,
    rect: AudioRect,
    orientation: FaderOrientation,
) -> f64 {
    match orientation {
        FaderOrientation::Horizontal => {
            ((point.x - rect.left) / rect.width.max(1.0)).clamp(0.0, 1.0)
        }
        FaderOrientation::Vertical => {
            1.0 - ((point.y - rect.top) / rect.height.max(1.0)).clamp(0.0, 1.0)
        }
    }
}

/// Normalized pad coordinates: x increases right and y increases upward.
pub fn xy_pad_point_to_norm(point: AudioPoint, rect: AudioRect) -> (f64, f64) {
    (
        ((point.x - rect.left) / rect.width.max(1.0)).clamp(0.0, 1.0),
        1.0 - ((point.y - rect.top) / rect.height.max(1.0)).clamp(0.0, 1.0),
    )
}
