//! Flat display rows derived from history pages and the open disclosure tree.

use std::collections::{HashMap, HashSet};

use super::records::{HistoryCenterOpenFork, HistoryContinuation, HistoryEntry, HistoryPathPage};

/// What kind of row an identity names. Focus is keyed by identity and never
/// by array position: a disclosure toggle changes the list shape underneath an
/// index, which is the bug this model exists to avoid.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HistoryCenterRowKind {
    Entry,
    Picker,
    NotYetLoaded,
}

/// Stable identity of one visible row.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HistoryCenterRowId {
    pub kind: HistoryCenterRowKind,
    pub entry_id: String,
}

impl HistoryCenterRowId {
    pub fn new(kind: HistoryCenterRowKind, entry_id: impl Into<String>) -> Self {
        Self {
            kind,
            entry_id: entry_id.into(),
        }
    }
}

/// One row of the flat visible list. `depth`, `parent_entry_id` and `fork_id`
/// travel as identifiers, not as indentation.
#[derive(Clone, Debug, PartialEq)]
pub enum HistoryCenterRow {
    Entry {
        entry: HistoryEntry,
        depth: usize,
        parent_entry_id: Option<String>,
        /// The run's first entry; `None` on the spine — the trunk is not a fork.
        fork_id: Option<String>,
        /// The branch this row's run lands on; `None` on the spine, where the
        /// host knows its own branch.
        branch_id: Option<String>,
        fork_count: usize,
    },
    Picker {
        anchor_entry_id: String,
        depth: usize,
        parent_entry_id: Option<String>,
        /// The forks at the anchor, the child already on the list filtered
        /// out. Empty while the level's continuations are in flight.
        continuations: Vec<HistoryContinuation>,
        /// The select's value: the tentative pick, else the auto-chosen single
        /// fork. `None` only while continuations are loading.
        picked_entry_id: Option<String>,
        /// True when the level has exactly one fork — nothing to choose
        /// between. It governs the select alone: the actions menu never
        /// inherits it, because the auto-chosen fork still counts as picked.
        is_disabled: bool,
    },
    NotYetLoaded {
        anchor_entry_id: String,
        depth: usize,
        parent_entry_id: Option<String>,
        fork_id: Option<String>,
        branch_id: Option<String>,
    },
}

impl HistoryCenterRow {
    pub fn id(&self) -> HistoryCenterRowId {
        match self {
            Self::Entry { entry, .. } => {
                HistoryCenterRowId::new(HistoryCenterRowKind::Entry, entry.id.clone())
            }
            Self::Picker {
                anchor_entry_id, ..
            } => HistoryCenterRowId::new(HistoryCenterRowKind::Picker, anchor_entry_id.clone()),
            Self::NotYetLoaded {
                anchor_entry_id, ..
            } => {
                HistoryCenterRowId::new(HistoryCenterRowKind::NotYetLoaded, anchor_entry_id.clone())
            }
        }
    }

    pub fn depth(&self) -> usize {
        match self {
            Self::Entry { depth, .. }
            | Self::Picker { depth, .. }
            | Self::NotYetLoaded { depth, .. } => *depth,
        }
    }
}

/// Forks at an entry: one less than its continuation count, floored at zero.
///
/// The floor matters. A run's terminal entry has no children at all, so its
/// continuation count is zero and the unsaturated form would yield -1.
pub fn history_center_fork_count(continuation_count: usize) -> usize {
    continuation_count.saturating_sub(1)
}

pub(super) fn joined_page_entries(pages: &[HistoryPathPage]) -> Vec<&HistoryEntry> {
    let mut newest_first = Vec::new();
    let mut seen = HashSet::new();
    for page in pages {
        for entry in &page.entries {
            if seen.insert(entry.id.as_str()) {
                newest_first.push(entry);
            }
        }
    }
    newest_first.reverse();
    newest_first
}

/// The forks at an anchor: the loaded continuations minus the child already on
/// the list. That child is the anchor's successor in the run — filtered by id,
/// never by array position. When paging truncated the successor away, the
/// preferred flag identifies the same record, because a run follows preferred
/// children.
pub fn history_center_forks_at(
    continuations: Option<&[HistoryContinuation]>,
    run_entries: &[HistoryEntry],
    anchor_index: usize,
) -> Vec<HistoryContinuation> {
    let Some(continuations) = continuations else {
        return Vec::new();
    };
    let own_id = run_entries
        .get(anchor_index + 1)
        .map(|entry| entry.id.as_str());
    offered_forks(continuations, own_id).cloned().collect()
}

pub(super) fn offered_forks<'a>(
    continuations: &'a [HistoryContinuation],
    own_id: Option<&'a str>,
) -> impl Iterator<Item = &'a HistoryContinuation> {
    continuations
        .iter()
        .filter(move |continuation| match own_id {
            None => !continuation.is_preferred,
            Some(own_id) => continuation.entry_id != own_id,
        })
}

