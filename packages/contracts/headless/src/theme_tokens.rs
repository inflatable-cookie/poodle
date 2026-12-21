//! Semantic colour tokens from resolved theme roles. Mirrors poodle-core's
//! `theme-tokens.ts`: the same token paths and the same `#rrggbb` or
//! `#rrggbbaa` literals, verified by the shared theme token vectors.

use std::collections::BTreeMap;

use crate::theme_resolver::color::{alpha, fit_away, over};
use crate::theme_resolver::{ThemeColor, ThemeRoles, ThemeScheme};

/// Each resolver role and the one token it feeds. Light schemes swap the two
/// lowest layers, so `background.surface` stays the darker of the pair.
const THEME_ROLE_TOKENS: [(&str, &str); 54] = [
    ("layer.canvas", "color.background.canvas"),
    ("layer.surface", "color.background.surface"),
    ("layer.raised", "color.background.panel"),
    ("layer.overlay", "color.background.elevated"),
    ("scrim", "color.background.overlay"),
    ("text.primary", "color.text.primary"),
    ("text.secondary", "color.text.secondary"),
    ("text.disabled", "color.text.disabled"),
    ("fill.rest", "color.fill.rest"),
    ("fill.hover", "color.fill.hover"),
    ("fill.active", "color.fill.active"),
    ("select.neutral", "color.select.neutral"),
    ("select.accent", "color.select.accent"),
    ("border.subtle", "color.border.subtle"),
    ("border.strong", "color.border.strong"),
    ("accent.fill", "color.accent.base"),
    ("accent.fill-hover", "color.accent.hover"),
    ("accent.fill-active", "color.accent.active"),
    ("accent.on", "color.accent.on"),
    ("accent.text", "color.accent.text"),
    ("accent.line", "color.accent.line"),
    ("accent.edge", "color.accent.edge"),
    ("status.success.fg", "color.status.success"),
    ("status.success.bg", "color.status.successFill"),
    ("status.warning.fg", "color.status.warning"),
    ("status.warning.bg", "color.status.warningFill"),
    ("status.danger.fg", "color.status.danger"),
    ("status.danger.bg", "color.status.dangerFill"),
    ("status.info.fg", "color.status.info"),
    ("status.info.bg", "color.status.infoFill"),
    ("status.success.solid", "color.status.successSolid"),
    (
        "status.success.solid-hover",
        "color.status.successSolidHover",
    ),
    (
        "status.success.solid-active",
        "color.status.successSolidActive",
    ),
    ("status.success.on", "color.status.successOn"),
    ("status.warning.solid", "color.status.warningSolid"),
    (
        "status.warning.solid-hover",
        "color.status.warningSolidHover",
    ),
    (
        "status.warning.solid-active",
        "color.status.warningSolidActive",
    ),
    ("status.warning.on", "color.status.warningOn"),
    ("status.danger.solid", "color.status.dangerSolid"),
    ("status.danger.solid-hover", "color.status.dangerSolidHover"),
    (
        "status.danger.solid-active",
        "color.status.dangerSolidActive",
    ),
    ("status.danger.on", "color.status.dangerOn"),
    ("status.danger.edge", "color.status.dangerEdge"),
    ("syntax.comment", "color.syntax.comment"),
    ("syntax.keyword", "color.syntax.keyword"),
    ("syntax.string", "color.syntax.string"),
    ("syntax.literal", "color.syntax.literal"),
    ("syntax.type", "color.syntax.type"),
    ("syntax.callable", "color.syntax.callable"),
    ("syntax.property", "color.syntax.property"),
    ("syntax.operator", "color.syntax.operator"),
    ("syntax.punctuation", "color.syntax.punctuation"),
    ("syntax.invalid", "color.syntax.invalid"),
    ("shadow", "color.shadow.ambient"),
];

/// A colour whose channels and alpha stay fractional, as the TypeScript
/// `mix` leaves them. Channels and alpha both run 0–255.
type Fine = [f64; 4];

fn fine([r, g, b, a]: ThemeColor) -> Fine {
    [f64::from(r), f64::from(g), f64::from(b), f64::from(a)]
}

