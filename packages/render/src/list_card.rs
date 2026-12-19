//! ListCard — one row-card in a list.
//!
//! Contract: `docs/contracts/components/list-card.md`
//!
//! Anatomy (contract §2):
//!
//! ```text
//! [sash?] [selection?] [leading?] [body(header(title + accessories/badges) /
//! subtitle / footer?)] [meta?] [actions?] [trailing?] [handle?]
//! ```
//!
//! Host-snippet slots arrive through
//! [`ListCardSlots`]; `trailing` is exclusive and replaces meta + actions.

use std::sync::Arc;

use poodle_node::{
    CrossAxisAlignment, CursorHint, FocusRing, LayoutDirection, LayoutOverflow, LayoutSizing, Node,
    NodePosition, NodeRole, NodeToggled, ShadowLayer, StylePatch,
};
use poodle_specs::{
    EyebrowSpec, LeadingFill, LeadingShape, ListCardLayout, ListCardSpec, SelectionIndicator,
};

use crate::color::{edge_hairline, hex_color, mix_srgb, with_alpha, WHITE};
use crate::context::RenderContext;
use crate::presentation::rem_to_px;

/// Host-composed slots (contract §2 / §3).
#[derive(Default)]
pub struct ListCardSlots {
    /// Avatar/icon/thumbnail content; overrides the derived first-letter glyph.
    pub leading: Option<Node>,
    /// Custom rich eyebrow content; wins over `ListCardSpec::eyebrow`.
    pub eyebrow: Option<Node>,
    /// Pills/badges in the header-accessories cluster beside the title.
    pub badges: Vec<Node>,
    /// Counter row below the subtitle.
    pub footer: Option<Node>,
    /// Explicit action triggers in the right-edge lane after meta.
    pub actions: Option<Node>,
    /// Exclusive right-edge lane; replaces meta and actions when present.
    pub trailing: Option<Node>,
    /// Supplementary header-corner content, tertiary-coloured.
    pub corner: Option<Node>,
}

fn all_corners(node: &mut Node, r: f32) {
    let c = &mut node.style.descriptor.corner_radii;
    c.top_left = r;
    c.top_right = r;
    c.bottom_right = r;
    c.bottom_left = r;
}

fn square(size: f32) -> Node {
    let mut n = Node::container();
    let s = &mut n.style;
    // Explicit Row (see switch.rs).
    s.descriptor.layout.direction = LayoutDirection::Row;
    s.descriptor.layout.width = LayoutSizing::Fixed(size);
    s.descriptor.layout.height = LayoutSizing::Fixed(size);
    s.flex_none = true;
    n
}

/// Eyebrow lane: Eyebrow primitive values plus title truncation (contract §8).
fn list_card_eyebrow_lane(mut node: Node) -> Node {
    {
        let s = &mut node.style;
        s.no_wrap = true;
        s.text_ellipsis = true;
        s.descriptor.layout.overflow_x = LayoutOverflow::Hidden;
    }
    node
}

