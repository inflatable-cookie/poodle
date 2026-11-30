//! Colour recipes components use to derive states from resolved tokens.
//!
//! Everything here operates in **sRGB**, the vocabulary's colour space. The
//! CSS `color-mix` behaviour both old tiers implemented was "lerp in sRGB":
//! they resolved tokens to linear first, so they had to encode, lerp, decode.
//! Node colours stay in sRGB until a backend converts them. Interpolation
//! therefore works directly on the stored channels.

use poodle_node::{ColorValue, ShadowLayer};

use crate::context::RenderContext;

/// Resolved colors for the shared solid tone surface recipe.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SolidToneSurface {
    pub background: ColorValue,
    pub border: ColorValue,
    pub foreground: ColorValue,
}

/// Resolve the shared solid treatment by promoting the tint border colour to
/// one continuous fill-and-border surface.
pub fn solid_tone_surface(
    ctx: &RenderContext<'_>,
    tone_base: ColorValue,
    is_neutral: bool,
    tint_border_mix: f32,
) -> SolidToneSurface {
    let theme = ctx.theme();
    let text_primary = theme.resolve_color("color.text.primary");
    let foreground = with_alpha(text_primary, 1.0);
    let raw = if is_neutral {
        with_alpha(
            mix_srgb(
                theme.resolve_color("color.text.secondary"),
                theme.resolve_color("color.background.surface"),
                0.50,
            ),
            1.0,
        )
    } else {
        mix_srgb(
            tone_base,
            theme.resolve_color("color.border.default"),
            tint_border_mix,
        )
    };
    let canvas = theme.resolve_color("color.background.canvas");
    let layers = [
        canvas,
        theme.resolve_color("color.background.surface"),
        theme.resolve_color("color.background.panel"),
        theme.resolve_color("color.background.elevated"),
    ];
    let background = ensure_solid_contrast(raw, canvas, &layers, foreground, 4.5);
    SolidToneSurface {
        background,
        border: background,
        foreground,
    }
}

fn relative_luminance(color: ColorValue) -> f32 {
    fn linear(channel: f32) -> f32 {
        if channel <= 0.04045 {
            channel / 12.92
        } else {
            ((channel + 0.055) / 1.055).powf(2.4)
        }
    }

    0.2126 * linear(color.0) + 0.7152 * linear(color.1) + 0.0722 * linear(color.2)
}

fn contrast_ratio(a: ColorValue, b: ColorValue) -> f32 {
    let lighter = relative_luminance(a).max(relative_luminance(b));
    let darker = relative_luminance(a).min(relative_luminance(b));
    (lighter + 0.05) / (darker + 0.05)
}

fn composite_over(foreground: ColorValue, background: ColorValue) -> ColorValue {
    let alpha = foreground.3 + background.3 * (1.0 - foreground.3);
    if alpha == 0.0 {
        return TRANSPARENT;
    }
    ColorValue(
        (foreground.0 * foreground.3 + background.0 * background.3 * (1.0 - foreground.3)) / alpha,
        (foreground.1 * foreground.3 + background.1 * background.3 * (1.0 - foreground.3)) / alpha,
        (foreground.2 * foreground.3 + background.2 * background.3 * (1.0 - foreground.3)) / alpha,
        alpha,
    )
}

/// Pull a solid surface colour minimally toward `anchor` (`background.canvas`)
/// when premultiplied mixing against a translucent border drops `foreground`
/// contrast below `min_ratio` on any supported backdrop layer. Returns
/// `surface` untouched when contrast already holds on every layer.
fn ensure_solid_contrast(
    surface: ColorValue,
    anchor: ColorValue,
    layers: &[ColorValue],
    foreground: ColorValue,
    min_ratio: f32,
) -> ColorValue {
    let clears_all = |candidate: ColorValue| {
        layers
            .iter()
            .all(|&bg| contrast_ratio(foreground, composite_over(candidate, bg)) >= min_ratio)
    };
    if clears_all(surface) {
        return surface;
    }
    let mut lo = 0.0_f32;
    let mut hi = 1.0_f32;
    let mut best = anchor;
    for _ in 0..12 {
        let mid = 0.5 * (lo + hi);
        let candidate = mix_srgb(surface, anchor, mid);
        if clears_all(candidate) {
            best = candidate;
            lo = mid;
        } else {
            hi = mid;
        }
    }
    best
}

