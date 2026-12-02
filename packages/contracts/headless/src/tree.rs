//! Tree behavior machinery. Mirror of core `tree.ts`: visible-row
//! flattening, tri-state checkbox cascade, keyboard intents, shift-range
//! selection, sibling-reorder targets, and virtual-scroll windowing.
//! Generic over the host's node type via [`TreeNodeLike`] so `poodle-specs`
//! and runtime hosts can delegate without converting their trees.

use std::collections::HashSet;

pub trait TreeNodeLike: Sized {
    fn value(&self) -> &str;
    fn children(&self) -> &[Self];
    fn is_branch_flag(&self) -> bool;
    fn is_disabled(&self) -> bool;
}

pub fn is_tree_branch<N: TreeNodeLike>(node: &N) -> bool {
    node.is_branch_flag() || !node.children().is_empty()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TreeRow {
    pub value: String,
    pub depth: usize,
    pub parent: Option<String>,
    pub disabled: bool,
    pub branch: bool,
    pub expanded: bool,
}

/// Depth-first flatten of the rows currently visible given the expansion set.
pub fn flatten_visible_tree_rows<N: TreeNodeLike>(
    nodes: &[N],
    expanded: &[String],
) -> Vec<TreeRow> {
    fn walk<N: TreeNodeLike>(
        nodes: &[N],
        expanded: &HashSet<&str>,
        depth: usize,
        parent: Option<&str>,
        out: &mut Vec<TreeRow>,
    ) {
        for node in nodes {
            let branch = is_tree_branch(node);
            let is_expanded = expanded.contains(node.value());

            out.push(TreeRow {
                value: node.value().to_string(),
                depth,
                parent: parent.map(str::to_string),
                disabled: node.is_disabled(),
                branch,
                expanded: branch && is_expanded,
            });

            if branch && is_expanded && !node.children().is_empty() {
                walk(
                    node.children(),
                    expanded,
                    depth + 1,
                    Some(node.value()),
                    out,
                );
            }
        }
    }

    let mut out = Vec::new();
    walk(nodes, &str_set(expanded), 0, None, &mut out);
    out
}

pub fn find_tree_node<'a, N: TreeNodeLike>(nodes: &'a [N], value: &str) -> Option<&'a N> {
    for node in nodes {
        if node.value() == value {
            return Some(node);
        }

        if let Some(found) = find_tree_node(node.children(), value) {
            return Some(found);
        }
    }

    None
}

/// Find a node's parent in the full tree, including collapsed branches.
pub fn tree_parent_of<'a, N: TreeNodeLike>(nodes: &'a [N], value: &str) -> Option<&'a str> {
    fn walk<'a, N: TreeNodeLike>(
        nodes: &'a [N],
        target: &str,
        parent: Option<&'a str>,
    ) -> Option<&'a str> {
        for node in nodes {
            if node.value() == target {
                return parent;
            }
            if let Some(found) = walk(node.children(), target, Some(node.value())) {
                return Some(found);
            }
        }
        None
    }
    walk(nodes, value, None)
}

// ── Tri-state checkbox cascade ──

/// Checkable atoms under a node: itself when childless, else every leaf descendant.
pub fn tree_checkable_under<N: TreeNodeLike>(node: &N) -> Vec<&str> {
    fn walk<'a, N: TreeNodeLike>(node: &'a N, out: &mut Vec<&'a str>) {
        if node.children().is_empty() {
            out.push(node.value());
        }
        for child in node.children() {
            walk(child, out);
        }
    }

    let mut out = Vec::new();
    walk(node, &mut out);
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TreeCheckState {
    Checked,
    Unchecked,
    Mixed,
}

fn str_set(values: &[String]) -> HashSet<&str> {
    values.iter().map(String::as_str).collect()
}

pub fn tree_check_state<N: TreeNodeLike>(node: &N, checked_values: &[String]) -> TreeCheckState {
    let checked_set = str_set(checked_values);
    let leaves = tree_checkable_under(node);
    let checked = leaves
        .iter()
        .filter(|leaf| checked_set.contains(**leaf))
        .count();

    if checked == 0 {
        TreeCheckState::Unchecked
    } else if checked == leaves.len() {
        TreeCheckState::Checked
    } else {
        TreeCheckState::Mixed
    }
}

