use super::machine::find_level;
use super::*;

fn entry(id: &str, continuation_count: usize) -> HistoryEntry {
    HistoryEntry::new(id, format!("Entry {id}")).with_continuation_count(continuation_count)
}

fn page(entries: Vec<HistoryEntry>, offset: usize) -> HistoryPathPage {
    HistoryPathPage::new(entries).with_offset(offset)
}

fn fork(entry_id: &str, branch_id: &str) -> HistoryContinuation {
    HistoryContinuation::new(entry_id, format!("Fork {entry_id}"), branch_id)
}

/// Shared nested-deletion vector (g16.063).
///
/// Spine newest-first: e2, e1, e0.
/// Root e1 (cc=3) is open with forks f1/f2, pick f1, run l1a/l1b.
/// Inner l1a (cc=3) has forks n1/n2, pick n1, run n1x — the delete target.
/// Inner l1b is a sibling nested branch; root e0 is a sibling root branch.
fn nested_deletion_tree() -> HistoryCenterContext {
    let f1 = fork("f1", "b-f1");
    let f2 = fork("f2", "b-f2");
    let n1 = fork("n1", "b-n1");
    let n2 = fork("n2", "b-n2");
    let s1 = fork("s1", "b-s1");
    let x1 = fork("x1", "b-x1");
    HistoryCenterContext {
        pages: Some(vec![page(
            vec![entry("e2", 0), entry("e1", 3), entry("e0", 2)],
            0,
        )]),
        open: vec![
            HistoryCenterOpenFork {
                anchor_entry_id: "e1".to_owned(),
                continuations: Some(vec![
                    f1.clone(),
                    fork("e2", "b-e2").with_preferred(true),
                    f2,
                ]),
                pick: Some(f1),
                chosen: None,
                run_pages: vec![page(vec![entry("l1b", 2), entry("l1a", 3)], 0)],
                inner: vec![
                    HistoryCenterOpenFork {
                        anchor_entry_id: "l1a".to_owned(),
                        continuations: Some(vec![
                            n1.clone(),
                            fork("l1b", "b-l1b").with_preferred(true),
                            n2,
                        ]),
                        pick: Some(n1),
                        chosen: None,
                        run_pages: vec![page(vec![entry("n1x", 0)], 0)],
                        inner: Vec::new(),
                    },
                    HistoryCenterOpenFork {
                        anchor_entry_id: "l1b".to_owned(),
                        continuations: Some(vec![s1.clone()]),
                        pick: None,
                        chosen: Some(s1),
                        run_pages: vec![page(vec![entry("s1x", 0)], 0)],
                        inner: Vec::new(),
                    },
                ],
            },
            HistoryCenterOpenFork {
                anchor_entry_id: "e0".to_owned(),
                continuations: Some(vec![x1.clone(), fork("e1", "b-e1").with_preferred(true)]),
                pick: None,
                chosen: Some(x1),
                run_pages: vec![page(vec![entry("x1x", 0)], 0)],
                inner: Vec::new(),
            },
        ],
        ..HistoryCenterContext::default()
    }
}

fn entry_present(rows: &[HistoryCenterRow], id: &str) -> bool {
    rows.iter()
        .any(|row| matches!(row, HistoryCenterRow::Entry { entry, .. } if entry.id == id))
}

fn open_context(pages: Vec<HistoryPathPage>) -> HistoryCenterContext {
    HistoryCenterContext {
        pages: Some(pages),
        ..HistoryCenterContext::default()
    }
}

fn row_ids(rows: &[HistoryCenterRow]) -> Vec<(HistoryCenterRowKind, String, usize)> {
    rows.iter()
        .map(|row| {
            let id = row.id();
            (id.kind, id.entry_id, row.depth())
        })
        .collect()
}

/// Pages arrive newest-first and display oldest-first. Joining in fetch
/// order is the paging trap: the later-fetched (older) page has to render
/// before the first page, or history reads backwards.
#[test]
fn pages_join_into_one_oldest_first_timeline() {
    let rows = history_center_visible_rows(
        Some(&[
            page(vec![entry("e4", 0), entry("e3", 1)], 0),
            page(vec![entry("e2", 1), entry("e1", 1)], 2),
        ]),
        &[],
    );
    assert_eq!(
        row_ids(&rows)
            .into_iter()
            .map(|(_, id, _)| id)
            .collect::<Vec<_>>(),
        ["e1", "e2", "e3", "e4"],
    );
}