/// sRGB-space mix matching CSS `color-mix(in srgb, a <fraction>, b)`:
/// `fraction` weights `a`, interpolating premultiplied RGB channels and alpha.
pub fn mix_srgb(a: ColorValue, b: ColorValue, fraction: f32) -> ColorValue {
    let f = fraction.clamp(0.0, 1.0);
    let inv = 1.0 - f;
    let wa = a.3 * f;
    let wb = b.3 * inv;
    let alpha = wa + wb;
    if alpha <= 0.0 {
        return TRANSPARENT;
    }
    ColorValue(
        (a.0 * wa + b.0 * wb) / alpha,
        (a.1 * wa + b.1 * wb) / alpha,
        (a.2 * wa + b.2 * wb) / alpha,
        alpha,
    )
}

/// The edge roles (`color.accent.edge`, `color.status.dangerEdge`): a
/// hairline inside a filled control whose fill would vanish into its layer.
/// A theme that needs no edge resolves the role transparent, and nothing is
/// layered. The native counterpart of the web `inset` box-shadow.
pub(crate) fn edge_hairline(ctx: &RenderContext<'_>, token: &str) -> Option<ShadowLayer> {
    let color = ctx.theme().resolve_color(token);
    (color.3 > 0.0).then(|| ShadowLayer {
        offset_x: 0.0,
        offset_y: 0.0,
        blur: 0.0,
        spread: ctx.theme().resolve_border_width("border.width.default"),
        color,
        inset: true,
    })
}

/// Copy with the alpha channel replaced.
pub fn with_alpha(c: ColorValue, alpha: f32) -> ColorValue {
    ColorValue(c.0, c.1, c.2, alpha)
}

/// Parse `#rgb` / `#rrggbb` / `#rrggbbaa` into an sRGB [`ColorValue`].
///
/// Note: the old native renderer fed hex overrides into its linear pipeline
/// *without* conversion while token colours were converted — custom-coloured
/// controls rendered brighter than intended. Here the hex lands in sRGB like
/// every other colour and converts at the backend edge, which fixes that. The
/// parity suite documents this as an intentional divergence.
pub fn hex_color(hex: &str) -> Option<ColorValue> {
    let hex = hex.strip_prefix('#').unwrap_or(hex);
    let (r, g, b, a) = match hex.len() {
        3 => {
            let r = u8::from_str_radix(&hex[0..1], 16).ok()?;
            let g = u8::from_str_radix(&hex[1..2], 16).ok()?;
            let b = u8::from_str_radix(&hex[2..3], 16).ok()?;
            (r * 17, g * 17, b * 17, 1.0)
        }
        6 => (
            u8::from_str_radix(&hex[0..2], 16).ok()?,
            u8::from_str_radix(&hex[2..4], 16).ok()?,
            u8::from_str_radix(&hex[4..6], 16).ok()?,
            1.0,
        ),
        8 => (
            u8::from_str_radix(&hex[0..2], 16).ok()?,
            u8::from_str_radix(&hex[2..4], 16).ok()?,
            u8::from_str_radix(&hex[4..6], 16).ok()?,
            u8::from_str_radix(&hex[6..8], 16).ok()? as f32 / 255.0,
        ),
        _ => return None,
    };
    Some(ColorValue(
        r as f32 / 255.0,
        g as f32 / 255.0,
        b as f32 / 255.0,
        a,
    ))
}

/// Fully transparent.
pub const TRANSPARENT: ColorValue = ColorValue(0.0, 0.0, 0.0, 0.0);
/// Pure black, for the contract's darkening mixes.
pub const BLACK: ColorValue = ColorValue(0.0, 0.0, 0.0, 1.0);