/// The visible-row derivation: one flat array of rows in display order over
/// the root path pages plus the open forks.
pub fn history_center_visible_rows(
    pages: Option<&[HistoryPathPage]>,
    open: &[HistoryCenterOpenFork],
) -> Vec<HistoryCenterRow> {
    let mut rows = Vec::new();
    let Some(pages) = pages else {
        return rows;
    };
    if pages.is_empty() {
        return rows;
    }
    let root_entries = joined_page_entries(pages);
    let root_ids = root_entries.iter().map(|entry| entry.id.as_str()).collect();
    push_run(
        &mut rows,
        &root_entries,
        0,
        None,
        None,
        None,
        open,
        &root_ids,
    );
    rows
}

#[expect(
    clippy::too_many_arguments,
    reason = "recursive run traversal passes narrow borrowed context without a helper frame struct"
)]
fn push_run(
    rows: &mut Vec<HistoryCenterRow>,
    entries: &[&HistoryEntry],
    depth: usize,
    parent_of_first: Option<&str>,
    fork_id: Option<&str>,
    branch_id: Option<&str>,
    open: &[HistoryCenterOpenFork],
    root_ids: &HashSet<&str>,
) {
    let mut levels = HashMap::with_capacity(open.len());
    for level in open {
        levels
            .entry(level.anchor_entry_id.as_str())
            .or_insert(level);
    }
    for (index, &entry) in entries.iter().enumerate() {
        rows.push(HistoryCenterRow::Entry {
            entry: entry.clone(),
            depth,
            parent_entry_id: if index == 0 {
                parent_of_first.map(str::to_owned)
            } else {
                Some(entries[index - 1].id.clone())
            },
            fork_id: fork_id.map(str::to_owned),
            branch_id: branch_id.map(str::to_owned),
            fork_count: entry.fork_count(),
        });

        if let Some(level) = levels.get(entry.id.as_str()) {
            let successor_id = entries.get(index + 1).map(|next| next.id.as_str());
            push_disclosed(rows, level, entry, successor_id, depth, root_ids);
        }
    }
}

fn push_disclosed(
    rows: &mut Vec<HistoryCenterRow>,
    level: &HistoryCenterOpenFork,
    entry: &HistoryEntry,
    successor_id: Option<&str>,
    depth: usize,
    root_ids: &HashSet<&str>,
) {
    let child_depth = depth + 1;
    let fork_count = entry.fork_count();
    let shown = level.shown();
    // A level is stale when its shown fork's first entry now sits on the root
    // spine: the host navigated into the fork and supplied root pages that
    // already contain the run. Staleness is a data fact, never an
    // array-identity fact, so a host that rebuilds its pages every render
    // cannot loop it. A stale level never splices its cached run — that would
    // duplicate spine entries — and renders the not-yet-loaded row until the
    // machine drops its data and re-requests.
    let is_stale = shown.is_some_and(|shown| root_ids.contains(shown.entry_id.as_str()));

    if fork_count >= 1 {
        // The picker serves every open level, the single fork included, and
        // persists for as long as the level is open: the current selection
        // stays visible and a second fork is one interaction away.
        rows.push(HistoryCenterRow::Picker {
            anchor_entry_id: entry.id.clone(),
            depth: child_depth,
            parent_entry_id: Some(entry.id.clone()),
            continuations: if is_stale {
                Vec::new()
            } else {
                offered_forks(level.continuations.as_deref().unwrap_or(&[]), successor_id)
                    .cloned()
                    .collect()
            },
            picked_entry_id: if is_stale {
                None
            } else {
                shown.map(|shown| shown.entry_id.clone())
            },
            is_disabled: fork_count <= 1,
        });
    }

    let Some(shown) = shown else {
        if fork_count <= 1 {
            // A single fork, or its continuations still in flight: the run is
            // what will show, so mark it not-yet-loaded rather than leave a gap.
            rows.push(HistoryCenterRow::NotYetLoaded {
                anchor_entry_id: entry.id.clone(),
                depth: child_depth,
                parent_entry_id: Some(entry.id.clone()),
                fork_id: None,
                branch_id: None,
            });
        }
        return;
    };

    if is_stale || level.run_pages.is_empty() {
        rows.push(HistoryCenterRow::NotYetLoaded {
            anchor_entry_id: entry.id.clone(),
            depth: child_depth,
            parent_entry_id: Some(entry.id.clone()),
            fork_id: Some(shown.entry_id.clone()),
            branch_id: Some(shown.branch_id.clone()),
        });
        return;
    }

    let run = joined_page_entries(&level.run_pages);
    push_run(
        rows,
        &run,
        child_depth,
        Some(&entry.id),
        Some(&shown.entry_id),
        Some(&shown.branch_id),
        &level.inner,
        root_ids,
    );
}
