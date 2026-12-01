//! DetailSection — titled grouping of detail rows.
//!
//! Contract: `docs/contracts/components/detail-section.md`
//!
//! Optional separator rule, header (title + description + actions), body slot,
//! density-driven spacing, and a multi-column body (flex-wrap approximation of
//! the Svelte grid).

use poodle_node::{
    CrossAxisAlignment, LayoutDirection, LayoutSizing, MainAxisAlignment, Node, NodeRole,
};
use poodle_specs::{DetailSectionColumns, DetailSectionSpec, Dimension};

use crate::context::RenderContext;
use crate::layout_utils::auto_fit_cell;
use crate::presentation::rem_to_px;

/// Render a titled detail section.
///
/// - `content`: body children (detail rows, form fields, etc.)
/// - `actions`: optional trailing action slot in the header row (e.g. an edit button)
pub fn detail_section(
    spec: &DetailSectionSpec,
    ctx: &RenderContext<'_>,
    content: Vec<Node>,
    actions: Option<Node>,
) -> Node {
    let density = ctx.resolve_density(spec.density);
    let theme = ctx.theme();
    let text_primary = theme.resolve_color(spec.title_color_token());
    let text_secondary = theme.resolve_color(spec.description_color_token());
    let border = theme.resolve_color(spec.separator_color_token());

    // Density-aware spacing resolved from the spec (contract §8).
    let root_gap = rem_to_px(spec.root_gap_rem(density));
    let header_gap = rem_to_px(spec.header_gap_rem(density));
    let title_gap = rem_to_px(spec.title_gap_rem(density));
    let body_gap = rem_to_px(spec.body_gap_rem(density));
    let separated_gap = rem_to_px(spec.separated_gap_rem(density));
    // Contract §8: separator rule height 0.0625rem.
    let separator_h = rem_to_px(0.0625);

    // Title font: 1.125rem heading (contract §8); description: body size token.
    let title_font = rem_to_px(1.125);
    let body_font = theme.resolve_space("typography.body.size");

    let mut el = Node::container();
    el.style.descriptor.layout.direction = LayoutDirection::Column;
    el.style.fill_width = true;

    // Top separator rule — rendered when is_separated (density-driven gap).
    if spec.is_separated {
        let mut rule = Node::container();
        {
            let s = &mut rule.style;
            // Explicit Row (see switch.rs).
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.height = LayoutSizing::Fixed(separator_h);
            s.self_stretch = true;
            s.descriptor.background = Some(border);
            s.descriptor.layout.spacing.margin.bottom = separated_gap;
        }
        el = el.child(rule);
    }

    // Header row: title block on start, optional actions on end.
    let has_header = spec.title.is_some() || spec.description.is_some() || actions.is_some();
    if has_header {
        let mut header = Node::container();
        {
            let s = &mut header.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Start;
            s.descriptor.layout.alignment.main = MainAxisAlignment::SpaceBetween;
            s.descriptor.layout.spacing.gap = header_gap;
            s.descriptor.layout.spacing.margin.bottom = root_gap;
            s.fill_width = true;
        }

        // Title + description stacked vertically (title-gap between).
        let mut title_block = Node::container();
        {
            let s = &mut title_block.style;
            s.descriptor.layout.direction = LayoutDirection::Column;
            s.descriptor.layout.spacing.gap = title_gap;
        }

        if let Some(ref title) = spec.title {
            let mut t = Node::text(title);
            t.style.descriptor.text_color = Some(text_primary);
            t.style.text_size = Some(title_font);
            t.style.text_weight = Some(700);
            // The contract's `<h3>`: the title is the section's heading.
            t.a11y.role = Some(NodeRole::Heading);
            t.a11y.level = Some(3);
            title_block = title_block.child(t);
        }

        if let Some(ref desc) = spec.description {
            let mut d = Node::text(desc);
            d.style.descriptor.text_color = Some(text_secondary);
            d.style.text_size = Some(body_font);
            title_block = title_block.child(d);
        }

        let mut header = header.child(title_block);

        if let Some(actions_el) = actions {
            let mut slot = Node::container();
            {
                let s = &mut slot.style;
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
                s.flex_shrink_zero = true;
            }
            header = header.child(slot.child(actions_el));
        }

        el = el.child(header);
    }

    if !content.is_empty() {
        el = el.child(section_body(spec, ctx, content, body_gap));
    }

    if let Some(label) = spec.aria_label.as_deref() {
        if !label.is_empty() {
            // A `<section>` with a name is a region landmark; unnamed it is not.
            el.a11y.role = Some(NodeRole::Region);
            el.a11y.label = Some(label.to_string());
        }
    }
    el
}

