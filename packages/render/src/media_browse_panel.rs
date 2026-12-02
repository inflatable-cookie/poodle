//! MediaBrowsePanel — grid of selectable media items.
//!
//! Contract: `docs/contracts/components/media-browse-panel.md`
//!
//! No `on_load_more`: paging is scroll-driven on the web and scroll events
//! are not yet surfaced through the node vocabulary.

use std::sync::Arc;

use poodle_node::{
    CrossAxisAlignment, LayoutDirection, LayoutSizing, MainAxisAlignment, Node, NodeKind, NodeRole,
    StylePatch,
};
use poodle_specs::{
    AspectRatio, ButtonSpec, ButtonVariant, CallOutSpec, ControlDensity, ControlSize,
    MediaBrowsePanelSpec, MediaKind, MediaPresentation, MediaThumbnailSpec, StatusTone,
};

use crate::button::button;
use crate::callout::{callout, CalloutHandlers};
use crate::color::with_alpha;
use crate::context::RenderContext;
use crate::media_thumbnail::media_thumbnail_with_content;
use crate::presentation::{rem_to_px, size_font_rem};

pub fn media_browse_panel(
    spec: &MediaBrowsePanelSpec,
    ctx: &RenderContext<'_>,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
) -> Node {
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let base_size = ctx.base_size(spec.size);
    let density = ctx.resolve_density(spec.density);
    let body_font = rem_to_px(size_font_rem(effective_size));
    // Contract §8 Meta / State `p` font-size — resolved from the label
    // typography token rather than a literal.
    let label_font = ctx.theme().resolve_space(spec.meta_font_token());
    // Contract §8 Size Adjustments: xs 8.5 / sm 10 / md 11 / lg 12 / xl 13.
    let min_column = rem_to_px(match effective_size {
        ControlSize::Xs => 8.5,
        ControlSize::Sm => 10.0,
        ControlSize::Md => 11.0,
        ControlSize::Lg => 12.0,
        ControlSize::Xl => 13.0,
    });

    // Density-driven spacing from contract
    let (grid_gap, item_gap, item_pad) = match density {
        ControlDensity::Compact => (0.375, 0.25, 0.5),
        ControlDensity::Default => (0.5, 0.375, 0.75),
        ControlDensity::Comfortable => (0.75, 0.5, 0.875),
    };

    let text_secondary = ctx.theme().resolve_color("color.text.secondary");
    let text_primary = ctx.theme().resolve_color("color.text.primary");
    let border_subtle = ctx.theme().resolve_color(spec.item_border_token());
    let border_focus = ctx.theme().resolve_color(spec.item_focus_border_token());
    let radius = ctx.theme().resolve_radius(spec.item_radius_token());
    let panel_bg = ctx.theme().resolve_color(spec.item_bg_token());
    let hover_bg = ctx.theme().resolve_color(spec.item_hover_bg_token());
    let hover_fill = with_alpha(hover_bg, hover_bg.3 * 0.9);

    // Root
    let mut el = Node::container();
    {
        let s = &mut el.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.self_stretch = true;
        s.min_height = Some(rem_to_px(18.0));
    }

    let centered_state = |child: Node, stretch: bool| -> Node {
        let mut state = Node::container();
        {
            let s = &mut state.style;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
            s.min_height = Some(rem_to_px(18.0));
            if stretch {
                s.self_stretch = true;
            }
        }
        state.child(child)
    };

    // Loading state
    if spec.loading && spec.items.is_empty() {
        let mut copy = Node::text("Loading media...");
        copy.style.descriptor.text_color = Some(text_secondary);
        copy.style.text_size = Some(label_font);
        return el.child(centered_state(copy, false));
    }

    // Error state
    if let Some(ref error) = spec.error {
        let alert = callout(
            &CallOutSpec::new()
                .with_tone(StatusTone::Danger)
                .with_content(error)
                .with_size(base_size)
                .with_size_role(spec.size_role)
                .with_density(density),
            ctx,
            CalloutHandlers::default(),
        );
        return el.child(centered_state(alert, true));
    }

    // Empty state
    if spec.items.is_empty() {
        let mut copy = Node::text(&spec.empty_message);
        copy.style.descriptor.text_color = Some(text_secondary);
        copy.style.text_size = Some(label_font);
        return el.child(centered_state(copy, false));
    }

    // Ready: render grid. Contract §8 Grid `margin-top` equals the grid gap.
    let mut grid = Node::container();
    {
        let s = &mut grid.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.flex_wrap = true;
        s.descriptor.layout.spacing.gap = rem_to_px(grid_gap);
        s.descriptor.layout.spacing.margin.top = rem_to_px(grid_gap);
    }

    // Contract §8 Item background `color-mix(background-panel 92%, transparent)`.
    let panel_bg_tinted = with_alpha(panel_bg, panel_bg.3 * 0.92);
    for item in &spec.items {
        let mut card = Node::button("");
        card.id = Some(format!("media-browse-panel:item:{}", item.id));
        card.runtime_id = card.id.clone();
        card.a11y.role = Some(NodeRole::Button);
        card.a11y.label = Some(item.label.clone());
        {
            let s = &mut card.style;
            s.descriptor.layout.direction = LayoutDirection::Column;
            s.descriptor.layout.spacing.gap = rem_to_px(item_gap);
            let pad = &mut s.descriptor.layout.spacing.padding;
            pad.left = rem_to_px(item_pad);
            pad.right = rem_to_px(item_pad);
            pad.top = rem_to_px(item_pad);
            pad.bottom = rem_to_px(item_pad);
            s.min_width = Some(min_column);
            s.descriptor.border.width = 1.0;
            s.descriptor.border.color = border_subtle;
            let c = &mut s.descriptor.corner_radii;
            c.top_left = radius;
            c.top_right = radius;
            c.bottom_right = radius;
            c.bottom_left = radius;
            s.descriptor.background = Some(panel_bg_tinted);
            s.hover = Some(StylePatch {
                background: Some(hover_fill),
                border_color: Some(border_focus),
                text_color: None,
                opacity: None,
            });
            s.focus = Some(StylePatch {
                background: Some(hover_fill),
                border_color: Some(border_focus),
                text_color: None,
                opacity: None,
            });
        }
        card.interaction.focusable = true;

        let thumbnail_spec = MediaThumbnailSpec::new(match item.kind.as_str() {
            "image" => MediaKind::Image,
            "audio" => MediaKind::Audio,
            "video" => MediaKind::Video,
            "document" => MediaKind::Document,
            "pdf" => MediaKind::Pdf,
            "other" => MediaKind::Other,
            _ => MediaKind::Embed,
        })
        .with_aspect_ratio(AspectRatio::Square)
        .with_show_caption(false)
        .with_presentation(MediaPresentation::Compact)
        .with_aria_label(item.label.clone());
        let thumbnail_content = item.thumbnail_url.as_ref().map(|url| {
            let mut image = Node::container();
            image.kind = NodeKind::Image {
                source: url.clone(),
            };
            image.a11y.role = Some(NodeRole::Image);
            image.a11y.label = Some(item.label.clone());
            image.id = Some(format!("media-browse-panel:image:{}", item.id));
            image.runtime_id = image.id.clone();
            image.style.descriptor.layout.width = LayoutSizing::Grow;
            image.style.descriptor.layout.height = LayoutSizing::Grow;
            image
        });
        let mut thumbnail = media_thumbnail_with_content(&thumbnail_spec, ctx, thumbnail_content);
        thumbnail.id = Some(format!("media-browse-panel:thumbnail:{}", item.id));
        thumbnail.runtime_id = thumbnail.id.clone();
        card = card.child(thumbnail);

        // Label
        let mut label = Node::text(&item.label);
        label.style.descriptor.text_color = Some(text_primary);
        label.style.text_size = Some(body_font);
        label.style.text_weight = Some(600);
        card = card.child(label);

        // Meta (optional; falls back to the kind)
        let meta_text = item
            .meta
            .as_ref()
            .cloned()
            .unwrap_or_else(|| item.kind.clone());
        let mut meta = Node::text(&meta_text);
        meta.style.descriptor.text_color = Some(text_secondary);
        meta.style.text_size = Some(label_font);
        card = card.child(meta);

        if let Some(handler) = &on_select {
            let handler = Arc::clone(handler);
            let id = item.id.clone();
            card.interaction.on_activate = Some(Arc::new(move || handler(&id)));
        }

        grid = grid.child(card);
    }
    el = el.child(grid);

    // Load more
    if spec.has_more {
        let load_label = if spec.loading {
            "Loading..."
        } else {
            spec.load_more_label.as_str()
        };
        // Contract §8 Actions `margin-top` equals the grid gap.
        let mut actions = Node::container();
        {
            let s = &mut actions.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
            s.self_stretch = true;
            s.descriptor.layout.spacing.margin.top = rem_to_px(grid_gap);
        }
        actions = actions.child(button(
            &ButtonSpec::new()
                .with_variant(ButtonVariant::Secondary)
                .with_size(base_size)
                .with_size_role(spec.size_role)
                .with_density(density)
                .with_label(load_label)
                .with_disabled(spec.loading),
            ctx,
            None,
        ));
        el = el.child(actions);
    }

    el
}
