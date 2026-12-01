//! DetailSectionGroup — multi-section layout.
//!
//! Contract: `docs/contracts/components/detail-section-group.md`
//!
//! A wrapping grid or vertical stack that establishes the detail item width
//! for sections constructed inside the group.

use poodle_node::{LayoutDirection, Node};
use poodle_specs::{DetailSectionGroupLayout, DetailSectionGroupSpec};

use crate::context::RenderContext;
use crate::layout_utils::auto_fit_cell;
use crate::presentation::rem_to_px;

/// Build a detail-section-group from its spec + child sections.
pub fn detail_section_group(
    spec: &DetailSectionGroupSpec,
    ctx: &RenderContext<'_>,
    build: impl FnOnce(&RenderContext<'_>) -> Vec<Node>,
) -> Node {
    let gap = rem_to_px(spec.gap_rem(ctx.resolve_density(spec.density)));
    let item_min_width = spec.item_min_column_width.as_px();
    let scope = ctx.with_detail_item_min_width(item_min_width);
    let children = build(&scope);

    let mut root = Node::container();
    match spec.layout {
        DetailSectionGroupLayout::Stack => {
            // Single vertical column regardless of available width.
            {
                let s = &mut root.style;
                s.descriptor.layout.direction = LayoutDirection::Column;
                s.descriptor.layout.spacing.gap = gap;
            }
            for child in children {
                let mut wrap = Node::container();
                {
                    let s = &mut wrap.style;
                    // Explicit Row (see switch.rs).
                    s.descriptor.layout.direction = LayoutDirection::Row;
                    s.fill_width = true;
                }
                root = root.child(wrap.child(child));
            }
        }
        DetailSectionGroupLayout::Grid => {
            let column_min = spec.min_column_width.as_px();
            let columns = spec.max_columns.clamp(2, 5);

            {
                let s = &mut root.style;
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.flex_wrap = true;
                s.descriptor.layout.spacing.gap = gap;
            }
            root.style.fill_width = true;
            root.children = children
                .into_iter()
                .map(|child| auto_fit_cell(child, column_min, columns, gap))
                .collect();
        }
    }
    if let Some(label) = spec.aria_label.as_deref() {
        if !label.is_empty() {
            root.a11y.label = Some(label.to_string());
        }
    }
    root
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grid_fits_groups_by_their_minimum_and_shares_the_item_minimum() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let spec = DetailSectionGroupSpec::new()
            .with_max_columns(2)
            .with_min_column_width(poodle_specs::AbsoluteLength::px(240))
            .with_item_min_column_width(poodle_specs::AbsoluteLength::rem(8));
        let section = poodle_specs::DetailSectionSpec::new().with_separated(false);
        let build = |scope: &RenderContext<'_>, spec: &poodle_specs::DetailSectionSpec| {
            crate::detail_section::detail_section(spec, scope, vec![Node::text("Item")], None)
        };
        let node = detail_section_group(&spec, &ctx, |scope| {
            vec![
                build(scope, &section),
                build(
                    scope,
                    &section
                        .clone()
                        .with_item_min_column_width(poodle_specs::AbsoluteLength::px(100)),
                ),
                build(scope, &section),
            ]
        });

        assert_eq!(node.children.len(), 3);
        use poodle_node::LayoutSizing;

        for cell in &node.children {
            assert_eq!(cell.style.flex_basis_pct, Some(0.5));
            assert_eq!(
                cell.children[0].style.descriptor.layout.width,
                LayoutSizing::Fixed(240.0)
            );
        }
        let item_width = |section: &Node| {
            section.children[0].children[0].children[0]
                .style
                .descriptor
                .layout
                .width
        };
        let section_in_cell = |index: usize| &node.children[index].children[0].children[0];
        assert_eq!(item_width(section_in_cell(0)), LayoutSizing::Fixed(128.0));
        assert_eq!(item_width(section_in_cell(1)), LayoutSizing::Fixed(100.0));
        assert_eq!(
            item_width(&build(&ctx, &section)),
            LayoutSizing::Fixed(192.0)
        );
    }
}
