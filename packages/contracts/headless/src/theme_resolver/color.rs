use crate::color::{
    linear_to_srgb, oklab_to_linear_srgb, rgb_to_hex, srgb_to_linear, srgb_to_oklab, Rgb,
};

use super::ThemeColor;

pub(super) const BLACK: ThemeColor = [0, 0, 0, 255];
pub(super) const WHITE: ThemeColor = [255; 4];

fn byte(value: f64) -> u8 {
    (value.clamp(0.0, 1.0) * 255.0).round() as u8
}

pub(super) fn rgb(r: f64, g: f64, b: f64) -> ThemeColor {
    [byte(r), byte(g), byte(b), 255]
}

pub(super) fn alpha([r, g, b, _]: ThemeColor, a: f64) -> ThemeColor {
    [r, g, b, byte(a)]
}

pub(super) fn hex([r, g, b, a]: ThemeColor) -> String {
    rgb_to_hex(Rgb { r, g, b }, Some(unit(a)))
}

fn unit(channel: u8) -> f64 {
    f64::from(channel) / 255.0
}

pub(super) fn linear_luminance([r, g, b]: [f64; 3]) -> f64 {
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

fn luminance([r, g, b, _]: ThemeColor) -> f64 {
    linear_luminance([r, g, b].map(|c| srgb_to_linear(unit(c))))
}

pub(super) fn flare(y: f64) -> f64 {
    (y + 0.01).cbrt()
}

pub(super) fn flare_to_luminance(value: f64) -> f64 {
    value * value * value - 0.01
}

fn contrast(fg: ThemeColor, bg: ThemeColor) -> f64 {
    let a = luminance(fg);
    let b = luminance(bg);
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

pub(super) fn over(fg: ThemeColor, bg: ThemeColor) -> ThemeColor {
    let a = unit(fg[3]);
    let channel = |i: usize| unit(fg[i]) * a + unit(bg[i]) * (1.0 - a);
    rgb(channel(0), channel(1), channel(2))
}

pub(super) fn to_lab([r, g, b, _]: ThemeColor) -> (f64, f64, f64) {
    srgb_to_oklab(unit(r), unit(g), unit(b))
}

pub(super) fn vector(chroma: f64, hue: f64) -> (f64, f64) {
    let radians = hue * std::f64::consts::PI / 180.0;
    (chroma * radians.cos(), chroma * radians.sin())
}

pub(super) fn polar(a: f64, b: f64) -> (f64, f64) {
    let hue = b.atan2(a) * 180.0 / std::f64::consts::PI;
    (a.hypot(b), if hue < 0.0 { hue + 360.0 } else { hue })
}

pub(super) fn to_lch(color: ThemeColor) -> (f64, f64, f64) {
    let (lightness, a, b) = to_lab(color);
    let (chroma, hue) = polar(a, b);
    // Snap greys before fitting to avoid off-grey at a rounding boundary.
    if chroma < 1e-6 {
        (lightness, 0.0, 0.0)
    } else {
        (lightness, chroma, hue)
    }
}

fn in_gamut(channels: [f64; 3]) -> bool {
    channels.iter().all(|c| (-1e-7..=1.0 + 1e-7).contains(c))
}

pub(super) fn lch_to_linear(lightness: f64, chroma: f64, hue: f64) -> [f64; 3] {
    let lightness = lightness.clamp(0.0, 1.0);
    let (a, b) = vector(1.0, hue);
    let at = |c| oklab_to_linear_srgb(lightness, c * a, c * b);
    let chroma = highest_in(|c| in_gamut(at(c)), 0.0, chroma).unwrap_or(0.0);
    at(chroma).map(|c| c.clamp(0.0, 1.0))
}

pub(super) fn lch(lightness: f64, chroma: f64, hue: f64) -> ThemeColor {
    let [r, g, b] = lch_to_linear(lightness, chroma, hue).map(linear_to_srgb);
    rgb(r, g, b)
}

pub(super) fn flare_distance(x: ThemeColor, y: ThemeColor) -> f64 {
    let (_, a1, b1) = to_lab(x);
    let (_, a2, b2) = to_lab(y);
    (flare(luminance(x)) - flare(luminance(y)))
        .hypot(a1 - a2)
        .hypot(b1 - b2)
}

// Both searches use the prototype's fixed 24 steps.
pub(super) fn lowest_in(test: impl Fn(f64) -> bool, mut low: f64, mut high: f64) -> Option<f64> {
    if !test(high) {
        return None;
    }
    if test(low) {
        return Some(low);
    }
    for _ in 0..24 {
        let mid = (low + high) / 2.0;
        if test(mid) {
            high = mid;
        } else {
            low = mid;
        }
    }
    Some(high)
}

fn highest_in(test: impl Fn(f64) -> bool, mut low: f64, mut high: f64) -> Option<f64> {
    if !test(low) {
        return None;
    }
    if test(high) {
        return Some(high);
    }
    for _ in 0..24 {
        let mid = (low + high) / 2.0;
        if test(mid) {
            low = mid;
        } else {
            high = mid;
        }
    }
    Some(low)
}

fn min_contrast(color: ThemeColor, backgrounds: &[ThemeColor]) -> f64 {
    backgrounds
        .iter()
        .map(|&bg| contrast(color, bg))
        .fold(f64::INFINITY, f64::min)
}

// Yellows darken toward amber. The correction peaks at 105°.
fn hue_at(hue: f64, offset: f64) -> f64 {
    if offset >= 0.0 {
        return hue;
    }
    let weight = (1.0 - (hue - 105.0).abs() / 35.0).max(0.0);
    hue - 28.0 * weight * (-offset / 0.35).min(1.0)
}

fn fit_lightness(test: impl Fn(f64) -> bool, lightness: f64, direction: f64) -> Option<f64> {
    if direction > 0.0 {
        lowest_in(test, lightness, 1.0)
    } else {
        highest_in(test, 0.0, lightness)
    }
}

const FIT_MARGIN: f64 = 0.05;
const ON_STRONG: f64 = 7.0;
/// The least a scheme's own ink may reach on a picked accent before the other
/// ink takes over.
const ON_FLOOR: f64 = 3.0;

pub(super) struct Fit {
    pub color: ThemeColor,
    pub moved: bool,
}

pub(super) fn fit_away(
    start: ThemeColor,
    backgrounds: &[ThemeColor],
    target: f64,
    direction: f64,
) -> Fit {
    let target = target + FIT_MARGIN;
    if min_contrast(start, backgrounds) >= target {
        return Fit {
            color: start,
            moved: false,
        };
    }
    let (lightness, chroma, hue) = to_lch(start);
    let at = |l| lch(l, chroma, hue_at(hue, l - lightness));
    let found = fit_lightness(
        |l| min_contrast(at(l), backgrounds) >= target,
        lightness,
        direction,
    );
    let color = found.map_or(if direction > 0.0 { WHITE } else { BLACK }, at);
    Fit { color, moved: true }
}

pub(super) struct FillStates {
    pub hover: ThemeColor,
    pub active: ThemeColor,
}

/// Hover and press for a solid fill. Both darken while the label keeps
/// min(its resting contrast, 7:1); a fill that cannot darken lightens instead.
pub(super) fn fill_states(fill: ThemeColor, on: ThemeColor) -> FillStates {
    let keep = contrast(fill, on).min(ON_STRONG + FIT_MARGIN);
    let (lightness, chroma, hue) = to_lch(fill);
    let shade = |offset| lch(lightness + offset, chroma, hue_at(hue, offset));
    let holds = |offset| contrast(shade(offset), on) >= keep;
    let hover_step = 0.04;
    let active_step = 0.08;
    let darken = lightness - hover_step >= 0.03 && holds(-hover_step);
    let lighter_step =
        |step| highest_in(|x| lightness + x <= 0.985 && holds(x), 0.0, step).unwrap_or(0.0);
    let (hover, press) = if darken {
        (
            -hover_step,
            -highest_in(
                |x| lightness - x >= 0.03 && holds(-x),
                hover_step,
                active_step,
            )
            .unwrap_or(0.0),
        )
    } else {
        (lighter_step(hover_step), lighter_step(active_step))
    };

    FillStates {
        hover: shade(hover),
        active: shade(press),
    }
}

pub(super) struct AccentFill {
    pub fill: ThemeColor,
    pub on: ThemeColor,
    pub hover: ThemeColor,
    pub active: ThemeColor,
    pub on_contrast: f64,
}

/// The accent fill is the picked colour. Its label is white in light themes and
/// dark ink in dark themes; a custom accent the scheme's ink cannot reach 3:1
/// on takes the other one.
pub(super) fn accent_fill(picked: ThemeColor, light: bool) -> AccentFill {
    let (_, chroma, hue) = to_lch(picked);
    let dark_ink = lch(0.18, (chroma * 0.3).min(0.04), hue);
    let (own, other) = if light {
        (WHITE, dark_ink)
    } else {
        (dark_ink, WHITE)
    };
    let on = if contrast(picked, own) >= ON_FLOOR {
        own
    } else {
        other
    };
    let states = fill_states(picked, on);
    AccentFill {
        fill: picked,
        on,
        hover: states.hover,
        active: states.active,
        on_contrast: contrast(picked, on),
    }
}
