//! Pill — chip/badge label across tones, appearances, sizes and typographies.
//!
//! Contract: `docs/contracts/components/pill.md`

use std::sync::Arc;

use poodle_node::{
    ColorValue, CrossAxisAlignment, CursorHint, FocusRing, FontFamily, LayoutDirection,
    LayoutSizing, MainAxisAlignment, Node, NodeRole, StylePatch,
};
use poodle_specs::{InlineTypographyMode, PillAppearance, PillFont, PillSize, PillSpec, PillTone};

use crate::color::{hex_color, mix_srgb, solid_tone_surface, with_alpha, TRANSPARENT};
use crate::context::RenderContext;
use crate::presentation::rem_to_px;

/// Per-size metrics in rem: `(min_w, min_h, pad_x, pad_y, font)`.
#[expect(
    clippy::approx_constant,
    reason = "0.7071 is a design-token font metric, not an approximation of FRAC_1_SQRT_2"
)]
fn pill_metrics(size: PillSize, typography: InlineTypographyMode) -> (f32, f32, f32, f32, f32) {
    match (typography, size) {
        (InlineTypographyMode::Inherit, PillSize::Xs) => (2.4444, 1.5556, 0.7778, 0.1111, 0.5786),
        (InlineTypographyMode::Inherit, PillSize::Sm) => (2.8571, 1.6, 0.8, 0.2, 0.6429),
        (InlineTypographyMode::Inherit, PillSize::Md) => (3.2727, 1.8182, 0.9091, 0.2727, 0.7071),
        (InlineTypographyMode::Inherit, PillSize::Lg) => (3.5833, 1.8333, 1.0, 0.3333, 0.7714),
        (InlineTypographyMode::Inherit, PillSize::Xl) => (3.9231, 1.8462, 1.1538, 0.3846, 0.8357),
        (InlineTypographyMode::Default, PillSize::Xs) => (2.125, 0.875, 0.4375, 0.0625, 0.5625),
        (InlineTypographyMode::Default, PillSize::Sm) => (2.5, 1.0, 0.5, 0.125, 0.625),
        (InlineTypographyMode::Default, PillSize::Md) => (2.875, 1.25, 0.625, 0.1875, 0.6875),
        (InlineTypographyMode::Default, PillSize::Lg) => (3.25, 1.375, 0.75, 0.25, 0.75),
        (InlineTypographyMode::Default, PillSize::Xl) => (3.625, 1.5, 0.9375, 0.3125, 0.8125),
    }
}