/// The whole card is the hit target; only an interactive card fires
/// (`is_interactive` or an `href`, and not disabled).
pub fn list_card(
    spec: &ListCardSpec,
    ctx: &RenderContext<'_>,
    slots: ListCardSlots,
    on_click: Option<Arc<dyn Fn() + Send + Sync>>,
) -> Node {
    let surface = ctx.theme().resolve_color(spec.fill_token());
    let text_primary = ctx.theme().resolve_color(spec.title_color_token());
    let border_subtle = ctx.theme().resolve_color(spec.border_token());
    let border_default = ctx.theme().resolve_color(spec.hover_border_token());
    let radius = ctx.theme().resolve_radius(spec.radius_token());
    let text_secondary = ctx.theme().resolve_color(spec.subtitle_color_token());
    let meta_color = ctx.theme().resolve_color(spec.meta_color_token());
    let theme_accent = ctx.theme().resolve_color(spec.accent_base_token());
    let custom_accent = spec.accent_color.as_deref().and_then(hex_color);
    let accent = custom_accent.unwrap_or(theme_accent);
    let accent_text =
        custom_accent.unwrap_or_else(|| ctx.theme().resolve_color("color.accent.text"));
    let accent_line =
        custom_accent.unwrap_or_else(|| ctx.theme().resolve_color("color.accent.line"));
    let on_accent = ctx.theme().resolve_color(spec.on_accent_color_token());

    // fill = color-mix(surface 88%, text-primary); hover = 82%.
    let fill = mix_srgb(surface, text_primary, 0.88);
    let hover_fill = mix_srgb(surface, text_primary, 0.82);
    // border = border-subtle@18%; hover = default@52%.
    let border = with_alpha(border_subtle, border_subtle.3 * 0.18);
    let hover_border = with_alpha(border_default, border_default.3 * 0.52);

    // Spacing — contract §8 Root.
    let pad_x = ctx.theme().resolve_space("space.inline.md"); // 0.75rem
    let pad_y = rem_to_px(0.625);
    let gap = ctx.theme().resolve_space("space.inline.md"); // 0.75rem

    // Typography — title from label-size token; subtitle/meta small.
    let title_font = ctx.theme().resolve_space("typography.label.size");
    let small_font = rem_to_px(spec.small_font_size_rem());

    let is_compact = spec.layout == ListCardLayout::Compact;
    let is_stacked = spec.layout == ListCardLayout::Stacked;

    // The leading ladder sits on the semantic control size: omission resolved
    // from the context, then the card's size role (the spec helpers shift that
    // resolved stop by `leading_size_offset`, never the role a second time).
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);

    // ── Leading: shape-sized square, tint/solid fill (contract §7/§8) ───
    let leading_size = rem_to_px(spec.leading_size_rem(effective_size));
    let leading_font = rem_to_px(spec.leading_font_size_rem(effective_size));
    let leading_radius = match spec.leading_shape {
        LeadingShape::Circle => leading_size / 2.0,
        LeadingShape::RoundedSquare => ctx.theme().resolve_radius(spec.leading_radius_token()),
    };
    let leading_bg = match spec.leading_fill {
        LeadingFill::Tint => with_alpha(accent, accent.3 * spec.leading_tint_ratio()),
        LeadingFill::Solid => accent,
    };
    let leading_icon_color = match spec.leading_fill {
        LeadingFill::Tint => accent_text,
        LeadingFill::Solid => on_accent,
    };

    // The styled leading box always paints the shape/tint/solid fill; the
    // host slot overrides the derived first-letter glyph.
    let leading_inner = slots.leading.unwrap_or_else(|| {
        let mut glyph = Node::text(
            spec.title
                .chars()
                .next()
                .map_or(String::new(), |c| c.to_uppercase().to_string()),
        );
        glyph.style.descriptor.text_color = Some(leading_icon_color);
        glyph.style.text_size = Some(leading_font);
        glyph.style.text_weight = Some(600);
        glyph
    });

    let mut leading_el = square(leading_size);
    {
        let s = &mut leading_el.style;
        s.descriptor.background = Some(leading_bg);
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.alignment.main = poodle_node::MainAxisAlignment::Center;
        s.descriptor.layout.overflow_x = poodle_node::LayoutOverflow::Hidden;
        s.descriptor.layout.overflow_y = poodle_node::LayoutOverflow::Hidden;
        s.descriptor.text_color = Some(leading_icon_color);
    }
    all_corners(&mut leading_el, leading_radius);
    let leading_el = leading_el.child(leading_inner);

    let eyebrow_el = slots.eyebrow.map(list_card_eyebrow_lane).or_else(|| {
        spec.eyebrow.as_deref().map(|label| {
            list_card_eyebrow_lane(crate::eyebrow::eyebrow(
                &EyebrowSpec::new().with_content(label),
                ctx,
            ))
        })
    });

    // ── Body: eyebrow + header (title + accessories) + subtitle + footer ──
    let mut body = Node::container();
    {
        let s = &mut body.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.descriptor.layout.spacing.gap = rem_to_px(spec.body_gap_rem());
        s.flex_fill = true;
        s.min_width = Some(0.0);
    }

    // Title truncates (flex 1, min-width 0); accessories are shrink-proof.
    let mut title_el = Node::text(&spec.title);
    {
        let s = &mut title_el.style;
        s.descriptor.text_color = Some(text_primary);
        s.text_size = Some(title_font);
        s.text_weight = Some(500);
        s.descriptor.layout.overflow_x = poodle_node::LayoutOverflow::Hidden;
        s.text_ellipsis = true;
        s.no_wrap = true;
        s.flex_fill = true;
        s.min_width = Some(0.0);
    }

    if let Some(eyebrow) = eyebrow_el {
        body = body.child(eyebrow);
    }

    let mut body = if slots.badges.is_empty() && slots.corner.is_none() {
        body.child(title_el)
    } else {
        // Header-accessories cluster (contract §8): shrink-proof, wraps,
        // gap space.inline.sm; badges/corner groups use space.inline.xs.
        let mut accessories = Node::container();
        {
            let s = &mut accessories.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.flex_none = true;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.flex_wrap = true;
            s.descriptor.layout.spacing.gap = ctx.theme().resolve_space("space.inline.sm");
        }

        if !slots.badges.is_empty() {
            let mut group = Node::container();
            {
                let s = &mut group.style;
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
                s.descriptor.layout.spacing.gap = ctx.theme().resolve_space("space.inline.xs");
            }
            let mut group = group;
            for badge in slots.badges {
                group = group.child(badge);
            }
            accessories = accessories.child(group);
        }

        if let Some(corner) = slots.corner {
            // Corner group — tertiary text color (contract §8).
            let text_tertiary = ctx.theme().resolve_color("color.text.tertiary");
            let mut group = Node::container();
            {
                let s = &mut group.style;
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
                s.descriptor.layout.spacing.gap = ctx.theme().resolve_space("space.inline.xs");
                s.descriptor.text_color = Some(text_tertiary);
            }
            accessories = accessories.child(group.child(corner));
        }

        let mut header = Node::container();
        {
            let s = &mut header.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.spacing.gap = rem_to_px(spec.header_gap_rem());
        }
        body.child(header.child(title_el).child(accessories))
    };

    if let Some(ref subtitle) = spec.subtitle {
        let mut sub = Node::text(subtitle);
        sub.style.descriptor.text_color = Some(text_secondary);
        sub.style.text_size = Some(small_font);
        sub.style.text_ellipsis = true;
        body = body.child(sub);
    }

    // Footer — gap 0.5rem, margin-top 0.125rem (contract §8 Footer).
    if let Some(footer) = slots.footer {
        let mut row = Node::container();
        {
            let s = &mut row.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.spacing.gap = rem_to_px(spec.footer_gap_rem());
            s.descriptor.layout.spacing.margin.top = rem_to_px(0.125);
        }
        body = body.child(row.child(footer));
    }

    // ── Right-edge lanes (contract §7): trailing is exclusive ───────────
    let has_trailing = slots.trailing.is_some();

    let meta_el = (!has_trailing)
        .then_some(spec.meta.as_ref())
        .flatten()
        .map(|m| {
            let mut meta = Node::text(m);
            meta.style.descriptor.text_color = Some(meta_color);
            meta.style.text_size = Some(small_font);
            meta.style.flex_none = true;
            meta
        });

    let lane = |gap: Option<f32>, child: Node, ctx: &RenderContext<'_>| -> Node {
        let mut l = Node::container();
        {
            let s = &mut l.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.flex_none = true;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            if let Some(g) = gap {
                s.descriptor.layout.spacing.gap = g;
            }
        }
        let _ = ctx;
        l.child(child)
    };
    let actions_el = slots
        .actions
        .filter(|_| !has_trailing)
        .map(|a| lane(Some(ctx.theme().resolve_space("space.inline.xs")), a, ctx));
    let trailing_el = slots.trailing.map(|t| lane(None, t, ctx));

    // ── Selection indicator (checkbox box) — contract §3/§8 ─────────────
    let selection_el = (spec.is_selectable
        && spec.selection_indicator == SelectionIndicator::Checkbox)
        .then(|| {
            let box_size = ctx
                .theme()
                .resolve_space(spec.selection_indicator_size_token());
            let pill = ctx.theme().resolve_radius(spec.leading_radius_token());
            let (box_bg, box_border) = if spec.is_selected {
                (accent, accent)
            } else {
                (surface, border_subtle)
            };
            let mut b = square(box_size);
            {
                let s = &mut b.style;
                s.descriptor.border.width = 1.0;
                s.descriptor.border.color = box_border;
                s.descriptor.background = Some(box_bg);
                if spec.is_selected {
                    s.shadow_layers
                        .extend(edge_hairline(ctx, "color.accent.edge"));
                }
            }
            all_corners(&mut b, pill);
            b
        });

    // ── Reorder handle (two columns of dots) — contract §2 Handle ───────
    let handle_el = spec.show_reorder_handle.then(|| {
        let dot = rem_to_px(0.1875);
        let dot_gap = rem_to_px(0.125);
        let handle_color = text_secondary;
        let dot_el = || {
            let mut d = square(dot);
            d.style.descriptor.background = Some(handle_color);
            all_corners(&mut d, dot);
            d
        };
        let col = || {
            let mut c = Node::container();
            {
                let s = &mut c.style;
                s.descriptor.layout.direction = LayoutDirection::Column;
                s.descriptor.layout.spacing.gap = dot_gap;
            }
            c.child(dot_el()).child(dot_el()).child(dot_el())
        };
        let mut h = Node::container();
        {
            let s = &mut h.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.flex_none = true;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.spacing.gap = dot_gap;
            s.descriptor.opacity = 0.6;
        }
        h.child(col()).child(col())
    });

    // ── Sash ribbon (top-left block approximation of the diagonal) ──────
    // A hex sash colour lands in sRGB and linearises at the adapter edge
    // (the established custom-hex fix over the old raw-bytes path).
    let sash_el = spec.sash.as_ref().map(|sash_text| {
        let sash_bg = spec
            .sash_color
            .as_ref()
            .and_then(|c| hex_color(c))
            .unwrap_or_else(|| ctx.theme().resolve_color(spec.sash_bg_token()));
        // A caller's own sash colour keeps white text; the default status
        // ribbon takes the canvas ink.
        let sash_ink = if spec.sash_color.as_deref().and_then(hex_color).is_some() {
            WHITE
        } else {
            ctx.theme().resolve_color(spec.sash_text_token())
        };
        let mut sash = Node::text(sash_text.to_uppercase());
        sash.position = NodePosition::Absolute {
            top: Some(rem_to_px(0.34375)),
            left: Some(0.0),
            right: None,
            bottom: None,
        };
        {
            let s = &mut sash.style;
            let pad = &mut s.descriptor.layout.spacing.padding;
            pad.left = rem_to_px(0.375);
            pad.right = rem_to_px(0.375);
            pad.top = rem_to_px(0.125);
            pad.bottom = rem_to_px(0.125);
            s.descriptor.background = Some(sash_bg);
            s.descriptor.text_color = Some(sash_ink);
            s.text_size = Some(rem_to_px(0.5625));
            s.text_weight = Some(700);
            s.line_height = Some(0.75 / 0.5625);
        }
        sash
    });

    // ── Root row (or column when stacked) ───────────────────────────────
    let mut el = Node::container();
    {
        let s = &mut el.style;
        s.fill_width = true;
        s.descriptor.background = Some(fill);
        s.descriptor.border.width = 1.0;
        s.descriptor.border.color = border;
        let pad = &mut s.descriptor.layout.spacing.padding;
        pad.left = pad_x;
        pad.right = pad_x;
        pad.top = pad_y;
        pad.bottom = pad_y;
        s.descriptor.layout.spacing.gap = if is_compact { gap / 2.0 } else { gap };
        if is_stacked {
            s.descriptor.layout.direction = LayoutDirection::Column;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Start;
        } else {
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        }
    }
    all_corners(&mut el, radius);

    // Highlighted: accent-tinted border + inset accent ring (contract §8),
    // accent composited at 10% over the base fill.
    if spec.is_highlighted {
        let s = &mut el.style;
        s.descriptor.border.color = with_alpha(accent_line, accent_line.3 * 0.34);
        s.descriptor.background = Some(mix_srgb(accent, fill, 0.10));
        s.shadow_layers = vec![ShadowLayer {
            offset_x: 0.0,
            offset_y: 0.0,
            blur: 0.0,
            spread: rem_to_px(0.0625),
            color: with_alpha(accent_line, accent_line.3 * 0.12),
            inset: true,
        }];
    }

    // Active — a bar down the leading edge as an inset shadow so the card's
    // radius clips it (a child rectangle juts out squarely). Composes with
    // whatever `highlighted` already layered.
    if spec.is_active {
        el.style.shadow_layers.push(ShadowLayer {
            offset_x: rem_to_px(spec.active_bar_width_rem()),
            offset_y: 0.0,
            blur: 0.0,
            spread: 0.0,
            color: accent_line,
            inset: true,
        });
    }

    let mut el = el;
    if let Some(sel) = selection_el {
        el = el.child(sel);
    }
    el = el.child(leading_el).child(body);

    // Right edge: meta + actions, OR the exclusive trailing lane.
    if let Some(m) = meta_el {
        el = el.child(m);
    }
    if let Some(a) = actions_el {
        el = el.child(a);
    }
    if let Some(t) = trailing_el {
        el = el.child(t);
    }
    if let Some(handle) = handle_el {
        el = el.child(handle);
    }

    if let Some(sash) = sash_el {
        el.position = NodePosition::Relative;
        el.style.descriptor.layout.overflow_x = poodle_node::LayoutOverflow::Hidden;
        el.style.descriptor.layout.overflow_y = poodle_node::LayoutOverflow::Hidden;
        el = el.child(sash);
    }

    // GPUI 0.2.2's old tier kept the one-pixel hairline for not-live cards;
    // the dash pattern carries the state without dimming the card text.
    if spec.is_not_live {
        el.style.border_dashed = true;
    }

    // Disabled: token opacity.
    if spec.is_disabled {
        el.style.descriptor.opacity = ctx.theme().resolve_opacity(spec.disabled_opacity_token());
        el.style.descriptor.cursor = CursorHint::NotAllowed;
    }

    // Interactive: hover background + border, pointer + focusable. A
    // selectable card is interactive even without `is_interactive` (the web
    // `isInteractive` is `href || interactive || selectable`), because
    // selection toggles through the root interaction contract.
    let interactive =
        (spec.is_interactive || spec.href.is_some() || spec.is_selectable) && !spec.is_disabled;
    if interactive {
        let s = &mut el.style;
        s.descriptor.cursor = CursorHint::Pointer;
        el.interaction.focusable = true;
        el.a11y.tab_index = Some(0);
        // Contract §6: `href` without `selectable` is a link; every other
        // interactive root is a button (Svelte's `<a>` / `role="button"`
        // split). The card stays reachable by keyboard either way.
        el.a11y.role = Some(if spec.href.is_some() && !spec.is_selectable {
            NodeRole::Link
        } else {
            NodeRole::Button
        });
        el.style.focus_ring = Some(FocusRing {
            color: ctx.theme().resolve_color("color.accent.focusRing"),
            width: ctx.theme().resolve_border_width("border.width.focus"),
            // Contract §8 root focus: outline-offset -0.0625rem.
            offset: -rem_to_px(0.0625),
        });
        el.style.hover = Some(StylePatch {
            background: Some(hover_fill),
            border_color: Some(hover_border),
            text_color: None,
            opacity: None,
        });
        if let Some(handler) = on_click {
            el.interaction.on_activate = Some(Arc::new(move || handler()));
        }
    }

    // Contract `dismissOnOutsideInteract` (default `true`): a *refusal* flag
    // for the card's context menu — the card root is the surface a host
    // hit-tests for outside clicks. The refusal rides the root's interaction
    // as an inert activation: a host implementing outside-dismissal must not
    // dismiss a card carrying this marker (see menu.rs for the full contract
    // note). An interactive card's click handler owns `on_activate`; the
    // marker yields to it — the host reads `context_menu_items` from the spec
    // either way.
    if !spec.dismiss_on_outside_interact && el.interaction.on_activate.is_none() {
        el.interaction.on_activate = Some(Arc::new(|| {}));
    }

    // Contract §6: a selectable card reflects its selection as aria-pressed.
    if spec.is_selectable {
        el.a11y.toggled = Some(if spec.is_selected {
            NodeToggled::True
        } else {
            NodeToggled::False
        });
    }

    // Contract §6: interactive and link roots carry `aria-label` from the
    // `ariaLabel` prop or the `title` alone.
    let accessible_name = spec
        .aria_label
        .as_deref()
        .filter(|label| !label.is_empty())
        .unwrap_or(spec.title.as_str());
    el.a11y.label = Some(accessible_name.to_string());
    el
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;
    use poodle_node::NodeKind;

    use crate::test_support::test_theme as theme;

    #[test]
    fn activation_only_reaches_available_interactive_cards() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let activations = Arc::new(Mutex::new(0));
        let sink = Arc::clone(&activations);
        let handler: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
            *sink.lock().unwrap() += 1;
        });

        let live = ListCardSpec {
            title: "Interactive".into(),
            is_interactive: true,
            ..Default::default()
        };
        let node = list_card(
            &live,
            &ctx,
            ListCardSlots::default(),
            Some(Arc::clone(&handler)),
        );
        (node.interaction.on_activate.as_ref().expect("activation"))();
        assert_eq!(*activations.lock().unwrap(), 1);

        let disabled = ListCardSpec {
            is_disabled: true,
            ..live
        };
        let node = list_card(&disabled, &ctx, ListCardSlots::default(), Some(handler));
        assert!(node.interaction.on_activate.is_none());
        assert_eq!(node.style.descriptor.cursor, CursorHint::NotAllowed);
    }

    #[test]
    fn outside_interact_refusal_marks_the_card_root() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        // Web default `true`: the card root carries no refusal marker.
        let node = list_card(
            &ListCardSpec::default(),
            &ctx,
            ListCardSlots::default(),
            None,
        );
        assert!(node.interaction.on_activate.is_none());

        // Refusal: the root — the surface a host hit-tests for the context
        // menu's outside clicks — carries the inert activation marker.
        let refusing = ListCardSpec {
            dismiss_on_outside_interact: false,
            ..ListCardSpec::default()
        };
        let node = list_card(&refusing, &ctx, ListCardSlots::default(), None);
        assert!(node.interaction.on_activate.is_some());

        // An interactive card's click handler owns the single `on_activate`
        // slot; the marker yields to it (documented in the renderer).
        let interactive_click = ListCardSpec {
            is_interactive: true,
            dismiss_on_outside_interact: false,
            ..ListCardSpec::default()
        };
        let clicks = Arc::new(Mutex::new(0));
        let sink = Arc::clone(&clicks);
        let handler: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
            *sink.lock().unwrap() += 1;
        });
        let node = list_card(
            &interactive_click,
            &ctx,
            ListCardSlots::default(),
            Some(handler),
        );
        (node
            .interaction
            .on_activate
            .as_ref()
            .expect("click handler owns the slot"))();
        assert_eq!(*clicks.lock().unwrap(), 1);
    }

    #[test]
    fn eyebrow_renders_above_the_title_and_is_absent_when_unset() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);

        let plain = list_card(
            &ListCardSpec::new().with_title("logo-primary.svg"),
            &ctx,
            ListCardSlots::default(),
            None,
        );
        let body = plain
            .find(&|n| {
                n.style.descriptor.layout.direction == LayoutDirection::Column
                    && n.children.iter().any(|child| {
                        matches!(&child.kind, NodeKind::Text { content } if content == "logo-primary.svg")
                    })
            })
            .expect("body");
        assert_eq!(
            body.children
                .iter()
                .filter_map(|child| match &child.kind {
                    NodeKind::Text { content } => Some(content.as_str()),
                    _ => None,
                })
                .collect::<Vec<_>>(),
            vec!["logo-primary.svg"]
        );

        let with_eyebrow = list_card(
            &ListCardSpec::new()
                .with_title("logo-primary.svg")
                .with_eyebrow("Brand kit"),
            &ctx,
            ListCardSlots::default(),
            None,
        );
        let body = with_eyebrow
            .find(&|n| {
                n.style.descriptor.layout.direction == LayoutDirection::Column
                    && n.children.iter().any(|child| {
                        matches!(&child.kind, NodeKind::Text { content } if content == "logo-primary.svg")
                    })
            })
            .expect("body");
        let texts: Vec<_> = body
            .children
            .iter()
            .filter_map(|child| match &child.kind {
                NodeKind::Text { content } => Some(content.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(texts, vec!["BRAND KIT", "logo-primary.svg"]);
        let eyebrow = body.children.first().expect("eyebrow is first");
        assert!(eyebrow.style.no_wrap);
        assert!(eyebrow.style.text_ellipsis);
    }

    #[test]
    fn not_live_uses_a_dashed_border_without_dimming_text() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = list_card(
            &ListCardSpec::new().with_title("Draft").with_not_live(true),
            &ctx,
            ListCardSlots::default(),
            None,
        );
        assert!(node.style.border_dashed);
        assert_eq!(node.style.descriptor.opacity, 1.0);
    }
}