/// An overlapping seam repeats an entry across two pages. It renders once:
/// an id names exactly one immutable graph node.
#[test]
fn an_overlapping_page_seam_renders_each_entry_once() {
    let rows = history_center_visible_rows(
        Some(&[
            page(vec![entry("e3", 1), entry("e2", 1)], 0),
            page(vec![entry("e2", 1), entry("e1", 1)], 1),
        ]),
        &[],
    );
    assert_eq!(
        row_ids(&rows)
            .into_iter()
            .map(|(_, id, _)| id)
            .collect::<Vec<_>>(),
        ["e1", "e2", "e3"],
    );
}

/// A run's terminal entry has no children at all, so the unsaturated form
/// would yield -1.
#[test]
fn a_terminal_entry_has_no_forks() {
    assert_eq!(history_center_fork_count(0), 0);
    assert_eq!(history_center_fork_count(1), 0);
    assert_eq!(history_center_fork_count(3), 2);
}

/// The continuations page returns the child already on the list. It is
/// filtered by id, never by position.
#[test]
fn the_child_already_on_the_list_is_filtered_by_id() {
    let run = vec![entry("e1", 3), entry("e2", 0)];
    let forks = history_center_forks_at(
        Some(&[fork("e2", "main"), fork("f1", "wide"), fork("f2", "duck")]),
        &run,
        0,
    );
    assert_eq!(
        forks
            .iter()
            .map(|f| f.entry_id.as_str())
            .collect::<Vec<_>>(),
        ["f1", "f2"],
    );
}

/// When paging truncated the successor away, the preferred flag names the
/// same record: a run follows preferred children.
#[test]
fn a_truncated_successor_is_recognised_by_preference() {
    let run = vec![entry("e1", 3)];
    let forks = history_center_forks_at(
        Some(&[fork("e2", "main").with_preferred(true), fork("f1", "wide")]),
        &run,
        0,
    );
    assert_eq!(
        forks
            .iter()
            .map(|f| f.entry_id.as_str())
            .collect::<Vec<_>>(),
        ["f1"],
    );
}

/// Disclosure asks the host and renders a placeholder; it never loads
/// speculatively and never leaves a gap.
#[test]
fn disclosure_requests_continuations_and_holds_a_place() {
    let context = open_context(vec![page(vec![entry("e2", 3), entry("e1", 1)], 0)]);
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    assert_eq!(
        result.effects,
        [HistoryCenterEffect::LoadContinuations {
            entry_id: "e2".to_owned()
        }],
    );
    let rows = history_center_visible_rows(result.context.pages.as_deref(), &result.context.open);
    assert_eq!(
        row_ids(&rows),
        [
            (HistoryCenterRowKind::Entry, "e1".to_owned(), 0),
            (HistoryCenterRowKind::Entry, "e2".to_owned(), 0),
            (HistoryCenterRowKind::Picker, "e2".to_owned(), 1),
        ],
    );
}

/// More than one fork selects the current one — preferred, else first in
/// supplied order — and previews its run.
#[test]
fn several_forks_select_the_current_one_and_preview_it() {
    // e3 is e2's successor on the spine, so it is the continuation the
    // derivation filters out; the picker offers the other two.
    let context = open_context(vec![page(
        vec![entry("e3", 0), entry("e2", 3), entry("e1", 1)],
        0,
    )]);
    let opened = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    let loaded = history_center_transition(
        opened.state,
        opened.context,
        HistoryCenterEvent::ContinuationsLoaded {
            entry_id: "e2".to_owned(),
            continuations: vec![
                fork("e3", "main").with_preferred(true),
                fork("f1", "wide"),
                fork("f2", "duck"),
            ],
        },
    );
    // None of the offered forks is preferred — the preferred one is the
    // row already on the list — so the first in supplied order shows.
    assert_eq!(
        loaded.effects,
        [HistoryCenterEffect::LoadContinuationRun {
            from_entry_id: "f1".to_owned()
        }],
    );
}

