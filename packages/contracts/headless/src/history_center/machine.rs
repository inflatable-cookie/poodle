//! Popover, keyboard focus, and fork disclosure transitions.

use std::collections::HashSet;

use super::records::{HistoryCenterOpenFork, HistoryContinuation, HistoryEntry, HistoryPathPage};
use super::rows::{
    history_center_visible_rows, joined_page_entries, offered_forks, HistoryCenterRow,
    HistoryCenterRowId,
};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum HistoryCenterState {
    #[default]
    Closed,
    Open,
}

/// The rejections the machine can display, declared structurally. The host's
/// bridge maps its protocol onto these five renderer-neutral meanings; the
/// machine owns the copy, so the protocol's vocabulary never reaches an
/// operator.
///
/// The three deletion refusals stay separate because they are separate facts:
/// history moved under the request, the authority protects the entry, or
/// deletion is not on offer at all. Collapsing them onto `UnknownEntry` told
/// an operator their entry had vanished when it had not. Current-line and
/// pinned/checkpoint policy share `ProtectedEntry` — both are entry-level
/// protection, and splitting the host's reason is not Poodle's job.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HistoryCenterRejectionCode {
    AlreadyAtTarget,
    UnknownEntry,
    StaleHistory,
    ProtectedEntry,
    DeletionUnavailable,
}

pub fn history_center_rejection_message(code: HistoryCenterRejectionCode) -> &'static str {
    match code {
        HistoryCenterRejectionCode::AlreadyAtTarget => "Already at the requested target",
        HistoryCenterRejectionCode::UnknownEntry => "Entry does not exist",
        HistoryCenterRejectionCode::StaleHistory => "History changed; this entry was not deleted",
        HistoryCenterRejectionCode::ProtectedEntry => "This history entry is protected",
        HistoryCenterRejectionCode::DeletionUnavailable => "History deletion is unavailable",
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct HistoryCenterContext {
    /// Root path pages in fetch order, newest page first. `None` disables the
    /// list: the machine has no rows and every row event is inert.
    pub pages: Option<Vec<HistoryPathPage>>,
    /// Open forks at root entries. Holds only what is open.
    pub open: Vec<HistoryCenterOpenFork>,
    /// Roving focus identity over the visible rows.
    pub focus_row: Option<HistoryCenterRowId>,
    /// Rejection currently shown in the live region.
    pub rejection: Option<HistoryCenterRejectionCode>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HistoryCenterFocusDirection {
    Next,
    Prev,
    First,
    Last,
}

#[derive(Clone, Debug, PartialEq)]
pub enum HistoryCenterEvent {
    Toggle,
    Open,
    Close,
    FocusMove(HistoryCenterFocusDirection),
    /// Activate a row; `None` activates the focused row.
    ActivateRow(Option<HistoryCenterRowId>),
    /// Toggle the fork disclosure at an entry.
    Disclose {
        entry_id: String,
    },
    ContinuationsLoaded {
        entry_id: String,
        continuations: Vec<HistoryContinuation>,
    },
    PickContinuation {
        entry_id: String,
    },
    /// Check out the fork shown at this picker.
    Confirm {
        anchor_entry_id: String,
    },
    DeleteContinuation {
        entry_id: String,
    },
    RunLoaded {
        from_entry_id: String,
        pages: Vec<HistoryPathPage>,
    },
    Rename {
        branch_id: String,
        name: String,
    },
    ShowRejection(HistoryCenterRejectionCode),
    DismissRejection,
    /// The host supplied new root pages. Carries nothing and changes nothing
    /// on its own: its only job is to let the standing stale-level reconcile
    /// run, which needs a transition to ride and a pages change dispatches
    /// none. Idempotent — the reconcile drops a stale level's data once and
    /// then has no shown fork to find.
    PagesChanged,
}

#[derive(Clone, Debug, PartialEq)]
pub enum HistoryCenterEffect {
    EmitOpenChange {
        state: HistoryCenterState,
    },
    FocusRow {
        row: HistoryCenterRowId,
    },
    /// The clicked row's own branch and entry — never an ancestor, never
    /// another branch's divergence entry. `branch_id` is `None` on the spine.
    EmitNavigateEntry {
        branch_id: Option<String>,
        entry_id: String,
    },
    EmitRenameBranch {
        branch_id: String,
        name: String,
    },
    LoadContinuations {
        entry_id: String,
    },
    LoadContinuationRun {
        from_entry_id: String,
    },
    /// The picker's commit: the selected fork becomes primary. Poodle does not
    /// build the new root — it emits the command and renders whatever root
    /// pages the host supplies afterwards.
    CheckoutContinuation {
        entry_id: String,
    },
    /// The host deletes the selected continuation. The machine invalidates
    /// the affected level and re-requests its continuations separately.
    DeleteContinuation {
        entry_id: String,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct HistoryCenterResult {
    pub state: HistoryCenterState,
    pub context: HistoryCenterContext,
    pub effects: Vec<HistoryCenterEffect>,
}

fn stay(state: HistoryCenterState, context: HistoryCenterContext) -> HistoryCenterResult {
    HistoryCenterResult {
        state,
        context,
        effects: Vec::new(),
    }
}

// ── Disclosure-tree helpers ────────────────────────────────────────────────

pub(super) fn find_level<'a>(
    open: &'a [HistoryCenterOpenFork],
    entry_id: &str,
) -> Option<&'a HistoryCenterOpenFork> {
    walk_levels(open).find(|level| level.anchor_entry_id == entry_id)
}

fn find_level_mut<'a>(
    open: &'a mut [HistoryCenterOpenFork],
    matches: &impl Fn(&HistoryCenterOpenFork) -> bool,
) -> Option<&'a mut HistoryCenterOpenFork> {
    for level in open {
        if matches(level) {
            return Some(level);
        }
        if let Some(found) = find_level_mut(&mut level.inner, matches) {
            return Some(found);
        }
    }
    None
}