fn pill_colors(spec: &PillSpec, ctx: &RenderContext<'_>) -> (ColorValue, ColorValue, ColorValue) {
    let surface_bg = ctx.theme().resolve_color("color.background.surface");
    let text_primary = ctx.theme().resolve_color("color.text.primary");
    let text_secondary = ctx.theme().resolve_color("color.text.secondary");
    let border_subtle = ctx.theme().resolve_color("color.border.subtle");
    let accent_base = ctx.theme().resolve_color("color.accent.base");
    let tone_color = ctx.theme().resolve_color(spec.tone_color_token());
    let custom_accent = spec.accent_color.as_deref().and_then(hex_color);

    // Muted: an outline in the tone with secondary text and no fill, whatever
    // the appearance (contract §8 Muted).
    if spec.is_muted {
        let tone_base = custom_accent.unwrap_or(tone_color);
        return (
            TRANSPARENT,
            mix_srgb(tone_base, border_subtle, 0.38),
            text_secondary,
        );
    }

    if spec.is_solid_appearance() {
        let tone_base = custom_accent.unwrap_or(tone_color);
        let is_neutral = spec.tone == PillTone::Neutral && custom_accent.is_none();
        let tone_mix = if custom_accent.is_some() { 0.24 } else { 0.34 };
        let surface = solid_tone_surface(ctx, tone_base, is_neutral, tone_mix);
        return (surface.background, surface.border, surface.foreground);
    }

    if let Some(accent) = custom_accent {
        let slate_08 = ColorValue(148.0 / 255.0, 163.0 / 255.0, 184.0 / 255.0, 0.08);
        let slate_12 = ColorValue(148.0 / 255.0, 163.0 / 255.0, 184.0 / 255.0, 0.12);
        let mut fill = mix_srgb(accent, slate_08, 0.16);
        if spec.appearance == PillAppearance::Subtle {
            fill = with_alpha(fill, fill.3 * 0.5);
        }
        return (fill, mix_srgb(accent, slate_12, 0.30), text_primary);
    }

    let fill = match spec.appearance {
        PillAppearance::Badge => match spec.tone {
            PillTone::Neutral => mix_srgb(surface_bg, text_primary, 0.96),
            _ => with_alpha(accent_base, accent_base.3 * 0.18),
        },
        _ => match spec.tone {
            PillTone::Success | PillTone::Danger | PillTone::Info | PillTone::Warning => {
                mix_srgb(tone_color, surface_bg, 0.14)
            }
            PillTone::Neutral => with_alpha(surface_bg, surface_bg.3 * 0.9),
        },
    };
    let fill = if spec.appearance == PillAppearance::Subtle {
        with_alpha(fill, fill.3 * 0.5)
    } else {
        fill
    };

    let border = match spec.appearance {
        PillAppearance::Badge => ColorValue(0.0, 0.0, 0.0, 0.0),
        _ => match spec.tone {
            PillTone::Success | PillTone::Danger | PillTone::Info | PillTone::Warning => {
                // The old GPUI tier used `border_subtle.blend(tone.opacity(0.38))`.
                // GPUI's blend mixes RGB but deliberately preserves the base alpha;
                // `border-subtle` is translucent in dark themes.
                with_alpha(mix_srgb(tone_color, border_subtle, 0.38), border_subtle.3)
            }
            PillTone::Neutral => with_alpha(border_subtle, border_subtle.3 * 0.82),
        },
    };

    let text = match spec.appearance {
        PillAppearance::Badge => match spec.tone {
            PillTone::Neutral => text_secondary,
            _ => text_primary,
        },
        _ => ctx.theme().resolve_color(spec.text_color_token()),
    };

    (fill, border, text)
}

pub fn pill(spec: &PillSpec, ctx: &RenderContext<'_>) -> Node {
    pill_with_remove(spec, ctx, None)
}

pub fn pill_with_remove(
    spec: &PillSpec,
    ctx: &RenderContext<'_>,
    on_remove: Option<Arc<dyn Fn() + Send + Sync>>,
) -> Node {
    assert!(
        !spec.is_dismissible,
        "dismissible Pill rendering requires a stable instance id; use pill_with_handlers"
    );
    pill_inner(spec, ctx, on_remove, None, None)
}

/// Render a Pill with its optional removable and dismissible actions.
///
/// `instance_id` is the caller's stable element id or key. GPUI derives the
/// dismiss button's runtime identity from this value so the focus handle is
/// unique per Pill and survives host rebuilds.
pub fn pill_with_handlers(
    spec: &PillSpec,
    ctx: &RenderContext<'_>,
    on_remove: Option<Arc<dyn Fn() + Send + Sync>>,
    on_dismiss: Option<Arc<dyn Fn() + Send + Sync>>,
    instance_id: &str,
) -> Node {
    pill_inner(spec, ctx, on_remove, on_dismiss, Some(instance_id))
}