fn section_body(
    spec: &DetailSectionSpec,
    ctx: &RenderContext<'_>,
    content: Vec<Node>,
    gap: f32,
) -> Node {
    let mut body = Node::container();
    body.style.descriptor.layout.spacing.gap = gap;
    body.style.self_stretch = true;
    let columns = match spec.columns {
        DetailSectionColumns::Auto => {
            let min_width = spec
                .item_min_column_width
                .as_ref()
                .and_then(Dimension::length_px)
                .or_else(|| ctx.detail_item_min_width())
                .unwrap_or_else(|| rem_to_px(12.0));
            let max_columns = spec.max_auto_columns.clamp(2, 5);
            body.style.descriptor.layout.direction = LayoutDirection::Row;
            body.style.flex_wrap = true;
            body.children = content
                .into_iter()
                .map(|child| auto_fit_cell(child, min_width, max_columns))
                .collect();
            return body;
        }
        DetailSectionColumns::One => 1,
        DetailSectionColumns::Two => 2,
        DetailSectionColumns::Three => 3,
        DetailSectionColumns::Four => 4,
    };

    body.style.descriptor.layout.direction = LayoutDirection::Column;
    if columns == 1 {
        body.children = content;
        return body;
    }

    let mut content = content.into_iter().peekable();
    while content.peek().is_some() {
        let mut row = Node::container();
        row.style.descriptor.layout.direction = LayoutDirection::Row;
        row.style.descriptor.layout.spacing.gap = gap;
        for _ in 0..columns {
            let mut cell = Node::container();
            cell.style.descriptor.layout.direction = LayoutDirection::Row;
            cell.style.flex_basis = Some(0.0);
            cell.style.flex_grow = Some(1.0);
            cell.style.min_width = Some(0.0);
            // Empty tracks keep a partial last row aligned with the rows above.
            if let Some(child) = content.next() {
                cell = cell.child(child);
            }
            row = row.child(cell);
        }
        body = body.child(row);
    }
    body
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auto_fit_uses_the_default_cap_and_authored_item_width() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = DetailSectionSpec::new()
            .with_separated(false)
            .with_item_min_column_width("140px");
        let node = detail_section(&spec, &ctx, vec![Node::text("Cell")], None);
        let body = &node.children[0];
        assert!(body.style.flex_wrap);
        assert_eq!(body.children[0].style.min_width, Some(140.0));
        let basis = body.children[0].style.width_pct.expect("auto track width");
        assert!(basis * 4.0 < 1.0 && basis * 5.0 > 1.0);

        let narrower = detail_section(
            &spec.with_max_auto_columns(2),
            &ctx,
            vec![Node::text("Cell")],
            None,
        );
        let basis = narrower.children[0].children[0]
            .style
            .width_pct
            .expect("auto track width");
        assert!(basis * 2.0 < 1.0 && basis * 3.0 > 1.0);
    }

    #[test]
    fn four_fixed_tracks_keep_full_and_partial_rows_aligned() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = DetailSectionSpec::new()
            .with_separated(false)
            .with_columns(DetailSectionColumns::Four);
        let content = (1..=5)
            .map(|item| Node::text(format!("Item {item}")))
            .collect();
        let node = detail_section(&spec, &ctx, content, None);
        let rows = &node.children[0].children;
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].children.len(), 4);
        assert_eq!(rows[1].children.len(), 4);
        assert!(rows[0].children[3].has_text("Item 4"));
        assert!(rows[1].children[0].has_text("Item 5"));
        assert!(rows[1].children[1].children.is_empty());
    }
}