/// One fork leaves nothing to choose between, so it is chosen outright —
/// and the picker still renders, disabled, rather than vanishing.
#[test]
fn a_single_fork_is_chosen_and_still_shows_a_disabled_picker() {
    let context = open_context(vec![page(vec![entry("e2", 2), entry("e1", 1)], 0)]);
    let opened = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    let loaded = history_center_transition(
        opened.state,
        opened.context,
        HistoryCenterEvent::ContinuationsLoaded {
            entry_id: "e2".to_owned(),
            continuations: vec![fork("g1", "only")],
        },
    );
    assert_eq!(
        loaded.effects,
        [HistoryCenterEffect::LoadContinuationRun {
            from_entry_id: "g1".to_owned()
        }],
    );
    let rows = history_center_visible_rows(loaded.context.pages.as_deref(), &loaded.context.open);
    let picker = rows
        .iter()
        .find(|row| matches!(row, HistoryCenterRow::Picker { .. }))
        .expect("the picker persists for as long as the level is open");
    assert!(matches!(
        picker,
        HistoryCenterRow::Picker {
            is_disabled: true,
            ..
        }
    ));
}

/// A run row reports its own branch and its own entry — never the anchor,
/// never the branch's divergence entry.
#[test]
fn a_run_row_navigates_on_its_own_branch() {
    let context = open_context(vec![page(vec![entry("e2", 2), entry("e1", 1)], 0)]);
    let opened = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    let loaded = history_center_transition(
        opened.state,
        opened.context,
        HistoryCenterEvent::ContinuationsLoaded {
            entry_id: "e2".to_owned(),
            continuations: vec![fork("f1", "branch-wide")],
        },
    );
    let ran = history_center_transition(
        loaded.state,
        loaded.context,
        HistoryCenterEvent::RunLoaded {
            from_entry_id: "f1".to_owned(),
            pages: vec![page(vec![entry("f1b", 0), entry("f1", 1)], 0)],
        },
    );
    let activated = history_center_transition(
        ran.state,
        ran.context,
        HistoryCenterEvent::ActivateRow(Some(HistoryCenterRowId::new(
            HistoryCenterRowKind::Entry,
            "f1b",
        ))),
    );
    assert_eq!(
        activated.effects,
        [HistoryCenterEffect::EmitNavigateEntry {
            branch_id: Some("branch-wide".to_owned()),
            entry_id: "f1b".to_owned(),
        }],
    );
}

/// The spine reports no branch: the host knows its own.
#[test]
fn a_spine_row_reports_no_branch() {
    let context = open_context(vec![page(vec![entry("e2", 1), entry("e1", 1)], 0)]);
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::ActivateRow(Some(HistoryCenterRowId::new(
            HistoryCenterRowKind::Entry,
            "e1",
        ))),
    );
    assert_eq!(
        result.effects,
        [HistoryCenterEffect::EmitNavigateEntry {
            branch_id: None,
            entry_id: "e1".to_owned(),
        }],
    );
}

/// Closing a level drops its whole subtree; nothing survives to be
/// restored on reopen.
#[test]
fn closing_a_level_drops_its_subtree() {
    let context = open_context(vec![page(vec![entry("e2", 3), entry("e1", 1)], 0)]);
    let opened = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    let closed = history_center_transition(
        opened.state,
        opened.context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    assert!(closed.context.open.is_empty());
    assert!(closed.effects.is_empty());
}

/// A level whose shown fork now sits on the spine never splices its cached
/// run — that would render the same entries twice. It keeps its anchor
/// open, drops its data and re-requests exactly once.
#[test]
fn a_stale_level_re_requests_once_and_never_duplicates_a_row() {
    let level = HistoryCenterOpenFork {
        anchor_entry_id: "e2".to_owned(),
        continuations: Some(vec![fork("f1", "wide")]),
        pick: Some(fork("f1", "wide")),
        chosen: None,
        run_pages: vec![page(vec![entry("f1", 0)], 0)],
        inner: Vec::new(),
    };
    // The host navigated into the fork: f1 is on the root spine now.
    let context = HistoryCenterContext {
        pages: Some(vec![page(
            vec![entry("f1", 0), entry("e2", 3), entry("e1", 1)],
            0,
        )]),
        open: vec![level],
        ..HistoryCenterContext::default()
    };
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::PagesChanged,
    );
    assert_eq!(
        result.effects,
        [HistoryCenterEffect::LoadContinuations {
            entry_id: "e2".to_owned()
        }],
    );
    let rows = history_center_visible_rows(result.context.pages.as_deref(), &result.context.open);
    let f1_rows = rows
        .iter()
        .filter(|row| matches!(row, HistoryCenterRow::Entry { entry, .. } if entry.id == "f1"))
        .count();
    assert_eq!(f1_rows, 1, "the run must not be spliced under its anchor");

    // Idempotent: once dropped, the level has no shown fork to find.
    let again = history_center_transition(
        result.state,
        result.context,
        HistoryCenterEvent::PagesChanged,
    );
    assert!(again.effects.is_empty());
}