fn pill_inner(
    spec: &PillSpec,
    ctx: &RenderContext<'_>,
    on_remove: Option<Arc<dyn Fn() + Send + Sync>>,
    on_dismiss: Option<Arc<dyn Fn() + Send + Sync>>,
    instance_id: Option<&str>,
) -> Node {
    let (min_w, min_h, pad_x, pad_y, font_size) = pill_metrics(
        ctx.resolve_size(spec.size.map(Into::into), spec.size_role)
            .into(),
        spec.typography,
    );
    let (fill, border, text_color) = pill_colors(spec, ctx);

    let label = if spec.appearance == PillAppearance::Badge {
        spec.label.to_uppercase()
    } else {
        spec.label.clone()
    };
    let weight = if spec.appearance == PillAppearance::Badge {
        700
    } else {
        600
    };
    let radius = ctx.theme().resolve_radius("radius.pill");

    let mut el = Node::text(label);
    if let Some(instance_id) = instance_id {
        el.runtime_id = Some(format!("pill:{instance_id}"));
    }
    {
        let s = &mut el.style;
        s.min_width = Some(rem_to_px(min_w));
        s.min_height = Some(rem_to_px(min_h));
        s.descriptor.background = Some(fill);
        s.descriptor.text_color = Some(text_color);
        s.text_size = Some(rem_to_px(font_size));
        s.text_weight = Some(weight);
        s.descriptor.corner_radii.top_left = radius;
        s.descriptor.corner_radii.top_right = radius;
        s.descriptor.corner_radii.bottom_right = radius;
        s.descriptor.corner_radii.bottom_left = radius;
        s.descriptor.border.width = 1.0;
        s.descriptor.border.color = border;
        let pad = &mut s.descriptor.layout.spacing.padding;
        pad.left = rem_to_px(pad_x);
        pad.right = rem_to_px(pad_x);
        pad.top = rem_to_px(pad_y);
        pad.bottom = rem_to_px(pad_y);

        // Mono tracking is the most specific rule; badge carries 0.04em.
        if spec.font == PillFont::Mono {
            s.font_family = Some(FontFamily::Mono);
            s.letter_spacing_em = Some(0.02);
        } else if spec.appearance == PillAppearance::Badge {
            s.letter_spacing_em = Some(0.04);
        }

        if spec.is_disabled {
            s.descriptor.opacity = ctx.theme().resolve_opacity("state.opacity.disabled");
            s.descriptor.cursor = CursorHint::NotAllowed;
        }

        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
        s.descriptor.layout.spacing.gap = ctx.theme().resolve_space("space.inline.sm");
    }
    if spec.has_dot {
        let dot_color = if spec.is_solid_appearance() {
            text_color
        } else {
            spec.accent_color
                .as_deref()
                .and_then(hex_color)
                .unwrap_or_else(|| ctx.theme().resolve_color(spec.tone_color_token()))
        };
        let dot_size = rem_to_px(font_size * 0.5);
        let mut dot = Node::container();
        dot.style.descriptor.layout.width = LayoutSizing::Fixed(dot_size);
        dot.style.descriptor.layout.height = LayoutSizing::Fixed(dot_size);
        dot.style.descriptor.corner_radii.top_left = 999.0;
        dot.style.descriptor.corner_radii.top_right = 999.0;
        dot.style.descriptor.corner_radii.bottom_right = 999.0;
        dot.style.descriptor.corner_radii.bottom_left = 999.0;
        dot.style.descriptor.background = Some(dot_color);
        dot.style.flex_shrink_zero = true;
        el = el.child(dot);
    }

    if spec.is_removable {
        let mut remove = Node::container();
        remove.id = Some(match instance_id {
            Some(instance_id) => format!("pill:{instance_id}:remove"),
            None => "poodle-pill-remove".to_string(),
        });
        remove.a11y.role = Some(NodeRole::Button);
        remove.a11y.label = Some(format!("Remove {}", spec.label));
        remove.style.descriptor.layout.direction = LayoutDirection::Row;
        remove.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        remove.style.descriptor.cursor = CursorHint::Pointer;

        let mut icon = Node::icon("x", ctx.theme().resolve_space("size.icon.sm"));
        icon.style.descriptor.text_color = Some(if spec.is_solid_appearance() {
            text_color
        } else {
            ctx.theme().resolve_color("color.icon.muted")
        });
        let mut remove = remove.child(icon);
        if let Some(handler) = on_remove {
            remove.interaction.on_activate = Some(handler);
            // A scoped removable affordance (TokenInput's token remove) is a
            // real keyboard target: the token contract keeps remove reachable
            // by keyboard while the field is editable.
            if instance_id.is_some() && !spec.is_disabled {
                remove.interaction.focusable = true;
                remove.a11y.tab_index = Some(0);
                remove.style.focus_ring = Some(FocusRing {
                    color: ctx.theme().resolve_color("color.accent.focusRing"),
                    width: ctx.theme().resolve_border_width("border.width.focus"),
                    offset: rem_to_px(0.125),
                });
            }
        }
        el = el.child(remove);
    }

    if spec.is_dismissible {
        let mut dismiss = Node::button("");
        if let Some(instance_id) = instance_id {
            dismiss.runtime_id = Some(format!("pill:{instance_id}:dismiss"));
        }
        dismiss.a11y.role = Some(NodeRole::Button);
        dismiss.a11y.label = Some(spec.dismiss_label.clone());
        dismiss.a11y.tab_index = Some(0);
        dismiss.interaction.focusable = true;
        dismiss.style.focus_ring = Some(FocusRing {
            color: ctx.theme().resolve_color("color.accent.focusRing"),
            width: ctx.theme().resolve_border_width("border.width.focus"),
            offset: rem_to_px(0.0625),
        });
        let dismiss_size = rem_to_px(font_size);
        dismiss.style.descriptor.layout.width = LayoutSizing::Fixed(dismiss_size);
        dismiss.style.descriptor.layout.height = LayoutSizing::Fixed(dismiss_size);
        dismiss.style.descriptor.layout.direction = LayoutDirection::Row;
        dismiss.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        dismiss.style.descriptor.layout.alignment.main = MainAxisAlignment::Center;
        dismiss.style.descriptor.background = Some(ColorValue(0.0, 0.0, 0.0, 0.0));
        dismiss.style.descriptor.border.width = 0.0;
        dismiss.style.descriptor.cursor = CursorHint::Pointer;
        dismiss.style.hover = Some(StylePatch {
            background: None,
            border_color: None,
            text_color: Some(ctx.theme().resolve_color("color.text.primary")),
            opacity: None,
        });

        let mut icon = Node::icon("x", rem_to_px(font_size * 0.75));
        icon.style.descriptor.text_color = Some(text_color);
        if let Some(instance_id) = instance_id {
            icon.runtime_id = Some(format!("pill:{instance_id}:dismiss-icon"));
        }
        dismiss = dismiss.child(icon);
        if let Some(handler) = on_dismiss {
            dismiss.interaction.on_activate = Some(handler);
        }
        el = el.child(dismiss);
    }

    if let Some(aria) = spec.aria_label.as_deref() {
        el.a11y.label = Some(aria.to_string());
    }
    el
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;
    use poodle_node::NodeKind;

    use crate::color::{composite_over, contrast_ratio};
    use crate::test_support::test_theme as theme;
    use crate::test_support::TestThemeProvider;

    #[test]
    fn omitted_size_follows_chrome_and_explicit_size_bypasses_the_role() {
        use poodle_specs::{ControlDensity, ControlSize, SemanticControlSizeRole};

        let theme = theme();
        let root = RenderContext::new(&theme);
        let scope = root.scoped(ControlSize::Xl, ControlDensity::Default);
        let spec = PillSpec::new().with_label("Updates");
        let inherited = pill(&spec, &scope);
        let large = pill(&spec.clone().with_size(PillSize::Lg), &root);
        assert_eq!(inherited.style.min_height, large.style.min_height);

        let explicit = spec.clone().with_size(PillSize::Sm);
        let baseline = pill(&explicit, &root);
        let prominent = pill(
            &explicit.with_size_role(SemanticControlSizeRole::Prominent),
            &scope,
        );
        assert_eq!(prominent.style.min_height, baseline.style.min_height);
        assert_ne!(prominent.style.min_height, inherited.style.min_height);
    }

    #[test]
    fn removable_pill_exposes_and_runs_its_remove_action() {
        let removes = Arc::new(Mutex::new(0));
        let sink = Arc::clone(&removes);
        let spec = PillSpec::new().with_label("Filter").with_removable(true);
        let theme = theme();
        let ctx = RenderContext::new(&theme);

        let node = pill_with_remove(
            &spec,
            &ctx,
            Some(Arc::new(move || *sink.lock().unwrap() += 1)),
        );
        let remove = node
            .find(&|child| child.id.as_deref() == Some("poodle-pill-remove"))
            .expect("remove action");

        assert_eq!(remove.a11y.role, Some(NodeRole::Button));
        assert_eq!(remove.a11y.label.as_deref(), Some("Remove Filter"));
        (remove
            .interaction
            .on_activate
            .as_ref()
            .expect("activatable"))();
        assert_eq!(*removes.lock().unwrap(), 1);
    }

    #[test]
    fn dismissible_pill_uses_its_stable_instance_identity_and_label() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = PillSpec::new()
            .with_label("Videos")
            .with_dismissible(true)
            .with_dismiss_label("Remove filter: Videos");

        let first = pill_with_handlers(&spec, &ctx, None, None, "filters:videos");
        let second = pill_with_handlers(&spec, &ctx, None, None, "filters:audio");
        let rebuilt = pill_with_handlers(&spec, &ctx, None, None, "filters:videos");
        let dismiss_id = "pill:filters:videos:dismiss";
        let dismiss = first
            .find(&|node| node.runtime_id.as_deref() == Some(dismiss_id))
            .expect("dismiss button");
        let other_dismiss = second
            .find(&|node| node.runtime_id.as_deref() == Some("pill:filters:audio:dismiss"))
            .expect("second dismiss button");
        let rebuilt_dismiss = rebuilt
            .find(&|node| node.runtime_id.as_deref() == Some(dismiss_id))
            .expect("rebuilt dismiss button");

        assert!(matches!(dismiss.kind, NodeKind::Button { .. }));
        assert_eq!(dismiss.a11y.role, Some(NodeRole::Button));
        assert_eq!(dismiss.a11y.label.as_deref(), Some("Remove filter: Videos"));
        assert_eq!(dismiss.a11y.tab_index, Some(0));
        assert!(dismiss.interaction.focusable);
        assert!(dismiss.style.focus_ring.is_some());
        assert_eq!(
            other_dismiss.runtime_id.as_deref(),
            Some("pill:filters:audio:dismiss")
        );
        assert_eq!(rebuilt_dismiss.runtime_id.as_deref(), Some(dismiss_id));
    }

    #[test]
    fn default_appearance_is_tint_and_matches_explicit_tint() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let default_spec = PillSpec::new().with_label("Neutral");
        assert_eq!(default_spec.appearance, PillAppearance::Tint);
        let explicit_tint = PillSpec::new()
            .with_label("Neutral")
            .with_appearance(PillAppearance::Tint);
        assert_eq!(
            pill_colors(&default_spec, &ctx),
            pill_colors(&explicit_tint, &ctx)
        );

        // Solid has its own exact recipe coverage below. Do not require every
        // resolved channel to differ: a theme may legitimately make one tint
        // channel meet the solid midpoint.
    }

    #[test]
    fn subtle_appearance_halves_the_tint_fill_opacity() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let tint = PillSpec::new()
            .with_tone(PillTone::Success)
            .with_appearance(PillAppearance::Tint);
        let subtle = PillSpec::new()
            .with_tone(PillTone::Success)
            .with_appearance(PillAppearance::Subtle);
        let (tint_fill, tint_border, tint_text) = pill_colors(&tint, &ctx);
        let (subtle_fill, subtle_border, subtle_text) = pill_colors(&subtle, &ctx);
        assert_eq!(
            subtle_fill,
            with_alpha(tint_fill, tint_fill.3 * 0.5),
            "subtle halves the tint fill alpha"
        );
        assert_eq!(subtle_border, tint_border);
        assert_eq!(subtle_text, tint_text);
    }

    #[test]
    fn solid_appearance_uses_shared_opaque_recipe_and_custom_accent_base() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let success = PillSpec::new()
            .with_tone(PillTone::Success)
            .with_appearance(PillAppearance::Solid);
        let expected = solid_tone_surface(
            &ctx,
            ctx.theme().resolve_color(success.tone_color_token()),
            false,
            0.34,
        );
        assert_eq!(
            pill_colors(&success, &ctx),
            (expected.background, expected.border, expected.foreground)
        );

        let custom = PillSpec::new()
            .with_appearance(PillAppearance::Solid)
            .with_accent_color("#ff9900");
        let custom_base = hex_color("#ff9900").expect("custom accent");
        let custom_expected = solid_tone_surface(&ctx, custom_base, false, 0.24);
        assert_eq!(
            pill_colors(&custom, &ctx),
            (
                custom_expected.background,
                custom_expected.border,
                custom_expected.foreground
            )
        );

        let neutral = PillSpec::new().with_appearance(PillAppearance::Solid);
        let neutral_expected = solid_tone_surface(
            &ctx,
            ctx.theme().resolve_color(neutral.tone_color_token()),
            true,
            0.34,
        );
        assert_eq!(
            pill_colors(&neutral, &ctx),
            (
                neutral_expected.background,
                neutral_expected.border,
                neutral_expected.foreground
            )
        );
    }

    #[test]
    fn custom_accent_text_and_dismiss_clear_aa_on_every_theme_layer() {
        use poodle_tokens::themes::*;
        let themes = [
            CLAY,
            COBALT,
            ECLIPSE,
            FOREST,
            GRAPHITE,
            HORNET,
            ICEBERG,
            MEADOW,
            MIDNIGHT,
            NORD,
            ROSE,
            SOLARIZED,
            SOLARIZED_LIGHT,
        ];
        for definition in themes {
            let theme = TestThemeProvider::from_theme(&definition);
            let ctx = RenderContext::new(&theme);
            let primary = ctx.theme().resolve_color("color.text.primary");
            for accent in ["#ffffff", "#6184a8", "#000000"] {
                for appearance in [
                    PillAppearance::Tint,
                    PillAppearance::Subtle,
                    PillAppearance::Solid,
                    PillAppearance::Badge,
                ] {
                    let spec = PillSpec::new()
                        .with_accent_color(accent)
                        .with_appearance(appearance)
                        .with_dismissible(true);
                    let node = pill_with_handlers(&spec, &ctx, None, None, "contrast");
                    let fill = node.style.descriptor.background.expect("pill fill");
                    let text = node.style.descriptor.text_color.expect("pill text");
                    let icon = node
                        .find(&|node| {
                            node.runtime_id.as_deref() == Some("pill:contrast:dismiss-icon")
                        })
                        .and_then(|node| node.style.descriptor.text_color)
                        .expect("dismiss icon color");
                    assert_eq!(text, primary);
                    assert_eq!(icon, text);
                    for layer in ["canvas", "surface", "panel", "elevated"] {
                        let under = ctx
                            .theme()
                            .resolve_color(&format!("color.background.{layer}"));
                        let background = composite_over(fill, under);
                        let ratio = contrast_ratio(composite_over(text, background), background);
                        assert!(
                            ratio >= 4.5,
                            "{} {appearance:?} {accent} on {layer}: {ratio:.2}:1",
                            definition.name
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn solid_dot_and_remove_affordance_use_primary_foreground() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let mut spec = PillSpec::new()
            .with_label("Filter")
            .with_appearance(PillAppearance::Solid)
            .with_removable(true);
        spec.has_dot = true;
        let expected = solid_tone_surface(
            &ctx,
            ctx.theme().resolve_color(spec.tone_color_token()),
            true,
            0.34,
        );
        let node = pill_with_remove(&spec, &ctx, None);

        let dot = node.children.first().expect("solid dot");
        assert_eq!(dot.style.descriptor.background, Some(expected.foreground));
        let remove = node
            .find(&|n| n.id.as_deref() == Some("poodle-pill-remove"))
            .expect("remove affordance");
        let icon = remove
            .find(&|n| matches!(&n.kind, NodeKind::Icon { name, .. } if name == "x"))
            .expect("remove icon");
        assert_eq!(icon.style.descriptor.text_color, Some(expected.foreground));
    }
}