/// Remove the level anchored at the entry, dropping its whole subtree.
fn remove_level(open: &mut Vec<HistoryCenterOpenFork>, entry_id: &str) {
    open.retain_mut(|level| {
        if level.anchor_entry_id == entry_id {
            return false;
        }
        remove_level(&mut level.inner, entry_id);
        true
    });
}

/// Retain the active pick and any selections needed to show its anchor.
fn retain_pick_path(open: &mut [HistoryCenterOpenFork], anchor_entry_id: &str) -> bool {
    let mut found = false;
    for level in open {
        let contains_pick = retain_pick_path(&mut level.inner, anchor_entry_id)
            || level.anchor_entry_id == anchor_entry_id;
        if !contains_pick && level.pick.take().is_some() {
            level.run_pages.clear();
            level.inner.clear();
        }
        found |= contains_pick;
    }
    found
}

fn run_contains(pages: &[HistoryPathPage], entry_id: &str) -> bool {
    pages
        .iter()
        .any(|page| page.entries.iter().any(|entry| entry.id == entry_id))
}

/// Borrow open levels in preorder, stopping when the caller has a match.
fn walk_levels(open: &[HistoryCenterOpenFork]) -> impl Iterator<Item = &HistoryCenterOpenFork> {
    let mut pending: Vec<_> = open.iter().rev().collect();
    std::iter::from_fn(move || {
        let level = pending.pop()?;
        pending.extend(level.inner.iter().rev());
        Some(level)
    })
}

/// The anchor and its successor in display order.
fn anchor_run_context<'a>(
    context: &'a HistoryCenterContext,
    entry_id: &str,
) -> Option<(&'a HistoryEntry, Option<&'a str>)> {
    let root = context.pages.as_deref().unwrap_or(&[]);
    let run = std::iter::once(root)
        .chain(walk_levels(&context.open).map(|level| level.run_pages.as_slice()))
        .find(|pages| run_contains(pages, entry_id))?;
    let entries = joined_page_entries(run);
    let index = entries.iter().position(|entry| entry.id == entry_id)?;
    let successor_id = entries.get(index + 1).map(|entry| entry.id.as_str());
    Some((entries[index], successor_id))
}