/// Cascade toggle: all-on clears the subtree, otherwise checks it fully.
/// Checking also drops repeats, as the TypeScript `Set` union does.
pub fn tree_toggle_check<N: TreeNodeLike>(node: &N, checked_values: &[String]) -> Vec<String> {
    let leaves = tree_checkable_under(node);
    let checked_set = str_set(checked_values);

    if leaves.iter().all(|leaf| checked_set.contains(leaf)) {
        let cleared: HashSet<&str> = leaves.into_iter().collect();
        checked_values
            .iter()
            .filter(|value| !cleared.contains(value.as_str()))
            .cloned()
            .collect()
    } else {
        let mut seen = HashSet::new();
        checked_values
            .iter()
            .map(String::as_str)
            .chain(leaves)
            .filter(|value| seen.insert(*value))
            .map(str::to_owned)
            .collect()
    }
}

// ── Shift-range selection over the visible order ──

pub fn tree_range_selection(
    rows: &[TreeRow],
    anchor: Option<&str>,
    to_value: &str,
) -> Option<Vec<String>> {
    let order: Vec<&str> = rows.iter().map(|row| row.value.as_str()).collect();
    let a = order
        .iter()
        .position(|value| *value == anchor.unwrap_or(to_value))?;
    let b = order.iter().position(|value| *value == to_value)?;
    let (lo, hi) = if a <= b { (a, b) } else { (b, a) };

    Some(
        rows[lo..=hi]
            .iter()
            .filter(|row| !row.disabled)
            .map(|row| row.value.clone())
            .collect(),
    )
}

// ── Sibling reorder target ──

/// Move toward the previous or next sibling.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TreeReorderDirection {
    Up,
    Down,
}

/// Placement relative to the sibling being crossed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TreeReorderPosition {
    Before,
    After,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TreeReorderMove {
    pub target: String,
    pub position: TreeReorderPosition,
}

pub fn tree_sibling_reorder_target(
    siblings: &[String],
    value: &str,
    direction: TreeReorderDirection,
) -> Option<TreeReorderMove> {
    let index = siblings.iter().position(|candidate| candidate == value)?;
    let (next_index, position) = match direction {
        TreeReorderDirection::Up => (index.checked_sub(1)?, TreeReorderPosition::Before),
        TreeReorderDirection::Down => (index + 1, TreeReorderPosition::After),
    };
    let target = siblings.get(next_index)?;

    Some(TreeReorderMove {
        target: target.clone(),
        position,
    })
}

// ── Keyboard intents ──

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TreeKeyIntent {
    Focus {
        value: Option<String>,
        extend_selection: bool,
    },
    Expand {
        value: String,
    },
    Collapse {
        value: String,
    },
    FocusParent {
        parent: Option<String>,
    },
    MoveSibling {
        direction: TreeReorderDirection,
    },
    Activate,
    ToggleSelection,
    StartRename,
}

#[derive(Debug)]
pub struct TreeKeyModifiers {
    pub alt: bool,
    pub shift: bool,
}

/// Whether the tree allows sibling reordering from the keyboard.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TreeReorderMode {
    Fixed,
    Reorderable,
}