/// Pure white, for the contract's lightening mixes.
pub const WHITE: ColorValue = ColorValue(1.0, 1.0, 1.0, 1.0);

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TestThemeProvider;
    use poodle_adapter::ThemeProvider;
    use poodle_tokens::themes;

    #[test]
    fn solid_tone_surface_promotes_tint_borders_with_readable_primary_foreground() {
        let themes = [
            &themes::CLAY,
            &themes::COBALT,
            &themes::ECLIPSE,
            &themes::FOREST,
            &themes::GRAPHITE,
            &themes::HORNET,
            &themes::ICEBERG,
            &themes::MEADOW,
            &themes::MIDNIGHT,
            &themes::NORD,
            &themes::ROSE,
            &themes::SOLARIZED,
        ];
        let tone_tokens = [
            "color.status.info",
            "color.status.success",
            "color.status.warning",
            "color.status.danger",
        ];
        let mut floor = f32::INFINITY;
        let mut floor_name = "";

        for definition in themes {
            let provider = TestThemeProvider::from_theme(definition);
            let ctx = RenderContext::new(&provider);
            let neutral = solid_tone_surface(
                &ctx,
                provider.resolve_color("color.text.secondary"),
                true,
                0.34,
            );
            let neutral_ratio = contrast_ratio(neutral.foreground, neutral.background);
            assert_eq!(neutral.border, neutral.background);
            if neutral_ratio < floor {
                floor = neutral_ratio;
                floor_name = definition.name;
            }
            assert!(
                neutral_ratio >= 4.5,
                "neutral solid contrast below 4.5:1 in {} ({neutral_ratio:.3})",
                definition.name
            );

            let backdrops = [
                ("canvas", provider.resolve_color("color.background.canvas")),
                (
                    "surface",
                    provider.resolve_color("color.background.surface"),
                ),
                ("panel", provider.resolve_color("color.background.panel")),
                (
                    "elevated",
                    provider.resolve_color("color.background.elevated"),
                ),
            ];

            for token in tone_tokens {
                let surface = solid_tone_surface(&ctx, provider.resolve_color(token), false, 0.34);
                assert_eq!(surface.border, surface.background);
                for (layer_name, backdrop) in backdrops {
                    let effective_background = composite_over(surface.background, backdrop);
                    let ratio = contrast_ratio(surface.foreground, effective_background);
                    if ratio < floor {
                        floor = ratio;
                        floor_name = definition.name;
                    }
                    assert!(
                        ratio >= 4.5,
                        "solid contrast below 4.5:1 for {token} over {layer_name} in {} ({ratio:.3})",
                        definition.name
                    );
                }
            }

            let accent = solid_tone_surface(
                &ctx,
                provider.resolve_color("color.accent.base"),
                false,
                0.24,
            );
            assert_eq!(accent.border, accent.background);
            for (layer_name, backdrop) in backdrops {
                let accent_background = composite_over(accent.background, backdrop);
                let accent_ratio = contrast_ratio(accent.foreground, accent_background);
                if accent_ratio < floor {
                    floor = accent_ratio;
                    floor_name = definition.name;
                }
                assert!(
                    accent_ratio >= 4.5,
                    "solid accent contrast below 4.5:1 over {layer_name} in {} ({accent_ratio:.3})",
                    definition.name
                );
            }
        }

        println!("solid tone foreground contrast floor: {floor:.3}:1 ({floor_name})");
        assert!(
            floor >= 4.5,
            "expected the shared solid recipe to clear 4.5:1"
        );
    }

    #[test]
    fn mix_srgb_premultiplies_translucent_inputs_like_css_color_mix() {
        // Role mapping study (poodle#228) §5: 32% of #1668d6 into Iceberg's
        // 9%-alpha border (#131a22 at 9% alpha).
        // CSS `color-mix(in srgb, #1668d6 32%, rgba(19, 26, 34, 0.09))`:
        //   alpha = 1.0 * 0.32 + 0.09 * 0.68 = 0.3812
        //   r = (22/255 * 0.32 + 19/255 * 0.0612) / 0.3812 ≈ 0.0844 (#16)
        //   g = (104/255 * 0.32 + 26/255 * 0.0612) / 0.3812 ≈ 0.3587 (#5b)
        //   b = (214/255 * 0.32 + 34/255 * 0.0612) / 0.3812 ≈ 0.7259 (#b9)
        let accent = hex_color("#1668d6").expect("valid hex");
        let border = ColorValue(19.0 / 255.0, 26.0 / 255.0, 34.0 / 255.0, 0.09);
        let mixed = mix_srgb(accent, border, 0.32);

        let expected_alpha = 0.32 + 0.09 * 0.68;
        let expected_r = (accent.0 * 0.32 + border.0 * 0.09 * 0.68) / expected_alpha;
        let expected_g = (accent.1 * 0.32 + border.1 * 0.09 * 0.68) / expected_alpha;
        let expected_b = (accent.2 * 0.32 + border.2 * 0.09 * 0.68) / expected_alpha;

        assert!((mixed.0 - expected_r).abs() < 1e-6, "r: {}", mixed.0);
        assert!((mixed.1 - expected_g).abs() < 1e-6, "g: {}", mixed.1);
        assert!((mixed.2 - expected_b).abs() < 1e-6, "b: {}", mixed.2);
        assert!((mixed.3 - expected_alpha).abs() < 1e-6, "a: {}", mixed.3);
        // Quantised 8-bit sRGB channels match CSS (~#165bb9, not unpremultiplied ~#14335c).
        assert_eq!((mixed.0 * 255.0).round() as u8, 0x16);
        assert_eq!((mixed.1 * 255.0).round() as u8, 0x5b);
        assert_eq!((mixed.2 * 255.0).round() as u8, 0xb9);

        // Mixing with TRANSPARENT preserves RGB and scales alpha (CSS color-mix(..., transparent)).
        let translucent = mix_srgb(accent, TRANSPARENT, 0.40);
        assert!((translucent.0 - accent.0).abs() < 1e-6);
        assert!((translucent.1 - accent.1).abs() < 1e-6);
        assert!((translucent.2 - accent.2).abs() < 1e-6);
        assert!((translucent.3 - 0.40).abs() < 1e-6);

        // Two opaque colours reduce to straight sRGB interpolation.
        let opaque = mix_srgb(accent, WHITE, 0.25);
        assert!((opaque.0 - (accent.0 * 0.25 + 0.75)).abs() < 1e-6);
        assert!((opaque.1 - (accent.1 * 0.25 + 0.75)).abs() < 1e-6);
        assert!((opaque.2 - (accent.2 * 0.25 + 0.75)).abs() < 1e-6);
        assert!((opaque.3 - 1.0).abs() < 1e-6);

        // Two fully transparent colours return TRANSPARENT without NaN.
        assert_eq!(mix_srgb(TRANSPARENT, TRANSPARENT, 0.5), TRANSPARENT);
    }
}