/// Checkout commits the displayed fork and clears the anchor's disclosure;
/// Poodle does not build the new root.
#[test]
fn checkout_commits_the_shown_fork_and_clears_the_level() {
    let context = HistoryCenterContext {
        pages: Some(vec![page(vec![entry("e2", 3), entry("e1", 1)], 0)]),
        open: vec![HistoryCenterOpenFork {
            anchor_entry_id: "e2".to_owned(),
            continuations: Some(vec![fork("f1", "wide"), fork("f2", "duck")]),
            pick: Some(fork("f2", "duck")),
            chosen: None,
            run_pages: Vec::new(),
            inner: Vec::new(),
        }],
        ..HistoryCenterContext::default()
    };
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Confirm {
            anchor_entry_id: "e2".to_owned(),
        },
    );
    assert_eq!(
        result.effects,
        [HistoryCenterEffect::CheckoutContinuation {
            entry_id: "f2".to_owned()
        }],
    );
    assert!(result.context.open.is_empty());
}

#[test]
fn a_nested_pick_stays_visible_and_checkout_targets_its_anchor() {
    let picked = history_center_transition(
        HistoryCenterState::Open,
        nested_deletion_tree(),
        HistoryCenterEvent::PickContinuation {
            entry_id: "n2".to_owned(),
        },
    );
    assert_eq!(
        picked.effects,
        [HistoryCenterEffect::LoadContinuationRun {
            from_entry_id: "n2".to_owned(),
        }],
    );

    let loaded = history_center_transition(
        picked.state,
        picked.context,
        HistoryCenterEvent::RunLoaded {
            from_entry_id: "n2".to_owned(),
            pages: vec![page(vec![entry("n2", 0)], 0)],
        },
    );
    let rows = history_center_visible_rows(loaded.context.pages.as_deref(), &loaded.context.open);
    assert!(entry_present(&rows, "l1a"));
    assert!(entry_present(&rows, "n2"));
    assert!(entry_present(&rows, "s1x"));

    let missing = history_center_transition(
        loaded.state,
        loaded.context,
        HistoryCenterEvent::Confirm {
            anchor_entry_id: "e2".to_owned(),
        },
    );
    assert!(missing.effects.is_empty());

    let confirmed = history_center_transition(
        missing.state,
        missing.context,
        HistoryCenterEvent::Confirm {
            anchor_entry_id: "l1a".to_owned(),
        },
    );
    assert_eq!(
        confirmed.effects,
        [HistoryCenterEffect::CheckoutContinuation {
            entry_id: "n2".to_owned(),
        }],
    );
    let rows =
        history_center_visible_rows(confirmed.context.pages.as_deref(), &confirmed.context.open);
    assert!(entry_present(&rows, "l1a"));
    assert!(entry_present(&rows, "s1x"));
    assert!(!entry_present(&rows, "n2"));
}

#[test]
fn picking_at_the_parent_clears_the_nested_tentative_pick() {
    let picked = history_center_transition(
        HistoryCenterState::Open,
        nested_deletion_tree(),
        HistoryCenterEvent::PickContinuation {
            entry_id: "f1".to_owned(),
        },
    );
    assert!(
        picked.effects.is_empty(),
        "the parent run is already loaded"
    );
    let confirmed = history_center_transition(
        picked.state,
        picked.context,
        HistoryCenterEvent::Confirm {
            anchor_entry_id: "l1a".to_owned(),
        },
    );
    assert!(
        confirmed.effects.is_empty(),
        "the nested picker has no selection"
    );
    let rows =
        history_center_visible_rows(confirmed.context.pages.as_deref(), &confirmed.context.open);
    assert!(rows.iter().any(|row| matches!(
        row,
        HistoryCenterRow::Picker { anchor_entry_id, picked_entry_id: None, .. }
            if anchor_entry_id == "l1a"
    )));
    assert!(entry_present(&rows, "s1x"));
}