/// Resolve a treeitem keydown to an intent the host executes. Mirrors the
/// TS core (and the pre-machine Svelte behavior) exactly.
pub fn tree_keydown_intent(
    rows: &[TreeRow],
    current_value: &str,
    key: &str,
    modifiers: TreeKeyModifiers,
    reorder_mode: TreeReorderMode,
    expanded: &[String],
) -> Option<TreeKeyIntent> {
    let index = rows.iter().position(|row| row.value == current_value)?;
    let row = &rows[index];

    match key {
        "ArrowDown" => {
            if modifiers.alt && reorder_mode == TreeReorderMode::Reorderable {
                return Some(TreeKeyIntent::MoveSibling {
                    direction: TreeReorderDirection::Down,
                });
            }

            let next = rows.get(index + 1);

            Some(TreeKeyIntent::Focus {
                value: next.map(|r| r.value.clone()),
                extend_selection: modifiers.shift && next.is_some_and(|r| !r.disabled),
            })
        }
        "ArrowUp" => {
            if modifiers.alt && reorder_mode == TreeReorderMode::Reorderable {
                return Some(TreeKeyIntent::MoveSibling {
                    direction: TreeReorderDirection::Up,
                });
            }

            let prev = index.checked_sub(1).and_then(|i| rows.get(i));

            Some(TreeKeyIntent::Focus {
                value: prev.map(|r| r.value.clone()),
                extend_selection: modifiers.shift && prev.is_some_and(|r| !r.disabled),
            })
        }
        "ArrowRight" => {
            if !row.branch {
                return None;
            }

            if !expanded.contains(&row.value) {
                return Some(TreeKeyIntent::Expand {
                    value: row.value.clone(),
                });
            }

            Some(TreeKeyIntent::Focus {
                value: rows.get(index + 1).map(|r| r.value.clone()),
                extend_selection: false,
            })
        }
        "ArrowLeft" => {
            if row.branch && expanded.contains(&row.value) {
                return Some(TreeKeyIntent::Collapse {
                    value: row.value.clone(),
                });
            }

            Some(TreeKeyIntent::FocusParent {
                parent: row.parent.clone(),
            })
        }
        "Home" => Some(TreeKeyIntent::Focus {
            value: rows.first().map(|r| r.value.clone()),
            extend_selection: false,
        }),
        "End" => Some(TreeKeyIntent::Focus {
            value: rows.last().map(|r| r.value.clone()),
            extend_selection: false,
        }),
        "Enter" => {
            if row.disabled {
                None
            } else {
                Some(TreeKeyIntent::Activate)
            }
        }
        " " => {
            if row.disabled {
                None
            } else {
                Some(TreeKeyIntent::ToggleSelection)
            }
        }
        "F2" => Some(TreeKeyIntent::StartRename),
        _ => None,
    }
}

// ── Virtual-scroll windowing ──

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TreeVirtualWindow {
    pub start_index: usize,
    pub end_index: usize,
    pub offset_y: f64,
    pub total_height: f64,
}

/// Return a half-open row range, extended to include a valid pinned row.
pub fn tree_virtual_window(
    row_count: usize,
    row_height_px: f64,
    scroll_top: f64,
    viewport_height_px: f64,
    overscan: usize,
    pin_index: Option<usize>,
) -> TreeVirtualWindow {
    let first_row = (scroll_top / row_height_px).floor();
    let after_last_row = ((scroll_top + viewport_height_px) / row_height_px).ceil();
    let mut end_index = ((after_last_row + overscan as f64) as usize).min(row_count);
    let mut start_index = ((first_row - overscan as f64) as usize).min(end_index);

    if let Some(pin_index) = pin_index.filter(|&index| index < row_count) {
        start_index = start_index.min(pin_index);
        end_index = end_index.max(pin_index + 1);
    }

    TreeVirtualWindow {
        start_index,
        end_index,
        offset_y: start_index as f64 * row_height_px,
        total_height: row_count as f64 * row_height_px,
    }
}

#[cfg(test)]
mod parent_tests {
    use super::*;

    struct Node {
        value: &'static str,
        children: Vec<Node>,
    }
    impl TreeNodeLike for Node {
        fn value(&self) -> &str {
            self.value
        }
        fn children(&self) -> &[Self] {
            &self.children
        }
        fn is_branch_flag(&self) -> bool {
            false
        }
        fn is_disabled(&self) -> bool {
            false
        }
    }

    #[test]
    fn finds_parents_at_any_depth_and_handles_roots_and_missing_nodes() {
        let nodes = vec![Node {
            value: "root",
            children: vec![Node {
                value: "branch",
                children: vec![Node {
                    value: "leaf",
                    children: vec![],
                }],
            }],
        }];
        assert_eq!(tree_parent_of(&nodes, "branch"), Some("root"));
        assert_eq!(tree_parent_of(&nodes, "leaf"), Some("branch"));
        assert_eq!(tree_parent_of(&nodes, "root"), None);
        assert_eq!(tree_parent_of(&nodes, "missing"), None);
    }
}