fn to_linear(c: f32) -> f32 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn srgb_encode(c: f32) -> f32 {
    if c <= 0.003_130_8 {
        c * 12.92
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

/// Linear-space mix: `fraction` weights `a`. Decode → lerp → encode.
///
/// Distinct from [`mix_srgb`]: the old tier had BOTH recipes — `color_mix`
/// lerps in sRGB gamma (most state recipes), while `tabs::blend` lerps the
/// linear values directly (card/block selected fills). A first `mix_linear`
/// was deleted when nothing used it; tabs is the component that proved the
/// second recipe real.
pub fn mix_linear(a: ColorValue, b: ColorValue, fraction: f32) -> ColorValue {
    let f = fraction.clamp(0.0, 1.0);
    let inv = 1.0 - f;
    let mix_c = |x: f32, y: f32| srgb_encode(to_linear(x) * f + to_linear(y) * inv);
    ColorValue(
        mix_c(a.0, b.0),
        mix_c(a.1, b.1),
        mix_c(a.2, b.2),
        a.3 * f + b.3 * inv,
    )
}

// ── Picker color math (ColorPicker) ─────────────────────────────────────────
// Ported from the old tier's theme_ext; values stay sRGB like everything in
// the node vocabulary (backends convert at their edge).

/// HSV color components. `h` in 0–360, `s`/`v` in 0–100, `a` 0–1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hsv {
    pub h: f32,
    pub s: f32,
    pub v: f32,
    pub a: f32,
}

/// RGB channels in 0–255 (rounded) plus alpha 0–1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rgb255 {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: f32,
}

/// HSL color components. `h` in 0–360, `s`/`l` in 0–100.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hsl {
    pub h: u16,
    pub s: u8,
    pub l: u8,
}