#[test]
fn delete_invalidates_the_offered_fork_and_reloads_its_anchor() {
    let context = HistoryCenterContext {
        pages: Some(vec![page(vec![entry("e2", 3), entry("e1", 1)], 0)]),
        open: vec![HistoryCenterOpenFork {
            anchor_entry_id: "e2".to_owned(),
            continuations: Some(vec![fork("f1", "wide"), fork("f2", "duck")]),
            pick: Some(fork("f2", "duck")),
            chosen: None,
            run_pages: vec![page(vec![entry("f2", 1)], 0)],
            inner: vec![HistoryCenterOpenFork::opening("f2")],
        }],
        ..HistoryCenterContext::default()
    };
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::DeleteContinuation {
            entry_id: "f2".to_owned(),
        },
    );

    assert_eq!(
        result.effects,
        [
            HistoryCenterEffect::DeleteContinuation {
                entry_id: "f2".to_owned(),
            },
            HistoryCenterEffect::LoadContinuations {
                entry_id: "e2".to_owned(),
            },
        ],
    );
    let level = &result.context.open[0];
    assert_eq!(level.anchor_entry_id, "e2");
    assert!(level.continuations.is_none());
    assert!(level.pick.is_none());
    assert!(level.chosen.is_none());
    assert!(level.run_pages.is_empty());
    assert!(level.inner.is_empty());
}

#[test]
fn delete_invalidates_a_nested_fork_in_place_and_keeps_siblings() {
    let context = nested_deletion_tree();
    let sibling_root = find_level(&context.open, "e0")
        .expect("root sibling")
        .clone();
    let sibling_inner = find_level(&context.open, "l1b")
        .expect("inner sibling")
        .clone();
    let root = find_level(&context.open, "e1").expect("root").clone();
    assert!(entry_present(
        &history_center_visible_rows(context.pages.as_deref(), &context.open),
        "n1x",
    ));

    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::DeleteContinuation {
            entry_id: "n1".to_owned(),
        },
    );

    assert_eq!(
        result.effects,
        [
            HistoryCenterEffect::DeleteContinuation {
                entry_id: "n1".to_owned(),
            },
            HistoryCenterEffect::LoadContinuations {
                entry_id: "l1a".to_owned(),
            },
        ],
    );
    assert!(
        result
            .context
            .open
            .iter()
            .all(|level| level.anchor_entry_id != "l1a"),
        "nested invalidation must not become a root key",
    );
    assert_eq!(find_level(&result.context.open, "e0"), Some(&sibling_root));
    let next_root = find_level(&result.context.open, "e1").expect("root retained");
    assert_eq!(next_root.continuations, root.continuations);
    assert_eq!(next_root.pick, root.pick);
    assert_eq!(next_root.run_pages, root.run_pages);
    assert_eq!(
        find_level(&result.context.open, "l1b"),
        Some(&sibling_inner)
    );

    let nested = find_level(&result.context.open, "l1a").expect("nested level stays");
    assert!(nested.continuations.is_none());
    assert!(nested.pick.is_none());
    assert!(nested.chosen.is_none());
    assert!(nested.run_pages.is_empty());
    assert!(nested.inner.is_empty());

    let rows = history_center_visible_rows(result.context.pages.as_deref(), &result.context.open);
    assert!(!entry_present(&rows, "n1x"));
    assert!(entry_present(&rows, "s1x"));
    assert!(entry_present(&rows, "x1x"));
}

#[test]
fn delete_is_inert_for_an_unoffered_fork_and_while_closed() {
    let context = HistoryCenterContext {
        pages: Some(vec![page(vec![entry("e2", 2), entry("e1", 1)], 0)]),
        open: vec![HistoryCenterOpenFork {
            anchor_entry_id: "e2".to_owned(),
            continuations: Some(vec![fork("f1", "wide")]),
            chosen: Some(fork("f1", "wide")),
            ..HistoryCenterOpenFork::default()
        }],
        ..HistoryCenterContext::default()
    };

    let unknown = history_center_transition(
        HistoryCenterState::Open,
        context.clone(),
        HistoryCenterEvent::DeleteContinuation {
            entry_id: "ghost".to_owned(),
        },
    );
    assert!(unknown.effects.is_empty());
    assert_eq!(unknown.context, context);

    let closed = history_center_transition(
        HistoryCenterState::Closed,
        context.clone(),
        HistoryCenterEvent::DeleteContinuation {
            entry_id: "f1".to_owned(),
        },
    );
    assert!(closed.effects.is_empty());
    assert_eq!(closed.context, context);
}