fn find_offered_fork<'a>(
    context: &'a HistoryCenterContext,
    entry_id: &str,
    min_fork_count: usize,
) -> Option<(&'a HistoryCenterOpenFork, &'a HistoryContinuation)> {
    walk_levels(&context.open).find_map(|level| {
        let continuations = level.continuations.as_deref()?;
        if !continuations.iter().any(|fork| fork.entry_id == entry_id) {
            return None;
        }
        let (anchor, successor_id) = anchor_run_context(context, &level.anchor_entry_id)?;
        if anchor.fork_count() < min_fork_count {
            return None;
        }
        offered_forks(continuations, successor_id)
            .find(|fork| fork.entry_id == entry_id)
            .map(|candidate| (level, candidate))
    })
}

fn index_of_row(rows: &[HistoryCenterRow], id: Option<&HistoryCenterRowId>) -> Option<usize> {
    let id = id?;
    rows.iter().position(|row| &row.id() == id)
}

/// Keep focus on the same row identity after a shape change. When the focused
/// row vanished, fall back to the toggled anchor's entry row, then the first
/// row — never a stale identity into a list that changed shape.
fn clamp_focus(
    mut context: HistoryCenterContext,
    anchor_entry_id: Option<&str>,
) -> HistoryCenterContext {
    let rows = history_center_visible_rows(context.pages.as_deref(), &context.open);
    if rows.is_empty() {
        context.focus_row = None;
        return context;
    }
    if index_of_row(&rows, context.focus_row.as_ref()).is_some() {
        return context;
    }
    if let Some(anchor_entry_id) = anchor_entry_id {
        let anchor = rows.iter().find(|row| {
            matches!(row, HistoryCenterRow::Entry { entry, .. } if entry.id == anchor_entry_id)
        });
        if let Some(anchor) = anchor {
            context.focus_row = Some(anchor.id());
            return context;
        }
    }
    context.focus_row = Some(rows[0].id());
    context
}

// ── Transitions ────────────────────────────────────────────────────────────

fn move_focus(
    context: HistoryCenterContext,
    direction: HistoryCenterFocusDirection,
) -> HistoryCenterResult {
    let rows = history_center_visible_rows(context.pages.as_deref(), &context.open);
    if rows.is_empty() {
        return stay(HistoryCenterState::Open, context);
    }
    let current = index_of_row(&rows, context.focus_row.as_ref());
    let next = match (current, direction) {
        // No focus yet, or the focused row is gone: land on a boundary.
        (None, HistoryCenterFocusDirection::Prev | HistoryCenterFocusDirection::Last) => {
            rows.len() - 1
        }
        (None, _) => 0,
        (Some(_), HistoryCenterFocusDirection::First) => 0,
        (Some(_), HistoryCenterFocusDirection::Last) => rows.len() - 1,
        (Some(current), HistoryCenterFocusDirection::Next) => (current + 1) % rows.len(),
        (Some(current), HistoryCenterFocusDirection::Prev) => {
            (current + rows.len() - 1) % rows.len()
        }
    };
    let row = rows[next].id();
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: HistoryCenterContext {
            focus_row: Some(row.clone()),
            ..context
        },
        effects: vec![HistoryCenterEffect::FocusRow { row }],
    }
}

fn activate_row(
    context: HistoryCenterContext,
    row_id: Option<HistoryCenterRowId>,
) -> HistoryCenterResult {
    let Some(row_id) = row_id else {
        return stay(HistoryCenterState::Open, context);
    };
    let rows = history_center_visible_rows(context.pages.as_deref(), &context.open);
    let Some(index) = index_of_row(&rows, Some(&row_id)) else {
        return stay(HistoryCenterState::Open, context);
    };
    // Focus syncs to the activated row either way; only entry rows navigate.
    let effects = match &rows[index] {
        HistoryCenterRow::Entry {
            entry, branch_id, ..
        } => vec![HistoryCenterEffect::EmitNavigateEntry {
            branch_id: branch_id.clone(),
            entry_id: entry.id.clone(),
        }],
        _ => Vec::new(),
    };
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: HistoryCenterContext {
            focus_row: Some(row_id),
            ..context
        },
        effects,
    }
}

