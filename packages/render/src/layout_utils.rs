//! Shared lowering for layout-container dimensions and overflow.

use poodle_node::{LayoutOverflow, LayoutSizing, Node};
use poodle_specs::{Dimension, Overflow};

pub(crate) fn apply_dimensions(
    node: &mut Node,
    width: Option<&Dimension>,
    height: Option<&Dimension>,
    min_width: Option<&Dimension>,
    min_height: Option<&Dimension>,
) {
    if let Some(width) = width {
        if width.as_str().trim() == "100%" {
            node.style.fill_width = true;
        } else if let Some(width) = width.length_px() {
            node.style.descriptor.layout.width = LayoutSizing::Fixed(width);
        }
    }
    if let Some(height) = height {
        if height.as_str().trim() == "100%" {
            node.style.fill_height = true;
        } else if let Some(height) = height.length_px() {
            node.style.descriptor.layout.height = LayoutSizing::Fixed(height);
        }
    }
    if let Some(min_width) = min_width.and_then(Dimension::length_px) {
        node.style.min_width = Some(min_width);
    }
    if let Some(min_height) = min_height.and_then(Dimension::length_px) {
        node.style.min_height = Some(min_height);
    }
}

pub(crate) fn overflow(value: &Overflow) -> LayoutOverflow {
    match value {
        Overflow::Visible => LayoutOverflow::Visible,
        Overflow::Hidden | Overflow::Clip => LayoutOverflow::Hidden,
        Overflow::Auto | Overflow::Scroll => LayoutOverflow::Scroll,
    }
}

/// Grow auto-fit cells across the row while reserving space for the column cap.
pub(crate) fn auto_fit_cell(child: Node, min_width: f32, columns: u8) -> Node {
    let mut cell = Node::container();
    cell.style.descriptor.layout.direction = poodle_node::LayoutDirection::Row;
    cell.style.flex_grow = Some(1.0);
    cell.style.flex_shrink_zero = true;
    cell.style.width_pct = Some(1.0 / f32::from(columns) - 0.01);
    cell.style.min_width = Some(min_width);
    cell.child(child)
}
