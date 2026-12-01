//! Shared lowering for layout-container dimensions and overflow.

use poodle_node::{LayoutDirection, LayoutOverflow, LayoutSizing, Node};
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

/// A flex track sized from the resolved parent width and the actual gutter.
pub(crate) fn auto_fit_cell(child: Node, min_width: f32, columns: u8, gap: f32) -> Node {
    let fraction = 1.0 / f32::from(columns);
    // Include a trailing gap in each basis. The negative margin removes
    // it from the cell's footprint, and the padding keeps it out of the
    // content width. Flex grow shares the unused trailing gap across the
    // row. Using the whole gap keeps both offsets on the same pixel grid.
    let mut cell = Node::container();
    let style = &mut cell.style;
    style.descriptor.layout.direction = LayoutDirection::Row;
    style.descriptor.layout.spacing.margin.right = -gap;
    style.descriptor.layout.spacing.padding.right = gap;
    style.flex_basis_pct = Some(fraction);
    style.flex_grow = Some(1.0);

    // Flexbox clamps the automatic minimum (min-content width) to the
    // preferred width. The preferred width is the whole row, so a single
    // track can shrink even below its configured minimum.
    style.fill_width = true;
    // The slot contributes the design minimum during intrinsic measurement.
    // During layout it can grow or shrink to the track's content width.
    let mut slot = Node::container();
    slot.style.descriptor.layout.direction = LayoutDirection::Row;
    // CSS auto-fit counts zero-width tracks using a one-pixel floor.
    slot.style.descriptor.layout.width = LayoutSizing::Fixed(min_width.max(1.0));
    slot.style.min_width = Some(0.0);
    slot.style.flex_grow = Some(1.0);

    cell.child(slot.child(child))
}