fn disclose(mut context: HistoryCenterContext, entry_id: &str) -> HistoryCenterResult {
    let rows = history_center_visible_rows(context.pages.as_deref(), &context.open);
    let anchor = rows.iter().find_map(|row| match row {
        HistoryCenterRow::Entry { entry, .. } if entry.id == entry_id => Some(entry),
        _ => None,
    });
    let Some(anchor) = anchor else {
        return stay(HistoryCenterState::Open, context);
    };

    // A fork already open at this entry closes, dropping its subtree.
    if find_level(&context.open, entry_id).is_some() {
        remove_level(&mut context.open, entry_id);
        return HistoryCenterResult {
            state: HistoryCenterState::Open,
            context: clamp_focus(context, Some(entry_id)),
            effects: Vec::new(),
        };
    }

    if anchor.fork_count() < 1 {
        return stay(HistoryCenterState::Open, context);
    }

    let added = HistoryCenterOpenFork::opening(entry_id);
    if let Some(parent) = find_level_mut(&mut context.open, &|level| {
        run_contains(&level.run_pages, entry_id)
    }) {
        parent.inner.push(added);
    } else {
        context.open.push(added);
    }
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: clamp_focus(context, Some(entry_id)),
        effects: vec![HistoryCenterEffect::LoadContinuations {
            entry_id: entry_id.to_owned(),
        }],
    }
}

fn continuations_loaded(
    mut context: HistoryCenterContext,
    entry_id: &str,
    continuations: Vec<HistoryContinuation>,
) -> HistoryCenterResult {
    let selection = anchor_run_context(&context, entry_id).and_then(|(anchor, successor_id)| {
        let fork_count = anchor.fork_count();
        if fork_count == 0 {
            return None;
        }
        let mut forks = offered_forks(&continuations, successor_id);
        let first = forks.next()?;
        let chosen = fork_count == 1;
        let initial = if chosen || first.is_preferred {
            first
        } else {
            forks.find(|fork| fork.is_preferred).unwrap_or(first)
        };
        Some((initial.clone(), chosen))
    });
    // A response for an entry that is not open is stale; drop it.
    let Some(level) = find_level_mut(&mut context.open, &|level| {
        level.anchor_entry_id == entry_id
    }) else {
        return stay(HistoryCenterState::Open, context);
    };
    level.continuations = Some(continuations);
    let mut effects = Vec::new();
    if let Some((initial, chosen)) = selection {
        effects.push(HistoryCenterEffect::LoadContinuationRun {
            from_entry_id: initial.entry_id.clone(),
        });
        if chosen {
            level.chosen = Some(initial);
        } else {
            set_pick(level, initial);
            retain_pick_path(&mut context.open, entry_id);
        }
    }

    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: clamp_focus(context, Some(entry_id)),
        effects,
    }
}

/// A different selection replaces the run and its disclosures.
fn set_pick(level: &mut HistoryCenterOpenFork, pick: HistoryContinuation) -> bool {
    let switching = level
        .shown()
        .is_none_or(|previous| previous.entry_id != pick.entry_id);
    level.pick = Some(pick);
    if switching {
        level.run_pages.clear();
        level.inner.clear();
    }
    switching
}

fn pick_continuation(mut context: HistoryCenterContext, entry_id: &str) -> HistoryCenterResult {
    // The tentative pick lands on the level whose picker offers this fork.
    let Some((level, candidate)) = find_offered_fork(&context, entry_id, 2) else {
        return stay(HistoryCenterState::Open, context);
    };
    let anchor_entry_id = level.anchor_entry_id.clone();
    let candidate = candidate.clone();
    let Some(level) = find_level_mut(&mut context.open, &|level| {
        level.anchor_entry_id == anchor_entry_id
    }) else {
        return stay(HistoryCenterState::Open, context);
    };

    let switching = set_pick(level, candidate);
    retain_pick_path(&mut context.open, &anchor_entry_id);
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: clamp_focus(context, None),
        effects: if switching {
            vec![HistoryCenterEffect::LoadContinuationRun {
                from_entry_id: entry_id.to_owned(),
            }]
        } else {
            Vec::new()
        },
    }
}

