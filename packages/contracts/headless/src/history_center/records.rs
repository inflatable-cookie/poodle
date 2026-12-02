//! Path pages, continuations, and the open disclosure tree.

/// Where an entry sits relative to the current position.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum HistoryEntryPosition {
    #[default]
    Past,
    Current,
    Future,
}

/// One history entry — a structural mirror of the authority's entry record.
/// Poodle imports no authority type and no manifest gains one; the dependency
/// runs the other way.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HistoryEntry {
    pub id: String,
    pub label: String,
    pub position: HistoryEntryPosition,
    /// Renders as a named pin.
    pub is_checkpoint: bool,
    pub group_id: Option<String>,
    /// Authority-supplied milliseconds since the epoch; absent renders
    /// nothing. Never invented here — this crate reads no clock. Integral,
    /// because a millisecond stamp is a count and not a measurement.
    pub recorded_at_ms: Option<u64>,
    /// Every entry continuing from this one, the run's own next row included.
    /// A fork count is one less; a run's last entry is always 0.
    pub continuation_count: usize,
}

impl HistoryEntry {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            position: HistoryEntryPosition::Past,
            is_checkpoint: false,
            group_id: None,
            recorded_at_ms: None,
            continuation_count: 0,
        }
    }

    pub fn with_position(mut self, position: HistoryEntryPosition) -> Self {
        self.position = position;
        self
    }

    pub fn with_recorded_at_ms(mut self, recorded_at_ms: u64) -> Self {
        self.recorded_at_ms = Some(recorded_at_ms);
        self
    }

    pub fn with_continuation_count(mut self, continuation_count: usize) -> Self {
        self.continuation_count = continuation_count;
        self
    }

    /// Forks at this entry: one less than its continuation count, floored at
    /// zero. A run's terminal entry has no children at all, so the floor is
    /// what keeps the unsaturated form from yielding a negative count.
    pub fn fork_count(&self) -> usize {
        self.continuation_count.saturating_sub(1)
    }
}

/// One bounded page of a path — the root path or a continuation run — newest
/// first. `offset` counts from the newest entry, so a page at a higher offset
/// holds older entries.
#[derive(Clone, Debug, Eq, PartialEq, Default)]
pub struct HistoryPathPage {
    pub entries: Vec<HistoryEntry>,
    pub offset: usize,
    /// Continuations at the position directly above this page's first entry,
    /// that entry included. Carried for the host and the renderer; the row
    /// derivation emits no row for it.
    pub preceding_continuation_count: usize,
    /// Newer records precede this page.
    pub is_truncated_before: bool,
    /// Older records follow this page.
    pub is_truncated_after: bool,
}

impl HistoryPathPage {
    pub fn new(entries: Vec<HistoryEntry>) -> Self {
        Self {
            entries,
            ..Self::default()
        }
    }

    pub fn with_offset(mut self, offset: usize) -> Self {
        self.offset = offset;
        self
    }
}

/// One continuation at an anchor: the operator's fork. `entry_id` is the run's
/// first entry — the continuation's stable identity, never a list index.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HistoryContinuation {
    pub entry_id: String,
    pub label: String,
    pub recorded_at_ms: Option<u64>,
    /// Whether a redo from the anchor takes this continuation.
    pub is_preferred: bool,
    /// Entries in the run starting here, this one included.
    pub entry_count: usize,
    /// The branch a consumer lands on by taking this continuation.
    pub branch_id: String,
    pub branch_name: Option<String>,
}

impl HistoryContinuation {
    pub fn new(
        entry_id: impl Into<String>,
        label: impl Into<String>,
        branch_id: impl Into<String>,
    ) -> Self {
        Self {
            entry_id: entry_id.into(),
            label: label.into(),
            recorded_at_ms: None,
            is_preferred: false,
            entry_count: 1,
            branch_id: branch_id.into(),
            branch_name: None,
        }
    }

    pub fn with_preferred(mut self, is_preferred: bool) -> Self {
        self.is_preferred = is_preferred;
        self
    }

    pub fn with_entry_count(mut self, entry_count: usize) -> Self {
        self.entry_count = entry_count;
        self
    }

    pub fn with_branch_name(mut self, branch_name: impl Into<String>) -> Self {
        self.branch_name = Some(branch_name.into());
        self
    }

    pub fn with_recorded_at_ms(mut self, recorded_at_ms: u64) -> Self {
        self.recorded_at_ms = Some(recorded_at_ms);
        self
    }

    /// What the picker shows for this fork: the branch's name when it has one,
    /// else its id. A branch without a name is still a branch an operator has
    /// to choose between.
    pub fn display_branch(&self) -> &str {
        self.branch_name.as_deref().unwrap_or(&self.branch_id)
    }
}

/// One level of the disclosure tree: a fork open at an entry. Levels nest
/// because forks fork. A `Vec` rather than a map: insertion order is the
/// display order the TypeScript `Map` also preserves, and a level carries its
/// own anchor id, so there is no key to keep in step with the value.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct HistoryCenterOpenFork {
    pub anchor_entry_id: String,
    /// Forks at the anchor in supplied order; `None` until loaded. The child
    /// already on the list is filtered by the derivation, never here.
    pub continuations: Option<Vec<HistoryContinuation>>,
    /// The tentative pick, or an ancestor selection that keeps it visible.
    pub pick: Option<HistoryContinuation>,
    /// The auto-chosen single fork. The multi-fork picker never commits one:
    /// checkout clears the level and the host supplies the new root.
    pub chosen: Option<HistoryContinuation>,
    /// The displayed fork's run pages in fetch order; empty until loaded.
    pub run_pages: Vec<HistoryPathPage>,
    pub inner: Vec<HistoryCenterOpenFork>,
}

impl HistoryCenterOpenFork {
    pub fn opening(anchor_entry_id: impl Into<String>) -> Self {
        Self {
            anchor_entry_id: anchor_entry_id.into(),
            ..Self::default()
        }
    }

    /// The fork whose run renders below the select: the tentative pick, else
    /// the auto-chosen single fork.
    pub fn shown(&self) -> Option<&HistoryContinuation> {
        self.pick.as_ref().or(self.chosen.as_ref())
    }
}
