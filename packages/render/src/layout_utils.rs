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

/// Equal-width tracks that wrap at the configured minimum, up to the column cap.
pub(crate) fn auto_fit_grid(children: Vec<Node>, min_width: f32, cap: u8, gap: f32) -> Node {
    let mut grid = Node::container();
    if children.is_empty() {
        return grid;
    }

    let columns = children.len().min(usize::from(cap));
    let style = &mut grid.style;
    style.descriptor.layout.direction = LayoutDirection::Row;
    style.flex_wrap = true;
    style.self_stretch = true;
    // Cells include their right gutter in the track stride. Extend the row
    // by one gutter so the last track's content still ends at the grid edge.
    style.descriptor.layout.spacing.margin.right = -gap;
    // Real cells provide the row gap. Remove the final one from the grid's
    // footprint so empty tracks below the last row add no height.
    style.descriptor.layout.spacing.margin.bottom = -gap;

    // Round down so a fractional basis cannot force an extra wrap at the
    // cap. Flex grow distributes the remainder across the full row.
    let basis = (columns as f32).recip().next_down();
    grid.children = children
        .into_iter()
        .map(|child| auto_fit_cell(Some(child), min_width, basis, gap))
        // At any fitting column count, there are enough empty tracks to
        // complete the last row. Any extra tracks occupy zero-height rows.
        .chain((1..columns).map(|_| auto_fit_cell(None, min_width, basis, gap)))
        .collect();
    grid
}

fn auto_fit_cell(child: Option<Node>, min_width: f32, basis: f32, gap: f32) -> Node {
    let mut cell = Node::container();
    let style = &mut cell.style;
    style.descriptor.layout.direction = LayoutDirection::Row;
    style.descriptor.layout.spacing.padding.right = gap;
    style.flex_basis_pct = Some(basis);
    style.flex_grow = Some(1.0);
    // Clamp the automatic min-content width to the row's available width.
    style.fill_width = true;

    let mut slot = Node::container();
    slot.style.descriptor.layout.direction = LayoutDirection::Row;
    // CSS auto-fit counts zero-width tracks using a one-pixel floor.
    slot.style.descriptor.layout.width = LayoutSizing::Fixed(min_width.max(1.0));
    slot.style.min_width = Some(0.0);
    slot.style.flex_grow = Some(1.0);

    if let Some(child) = child {
        style.descriptor.layout.spacing.padding.bottom = gap;
        slot = slot.child(child);
    }
    cell.child(slot)
}