fn confirm(mut context: HistoryCenterContext, anchor_entry_id: &str) -> HistoryCenterResult {
    // The auto-chosen single fork also counts as the displayed selection.
    let Some(shown) =
        find_level(&context.open, anchor_entry_id).and_then(HistoryCenterOpenFork::shown)
    else {
        return stay(HistoryCenterState::Open, context);
    };
    let entry_id = shown.entry_id.clone();

    // The fork is becoming the root; clear its disclosure while the host
    // supplies the new root pages.
    remove_level(&mut context.open, anchor_entry_id);
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: clamp_focus(context, Some(anchor_entry_id)),
        effects: vec![HistoryCenterEffect::CheckoutContinuation { entry_id }],
    }
}

fn delete_continuation(mut context: HistoryCenterContext, entry_id: &str) -> HistoryCenterResult {
    let Some((level, _)) = find_offered_fork(&context, entry_id, 0) else {
        return stay(HistoryCenterState::Open, context);
    };
    let anchor_entry_id = level.anchor_entry_id.clone();
    let Some(level) = find_level_mut(&mut context.open, &|level| {
        level.anchor_entry_id == anchor_entry_id
    }) else {
        return stay(HistoryCenterState::Open, context);
    };

    // Keep the disclosure open and ask the host for the new continuation list.
    *level = HistoryCenterOpenFork::opening(anchor_entry_id.clone());
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context,
        effects: vec![
            HistoryCenterEffect::DeleteContinuation {
                entry_id: entry_id.to_owned(),
            },
            HistoryCenterEffect::LoadContinuations {
                entry_id: anchor_entry_id,
            },
        ],
    }
}

fn run_loaded(
    mut context: HistoryCenterContext,
    from_entry_id: &str,
    pages: Vec<HistoryPathPage>,
) -> HistoryCenterResult {
    let Some(level) = find_level_mut(&mut context.open, &|level| {
        level
            .shown()
            .is_some_and(|shown| shown.entry_id == from_entry_id)
    }) else {
        return stay(HistoryCenterState::Open, context);
    };

    // Pages arrive in fetch order; append so the join can reverse once.
    level.run_pages.extend(pages);
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context: clamp_focus(context, None),
        effects: Vec::new(),
    }
}

/// Reconcile open levels against the current root pages. A level whose shown
/// fork's first entry now sits on the joined root pages is stale: it drops its
/// loaded data and its subtree — they describe a run the host already made
/// primary — but stays open at its anchor, because disclosure is UI state and
/// persists. This is not a close. The re-request rides the existing
/// `LoadContinuations` effect, so exactly one leaves, never one per derivation.
fn reconcile_stale_levels(context: &mut HistoryCenterContext) -> Vec<HistoryCenterEffect> {
    let Some(pages) = context.pages.as_ref() else {
        return Vec::new();
    };
    if pages.is_empty() || context.open.is_empty() {
        return Vec::new();
    }
    let root_ids = pages
        .iter()
        .flat_map(|page| &page.entries)
        .map(|entry| entry.id.as_str())
        .collect();
    let mut effects = Vec::new();
    drop_stale_levels(&mut context.open, &root_ids, &mut effects);
    effects
}

fn drop_stale_levels(
    open: &mut [HistoryCenterOpenFork],
    root_ids: &HashSet<&str>,
    effects: &mut Vec<HistoryCenterEffect>,
) {
    for level in open {
        let is_stale = level
            .shown()
            .is_some_and(|shown| root_ids.contains(shown.entry_id.as_str()));
        if is_stale {
            let anchor_entry_id = std::mem::take(&mut level.anchor_entry_id);
            effects.push(HistoryCenterEffect::LoadContinuations {
                entry_id: anchor_entry_id.clone(),
            });
            *level = HistoryCenterOpenFork::opening(anchor_entry_id);
        } else {
            drop_stale_levels(&mut level.inner, root_ids, effects);
        }
    }
}