/// Parse a hex string (#rgb / #rrggbb / #rrggbbaa) into RGB + alpha.
/// Returns `None` for malformed input.
pub fn hex_to_rgb255(hex: &str) -> Option<Rgb255> {
    let hex = hex.strip_prefix('#').unwrap_or(hex);
    let (r, g, b, a) = match hex.len() {
        3 => {
            let r = u8::from_str_radix(&hex[0..1], 16).ok()?;
            let g = u8::from_str_radix(&hex[1..2], 16).ok()?;
            let b = u8::from_str_radix(&hex[2..3], 16).ok()?;
            (r * 17, g * 17, b * 17, 1.0)
        }
        6 => (
            u8::from_str_radix(&hex[0..2], 16).ok()?,
            u8::from_str_radix(&hex[2..4], 16).ok()?,
            u8::from_str_radix(&hex[4..6], 16).ok()?,
            1.0,
        ),
        8 => (
            u8::from_str_radix(&hex[0..2], 16).ok()?,
            u8::from_str_radix(&hex[2..4], 16).ok()?,
            u8::from_str_radix(&hex[4..6], 16).ok()?,
            u8::from_str_radix(&hex[6..8], 16).ok()? as f32 / 255.0,
        ),
        _ => return None,
    };
    Some(Rgb255 { r, g, b, a })
}

/// Convert RGB (0–255) to HSV.
pub fn rgb_to_hsv(rgb: Rgb255) -> Hsv {
    let r = rgb.r as f32 / 255.0;
    let g = rgb.g as f32 / 255.0;
    let b = rgb.b as f32 / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let d = max - min;

    let mut h = 0.0;
    if d > 0.0 {
        h = if max == r {
            ((g - b) / d).rem_euclid(6.0)
        } else if max == g {
            (b - r) / d + 2.0
        } else {
            (r - g) / d + 4.0
        } * 60.0;
    }
    if h < 0.0 {
        h += 360.0;
    }
    let s = if max == 0.0 { 0.0 } else { d / max };
    Hsv {
        h: h.round(),
        s: (s * 100.0).round(),
        v: (max * 100.0).round(),
        a: rgb.a,
    }
}

/// Convert HSV to RGB (0–255). `h` 0–360, `s`/`v` 0–100.
pub fn hsv_to_rgb255(h: f32, s: f32, v: f32, a: f32) -> Rgb255 {
    let s = s / 100.0;
    let v = v / 100.0;
    let c = v * s;
    let hp = (h / 60.0).rem_euclid(6.0);
    let x = c * (1.0 - (hp.rem_euclid(2.0) - 1.0).abs());
    let (r1, g1, b1) = match hp as u32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    let m = v - c;
    Rgb255 {
        r: (((r1 + m) * 255.0).round()).clamp(0.0, 255.0) as u8,
        g: (((g1 + m) * 255.0).round()).clamp(0.0, 255.0) as u8,
        b: (((b1 + m) * 255.0).round()).clamp(0.0, 255.0) as u8,
        a,
    }
}

/// Convert HSV to HSL channels (for the HSL input-mode display).
pub fn hsv_to_hsl(h: f32, s: f32, v: f32) -> Hsl {
    let s = s / 100.0;
    let v = v / 100.0;
    let l = v * (1.0 - s / 2.0);
    let sl = if l == 0.0 || l == 1.0 {
        0.0
    } else {
        (v - l) / l.min(1.0 - l)
    };
    Hsl {
        h: h.round() as u16,
        s: (sl * 100.0).round() as u8,
        l: (l * 100.0).round() as u8,
    }
}

/// Convert RGB (0–255) into an sRGB `ColorValue`, applying the given alpha.
pub fn rgb255_to_color(rgb: Rgb255, alpha: f32) -> ColorValue {
    ColorValue(
        rgb.r as f32 / 255.0,
        rgb.g as f32 / 255.0,
        rgb.b as f32 / 255.0,
        alpha,
    )
}

/// The pure-hue base color `hsl(h, 100%, 50%)` used as the gradient-pad
/// background. Returns an opaque sRGB `ColorValue`.
pub fn pure_hue_color(h: f32) -> ColorValue {
    // hsl(h,100%,50%) == hsv(h,100,100) in RGB terms.
    rgb255_to_color(hsv_to_rgb255(h, 100.0, 100.0, 1.0), 1.0)
}
