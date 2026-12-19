//! ListCardCounter — icon + count for list card footers.
//!
//! Contract: `docs/contracts/components/list-card-counter.md`
//!
//! `href`: no anchor widget — linked styling (pointer cursor, hover colour)
//! matches the contract's linked state; navigation is a shell concern.
//! `on_link_click` fires only when linked (`is_linked` is the condition that
//! already draws the pointer cursor).

use std::sync::Arc;

use poodle_node::{
    CrossAxisAlignment, CursorHint, FocusRing, LayoutDirection, LayoutSizing, Node, NodeRole,
    StylePatch,
};
use poodle_specs::{IconSpec, ListCardCounterSpec, TooltipSpec};

use crate::context::RenderContext;
use crate::icon::icon;
use crate::presentation::rem_to_px;

pub fn list_card_counter(
    spec: &ListCardCounterSpec,
    ctx: &RenderContext<'_>,
    on_link_click: Option<Arc<dyn Fn() + Send + Sync>>,
) -> Node {
    let gap = rem_to_px(spec.gap_rem());
    let font_size = rem_to_px(spec.font_size_rem());
    let secondary = ctx
        .theme()
        .resolve_color(ListCardCounterSpec::text_secondary_token());
    let primary = ctx
        .theme()
        .resolve_color(ListCardCounterSpec::text_primary_token());

    let mut icon_el = icon(
        &IconSpec::new(spec.icon.clone()).with_size(ListCardCounterSpec::icon_size()),
        ctx,
    );
    let dim = rem_to_px(spec.icon_size_rem());
    icon_el.style.descriptor.layout.width = LayoutSizing::Fixed(dim);
    icon_el.style.descriptor.layout.height = LayoutSizing::Fixed(dim);
    icon_el.style.descriptor.text_color = Some(secondary);

    let count = Node::text(format!("{}", spec.count));

    let mut row = Node::container();
    {
        let s = &mut row.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.spacing.gap = gap;
        s.text_size = Some(font_size);
        s.descriptor.text_color = Some(secondary);
    }
    let mut row = row.child(icon_el).child(count);

    if spec.is_linked() {
        row.id = Some(format!(
            "poodle-lcc-{}-{}",
            spec.icon.replace(['/', '\\', ' '], "-"),
            spec.count
        ));
        // Contract §6: a linked counter is a keyboard-reachable link with
        // the specified focus ring; an unlinked counter stays a static
        // statistic with no focus or activation behaviour.
        row.a11y.role = Some(NodeRole::Link);
        row.interaction.focusable = true;
        row.a11y.tab_index = Some(0);
        row.style.focus_ring = Some(FocusRing {
            color: ctx.theme().resolve_color("color.accent.focusRing"),
            width: ctx.theme().resolve_border_width("border.width.focus"),
            offset: rem_to_px(0.125),
        });
        if let Some(tooltip) = spec.tooltip.as_deref() {
            if !tooltip.is_empty() {
                crate::tooltip::project_node_tooltip(
                    &mut row,
                    &TooltipSpec::new().with_content(tooltip),
                    ctx,
                );
            }
        }
        row.style.descriptor.cursor = CursorHint::Pointer;
        row.style.hover = Some(StylePatch {
            background: None,
            border_color: None,
            text_color: Some(primary),
            opacity: None,
        });
        // The icon carries its own rest colour (secondary) plus this hover
        // patch as an opt-in: GPUI SVG tint does not inherit from
        // ancestors, and an icon-local hover would only fire over the
        // icon's own bounds, so the node backend applies the patch as a
        // group hover tied to this row's hitbox. The icon then follows
        // the count anywhere over the row, matching web's inherited
        // colour. Icons without the patch are untouched by the carry.
        row.children[0].style.hover = Some(StylePatch {
            text_color: Some(primary),
            ..StylePatch::default()
        });
        if let Some(handler) = on_link_click {
            row.interaction.on_activate = Some(Arc::new(move || handler()));
        }
    }

    row
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn icon_and_count_share_the_secondary_tone() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = ListCardCounterSpec::new("file-text", 24);
        let node = list_card_counter(&spec, &ctx, None);
        let secondary = poodle_adapter::ThemeProvider::resolve_color(
            &theme,
            ListCardCounterSpec::text_secondary_token(),
        );

        assert_eq!(node.style.descriptor.text_color, Some(secondary));
        assert_eq!(
            node.children[0].style.descriptor.text_color,
            Some(secondary)
        );
        // Unlinked: no hover restyle for the count or the icon.
        assert_eq!(node.style.hover, None);
        assert_eq!(node.children[0].style.hover, None);
    }

    #[test]
    fn linked_row_hover_carries_primary_to_the_icon() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = ListCardCounterSpec::new("file-text", 24).with_href("#items");
        let node = list_card_counter(&spec, &ctx, None);
        let primary = poodle_adapter::ThemeProvider::resolve_color(
            &theme,
            ListCardCounterSpec::text_primary_token(),
        );
        let secondary = poodle_adapter::ThemeProvider::resolve_color(
            &theme,
            ListCardCounterSpec::text_secondary_token(),
        );

        // The row patch is the hover source for the count. The icon keeps
        // its explicit rest colour and declares the primary hover tint as
        // an opt-in patch: an icon-local patch alone would fire only over
        // the icon's bounds, so the node backend applies it as a group
        // hover tied to the row (see `list_card_counter` above), and
        // hovering the count recolours the icon too.
        assert_eq!(
            node.style.hover.and_then(|patch| patch.text_color),
            Some(primary)
        );
        assert_eq!(
            node.children[0].style.descriptor.text_color,
            Some(secondary)
        );
        assert_eq!(
            node.children[0]
                .style
                .hover
                .and_then(|patch| patch.text_color),
            Some(primary)
        );
    }
}