/// CSS `color-mix(in srgb, …)`: interpolates premultiplied channels.
fn mix(front: ThemeColor, back: ThemeColor, weight: f64) -> Fine {
    let front_alpha = f64::from(front[3]) * weight;
    let back_alpha = f64::from(back[3]) * (1.0 - weight);
    let opacity = front_alpha + back_alpha;
    if opacity == 0.0 {
        return [0.0; 4];
    }
    let channel =
        |i: usize| (f64::from(front[i]) * front_alpha + f64::from(back[i]) * back_alpha) / opacity;
    [channel(0), channel(1), channel(2), opacity]
}

/// JavaScript `Math.round` on a clamped channel.
fn js_round(value: f64) -> u8 {
    (value.clamp(0.0, 255.0) + 0.5).floor() as u8
}

fn hex_channel(value: f64) -> String {
    format!("{:02x}", js_round(value))
}

/// Mirrors `rgbToHex(r, g, b, a / 255)`: the alpha pair is written only when
/// the alpha is below full opacity.
fn hex(color: Fine) -> String {
    let [r, g, b, a] = color;
    let base = format!("#{}{}{}", hex_channel(r), hex_channel(g), hex_channel(b));
    let unit = a / 255.0;
    if unit < 1.0 {
        format!("{base}{}", hex_channel(unit * 255.0))
    } else {
        base
    }
}

/// Map resolved roles to Poodle's semantic colour tokens, as `#rrggbb` or
/// `#rrggbbaa`. `scheme` is the scheme the roles were resolved for.
pub fn theme_tokens(roles: &ThemeRoles, scheme: ThemeScheme) -> BTreeMap<&'static str, String> {
    let light = scheme == ThemeScheme::Light;
    let mut fed: BTreeMap<&'static str, ThemeColor> = THEME_ROLE_TOKENS
        .iter()
        .map(|&(role, path)| (path, roles[role]))
        .collect();
    if light {
        fed.insert("color.background.canvas", roles["layer.surface"]);
        fed.insert("color.background.surface", roles["layer.canvas"]);
    }

    let surface = fed["color.background.surface"];
    let layers = [
        roles["layer.canvas"],
        roles["layer.surface"],
        roles["layer.raised"],
        roles["layer.overlay"],
    ];
    let selection = roles["select.accent"];
    let selection_opacity = f64::from(selection[3]) / 255.0;
    let subtle_selection = alpha(selection, (selection_opacity * 14.0) / 18.0);
    let border = roles["border.subtle"];

    let tertiary_direction = if light { -1.0 } else { 1.0 };
    let inverse = if light {
        "layer.overlay"
    } else {
        "layer.canvas"
    };

    let mut tokens: BTreeMap<&'static str, Fine> = fed
        .into_iter()
        .map(|(path, color)| (path, fine(color)))
        .collect();
    let derived: [(&'static str, Fine); 14] = [
        ("color.surface.hover", fine(roles["fill.hover"])),
        (
            "color.text.tertiary",
            fine(fit_away(roles["text.disabled"], &layers, 4.5, tertiary_direction).color),
        ),
        // Inverse text is a surface colour: the layer furthest from the ink.
        ("color.text.inverse", fine(roles[inverse])),
        ("color.border.default", fine(border)),
        ("color.accent.focusRing", fine(roles["accent.line"])),
        ("color.icon.primary", fine(roles["text.primary"])),
        ("color.icon.muted", fine(roles["text.secondary"])),
        ("color.select.accentSubtle", fine(subtle_selection)),
        (
            "color.select.accentStrong",
            fine(alpha(selection, (selection_opacity * 22.0) / 18.0)),
        ),
        (
            "color.select.accentSurface",
            fine(over(subtle_selection, surface)),
        ),
        (
            "color.select.accentSurfaceHover",
            fine(over(selection, surface)),
        ),
        (
            "color.select.accentBorder",
            mix(roles["accent.text"], border, 0.32),
        ),
        (
            "color.select.accentBorderStrong",
            mix(roles["accent.text"], border, 0.42),
        ),
        (
            "color.fill.unselected",
            fine(alpha(roles["text.primary"], 0.14)),
        ),
    ];
    tokens.extend(derived);

    tokens
        .into_iter()
        .map(|(path, color)| (path, hex(color)))
        .collect()
}