/// Focus is the row, not an index, so it survives a shape change under it.
#[test]
fn focus_survives_a_disclosure_toggle() {
    let context = HistoryCenterContext {
        focus_row: Some(HistoryCenterRowId::new(HistoryCenterRowKind::Entry, "e1")),
        ..open_context(vec![page(vec![entry("e2", 3), entry("e1", 1)], 0)])
    };
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    assert_eq!(
        result.context.focus_row,
        Some(HistoryCenterRowId::new(HistoryCenterRowKind::Entry, "e1")),
    );
}

/// Roving focus wraps, and a picker row is a focus stop that navigates
/// nowhere.
#[test]
fn focus_wraps_and_a_picker_row_navigates_nowhere() {
    let context = open_context(vec![page(vec![entry("e2", 1), entry("e1", 1)], 0)]);
    let last = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::FocusMove(HistoryCenterFocusDirection::Last),
    );
    assert_eq!(
        last.context.focus_row,
        Some(HistoryCenterRowId::new(HistoryCenterRowKind::Entry, "e2")),
    );
    let wrapped = history_center_transition(
        last.state,
        last.context,
        HistoryCenterEvent::FocusMove(HistoryCenterFocusDirection::Next),
    );
    assert_eq!(
        wrapped.context.focus_row,
        Some(HistoryCenterRowId::new(HistoryCenterRowKind::Entry, "e1")),
    );

    // A picker row takes focus when activated, and activating it emits nothing.
    let opened = history_center_transition(
        HistoryCenterState::Open,
        open_context(vec![page(vec![entry("e2", 2), entry("e1", 1)], 0)]),
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    let loaded = history_center_transition(
        opened.state,
        opened.context,
        HistoryCenterEvent::ContinuationsLoaded {
            entry_id: "e2".to_owned(),
            continuations: vec![fork("g1", "only")],
        },
    );
    let picker = HistoryCenterRowId::new(HistoryCenterRowKind::Picker, "e2");
    let activated = history_center_transition(
        loaded.state,
        loaded.context,
        HistoryCenterEvent::ActivateRow(Some(picker.clone())),
    );
    assert_eq!(activated.context.focus_row, Some(picker));
    assert!(activated.effects.is_empty());
}

/// Absence is the signal: no pages means no rows and every row event is
/// inert, rather than an empty list pretending to be a history.
#[test]
fn without_pages_every_row_event_is_inert() {
    let context = HistoryCenterContext::default();
    let result = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::Disclose {
            entry_id: "e2".to_owned(),
        },
    );
    assert!(result.effects.is_empty());
    assert!(history_center_visible_rows(None, &[]).is_empty());
}

/// Closing drops the disclosure tree and the focus with it.
#[test]
fn closing_the_popover_caches_nothing() {
    let context = HistoryCenterContext {
        open: vec![HistoryCenterOpenFork::opening("e2")],
        focus_row: Some(HistoryCenterRowId::new(HistoryCenterRowKind::Entry, "e1")),
        ..open_context(vec![page(vec![entry("e2", 3), entry("e1", 1)], 0)])
    };
    let result =
        history_center_transition(HistoryCenterState::Open, context, HistoryCenterEvent::Close);
    assert_eq!(result.state, HistoryCenterState::Closed);
    assert!(result.context.open.is_empty());
    assert_eq!(result.context.focus_row, None);
    assert_eq!(
        result.effects,
        [HistoryCenterEffect::EmitOpenChange {
            state: HistoryCenterState::Closed,
        }],
    );
}

/// Depth is a number the renderer uses, and it is never saturated.
#[test]
fn depth_nests_without_a_cap() {
    let inner = HistoryCenterOpenFork {
        anchor_entry_id: "f1b".to_owned(),
        continuations: Some(vec![fork("f1b1", "tame")]),
        pick: None,
        chosen: Some(fork("f1b1", "tame")),
        run_pages: vec![page(vec![entry("f1b1", 0)], 0)],
        inner: Vec::new(),
    };
    let outer = HistoryCenterOpenFork {
        anchor_entry_id: "e2".to_owned(),
        continuations: Some(vec![fork("f1", "wide")]),
        pick: None,
        chosen: Some(fork("f1", "wide")),
        run_pages: vec![page(vec![entry("f1b", 2), entry("f1", 1)], 0)],
        inner: vec![inner],
    };
    let rows = history_center_visible_rows(
        Some(&[page(vec![entry("e2", 2), entry("e1", 1)], 0)]),
        &[outer],
    );
    // Each disclosure adds exactly one level, and nothing saturates: the
    // anchor's run sits one below the anchor, and the run's own fork one
    // below that.
    let depth_of = |id: &str| {
        rows.iter()
            .find(|row| matches!(row, HistoryCenterRow::Entry { entry, .. } if entry.id == id))
            .expect("the run renders")
            .depth()
    };
    assert_eq!(depth_of("e2"), 0);
    assert_eq!(depth_of("f1b"), 1);
    assert_eq!(depth_of("f1b1"), 2);
}