pub fn history_center_transition(
    state: HistoryCenterState,
    mut context: HistoryCenterContext,
    event: HistoryCenterEvent,
) -> HistoryCenterResult {
    // Closing drops the whole tree, so there is no need to re-request data.
    if state == HistoryCenterState::Open
        && !matches!(
            event,
            HistoryCenterEvent::Close | HistoryCenterEvent::Toggle
        )
    {
        let mut effects = reconcile_stale_levels(&mut context);
        if !effects.is_empty() {
            let mut next = dispatch(state, context, event);
            effects.append(&mut next.effects);
            next.effects = effects;
            return next;
        }
    }
    dispatch(state, context, event)
}

fn dispatch(
    state: HistoryCenterState,
    context: HistoryCenterContext,
    event: HistoryCenterEvent,
) -> HistoryCenterResult {
    let is_open = state == HistoryCenterState::Open;
    match event {
        // Deliberately inert: the reconcile above this call is the whole
        // point, and returning the context unchanged keeps an adapter's state
        // write-back a no-op when nothing was stale.
        HistoryCenterEvent::PagesChanged => stay(state, context),
        HistoryCenterEvent::Toggle => {
            if is_open {
                close_result(context)
            } else {
                open_result(context)
            }
        }
        HistoryCenterEvent::Open => {
            if is_open {
                stay(state, context)
            } else {
                open_result(context)
            }
        }
        HistoryCenterEvent::Close => {
            if is_open {
                close_result(context)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::FocusMove(direction) => {
            if is_open {
                move_focus(context, direction)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::ActivateRow(row) => {
            if is_open {
                let target = row.or_else(|| context.focus_row.clone());
                activate_row(context, target)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::Disclose { entry_id } => {
            if is_open {
                disclose(context, &entry_id)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::ContinuationsLoaded {
            entry_id,
            continuations,
        } => {
            if is_open {
                continuations_loaded(context, &entry_id, continuations)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::PickContinuation { entry_id } => {
            if is_open {
                pick_continuation(context, &entry_id)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::Confirm { anchor_entry_id } => {
            if is_open {
                confirm(context, &anchor_entry_id)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::DeleteContinuation { entry_id } => {
            if is_open {
                delete_continuation(context, &entry_id)
            } else {
                stay(state, context)
            }
        }
        HistoryCenterEvent::RunLoaded {
            from_entry_id,
            pages,
        } => {
            if is_open {
                run_loaded(context, &from_entry_id, pages)
            } else {
                stay(state, context)
            }
        }
        // Rename is a pass-through client-side affordance in either state: it
        // enforces no protocol rule and owns no machine state.
        HistoryCenterEvent::Rename { branch_id, name } => HistoryCenterResult {
            state,
            context,
            effects: vec![HistoryCenterEffect::EmitRenameBranch { branch_id, name }],
        },
        HistoryCenterEvent::ShowRejection(code) => {
            if context.rejection == Some(code) {
                stay(state, context)
            } else {
                HistoryCenterResult {
                    state,
                    context: HistoryCenterContext {
                        rejection: Some(code),
                        ..context
                    },
                    effects: Vec::new(),
                }
            }
        }
        HistoryCenterEvent::DismissRejection => {
            if context.rejection.is_none() {
                stay(state, context)
            } else {
                HistoryCenterResult {
                    state,
                    context: HistoryCenterContext {
                        rejection: None,
                        ..context
                    },
                    effects: Vec::new(),
                }
            }
        }
    }
}

fn open_result(context: HistoryCenterContext) -> HistoryCenterResult {
    HistoryCenterResult {
        state: HistoryCenterState::Open,
        context,
        effects: vec![HistoryCenterEffect::EmitOpenChange {
            state: HistoryCenterState::Open,
        }],
    }
}

fn close_result(context: HistoryCenterContext) -> HistoryCenterResult {
    // Nothing is cached across a close and reopen: the disclosure tree and the
    // loaded pages it holds go with the popover.
    HistoryCenterResult {
        state: HistoryCenterState::Closed,
        context: HistoryCenterContext {
            open: Vec::new(),
            focus_row: None,
            ..context
        },
        effects: vec![HistoryCenterEffect::EmitOpenChange {
            state: HistoryCenterState::Closed,
        }],
    }
}