/// The exact contract table (`docs/contracts/components/history-center.md`
/// §"Rejection handling"). The proofs below read this list, so dropping a
/// category or pointing two codes at one message fails here.
const REJECTION_COPY: [(HistoryCenterRejectionCode, &str); 5] = [
    (
        HistoryCenterRejectionCode::AlreadyAtTarget,
        "Already at the requested target",
    ),
    (
        HistoryCenterRejectionCode::UnknownEntry,
        "Entry does not exist",
    ),
    (
        HistoryCenterRejectionCode::StaleHistory,
        "History changed; this entry was not deleted",
    ),
    (
        HistoryCenterRejectionCode::ProtectedEntry,
        "This history entry is protected",
    ),
    (
        HistoryCenterRejectionCode::DeletionUnavailable,
        "History deletion is unavailable",
    ),
];

/// Five meanings, five messages. The papercut this replaced reported a
/// stale revision, a protected entry, and an unavailable deletion all as
/// "Entry does not exist".
#[test]
fn every_rejection_code_owns_its_own_exact_copy() {
    let mut messages: Vec<&str> = Vec::new();
    for (code, expected) in REJECTION_COPY {
        let actual = history_center_rejection_message(code);
        assert_eq!(actual, expected, "{code:?} must carry its own copy");
        messages.push(actual);
    }
    let distinct = messages.len();
    messages.sort_unstable();
    messages.dedup();
    assert_eq!(messages.len(), distinct, "no two codes may share copy");

    let unknown = history_center_rejection_message(HistoryCenterRejectionCode::UnknownEntry);
    for code in [
        HistoryCenterRejectionCode::StaleHistory,
        HistoryCenterRejectionCode::ProtectedEntry,
        HistoryCenterRejectionCode::DeletionUnavailable,
    ] {
        assert_ne!(
            history_center_rejection_message(code),
            unknown,
            "{code:?} is a refused deletion, not a missing entry",
        );
    }
}

/// Display, replacement, idempotence and dismissal are unchanged by the
/// three added categories.
///
/// "Repeats inertly" is asserted through what the result actually exposes:
/// a repeat leaves the displayed message exactly as it was and emits no
/// effect. The guard's short-circuit — returning the very context it was
/// handed rather than rebuilding an equal one — is load-bearing for the
/// web adapters' write-back skip, but a moved `HistoryCenterContext` has
/// no identity to compare here, so this proof claims the observable
/// behaviour (no stacking, no second effect) rather than the mechanism.
#[test]
fn show_rejection_displays_replaces_and_repeats_inertly() {
    let mut context = HistoryCenterContext::default();
    for (code, expected) in REJECTION_COPY {
        let shown = history_center_transition(
            HistoryCenterState::Open,
            context.clone(),
            HistoryCenterEvent::ShowRejection(code),
        );
        assert_eq!(shown.context.rejection, Some(code));
        assert_eq!(
            shown
                .context
                .rejection
                .map(history_center_rejection_message),
            Some(expected)
        );
        assert!(shown.effects.is_empty());

        let again = history_center_transition(
            HistoryCenterState::Open,
            shown.context.clone(),
            HistoryCenterEvent::ShowRejection(code),
        );
        assert_eq!(again.context, shown.context, "the same code is a no-op");
        assert!(again.effects.is_empty());

        // The next code replaces this notice rather than stacking it.
        context = shown.context;
    }
    assert_eq!(
        context.rejection,
        Some(HistoryCenterRejectionCode::DeletionUnavailable),
    );

    let cleared = history_center_transition(
        HistoryCenterState::Open,
        context,
        HistoryCenterEvent::DismissRejection,
    );
    assert_eq!(cleared.context.rejection, None);
    let inert = history_center_transition(
        HistoryCenterState::Open,
        HistoryCenterContext::default(),
        HistoryCenterEvent::DismissRejection,
    );
    assert!(inert.effects.is_empty());
    assert_eq!(inert.context, HistoryCenterContext::default());
}
