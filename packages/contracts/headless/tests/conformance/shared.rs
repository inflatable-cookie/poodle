//! Counterpart to core's contract-conformance test. Each group runs in the
//! existing headless conformance target.

#[path = "audio.rs"]
mod audio;
#[path = "fixtures.rs"]
mod fixtures;
#[path = "update.rs"]
mod update;

use poodle_headless::{
    file_upload::validate_upload_file, history_center::*, licence::*, popover::*, tabs::*,
};
use serde_json::{json, Value};

use fixtures::{cases, steps, Fixture};

fn behavior(group: &str, run: impl Fn(Fixture<'_>)) {
    cases(
        include_str!("../../vectors/behavior.json"),
        "behavior",
        &[
            "historyCenter",
            "popover",
            "fileUpload",
            "pinnedTabs",
            "licence",
        ],
        group,
        "name",
        run,
    );
}

fn history_event(event: &Fixture<'_>) -> HistoryCenterEvent {
    match event.get("type").string() {
        "OPEN" => {
            event.shape(&["type"]);
            HistoryCenterEvent::Open
        }
        "CLOSE" => {
            event.shape(&["type"]);
            HistoryCenterEvent::Close
        }
        "DISCLOSE" => HistoryCenterEvent::Disclose {
            entry_id: event
                .shape(&["type", "entryId"])
                .get("entryId")
                .string()
                .to_owned(),
        },
        "FOCUS_MOVE" => HistoryCenterEvent::FocusMove(
            event
                .shape(&["type", "direction"])
                .get("direction")
                .parse(&[
                    ("next", HistoryCenterFocusDirection::Next),
                    ("prev", HistoryCenterFocusDirection::Prev),
                    ("first", HistoryCenterFocusDirection::First),
                    ("last", HistoryCenterFocusDirection::Last),
                ]),
        ),
        kind => event.fail(&format!("unknown history event {kind:?}")),
    }
}

fn row_kind(kind: HistoryCenterRowKind) -> &'static str {
    match kind {
        HistoryCenterRowKind::Entry => "entry",
        HistoryCenterRowKind::Picker => "picker",
        HistoryCenterRowKind::NotYetLoaded => "not-yet-loaded",
    }
}

fn row_id(row: &HistoryCenterRowId) -> Value {
    json!({ "kind": row_kind(row.kind), "entryId": row.entry_id })
}

fn history_effect(effect: &HistoryCenterEffect) -> Value {
    match effect {
        HistoryCenterEffect::EmitOpenChange { state } => {
            json!({ "type": "emitOpenChange", "open": *state == HistoryCenterState::Open })
        }
        HistoryCenterEffect::FocusRow { row } => json!({ "type": "focusRow", "row": row_id(row) }),
        HistoryCenterEffect::LoadContinuations { entry_id } => {
            json!({ "type": "loadContinuations", "entryId": entry_id })
        }
        other => json!(format!("{other:?}")),
    }
}

#[test]
fn history_center_vectors() {
    behavior("historyCenter", |row| {
        row.shape(&["name", "pages", "steps"]);
        let pages = row
            .get("pages")
            .array()
            .iter()
            .map(|page| {
                page.shape(&["offset", "entries"]);
                let entries = page
                    .get("entries")
                    .array()
                    .iter()
                    .map(|entry| {
                        let id = entry.shape(&["id", "continuationCount"]).get("id").string();
                        HistoryEntry::new(id, id)
                            .with_continuation_count(entry.get("continuationCount").index())
                    })
                    .collect();
                HistoryPathPage::new(entries).with_offset(page.get("offset").index())
            })
            .collect();
        let mut context = HistoryCenterContext {
            pages: Some(pages),
            ..Default::default()
        };
        let mut state = HistoryCenterState::Closed;
        for step in steps(&row) {
            let next = history_center_transition(state, context, history_event(&step.get("event")));
            context = next.context;
            state = next.state;
            let rows: Vec<_> = history_center_visible_rows(context.pages.as_deref(), &context.open)
                .iter().map(|visible| {
                    let depth = visible.depth();
                    let id = visible.id();
                    let kind = row_kind(id.kind);
                    match visible {
                        HistoryCenterRow::Entry { parent_entry_id, fork_count, .. } => json!({
                            "kind": kind, "entryId": id.entry_id, "depth": depth,
                            "parentEntryId": parent_entry_id, "forkCount": fork_count,
                        }),
                        HistoryCenterRow::Picker { parent_entry_id, .. }
                        | HistoryCenterRow::NotYetLoaded { parent_entry_id, .. } => json!({
                            "kind": kind, "entryId": id.entry_id, "depth": depth, "parentEntryId": parent_entry_id,
                        }),
                    }
                }).collect();
            step.assert_eq("expect", json!({
                "state": match state { HistoryCenterState::Closed => "closed", HistoryCenterState::Open => "open" },
                "focus": context.focus_row.as_ref().map(row_id), "rows": rows,
                "effects": next.effects.iter().map(history_effect).collect::<Vec<_>>(),
            }));
        }
    });
}

fn focus_name(strategy: PopoverInitialFocus) -> &'static str {
    match strategy {
        PopoverInitialFocus::FirstFocusable => "first-focusable",
        PopoverInitialFocus::Content => "content",
        PopoverInitialFocus::None => "none",
    }
}

#[test]
fn popover_vectors() {
    behavior("popover", |row| {
        row.shape(&[
            "name",
            "state",
            "disabled",
            "dismissOnOutsideInteract",
            "initialFocus",
            "event",
            "expect",
        ]);
        let (state, effects) = popover_transition(
            row.get("state").parse(&[
                ("closed", PopoverState::Closed),
                ("open", PopoverState::Open),
            ]),
            PopoverContext {
                disabled: row.get("disabled").bool(),
                dismiss_on_outside_interact: row.get("dismissOnOutsideInteract").bool(),
                initial_focus: row.get("initialFocus").parse(&[
                    ("first-focusable", PopoverInitialFocus::FirstFocusable),
                    ("content", PopoverInitialFocus::Content),
                    ("none", PopoverInitialFocus::None),
                ]),
            },
            row.get("event").parse(&[
                ("TOGGLE", PopoverEvent::Toggle),
                ("OPEN", PopoverEvent::Open),
                ("CLOSE", PopoverEvent::Close),
                ("ESCAPE", PopoverEvent::Escape),
                ("OUTSIDE_INTERACT", PopoverEvent::OutsideInteract),
            ]),
        );
        let effects: Vec<_> = effects
            .into_iter()
            .map(|effect| match effect {
                PopoverEffect::EmitOpenChange { open } => {
                    json!({ "type": "emitOpenChange", "open": open })
                }
                PopoverEffect::FocusOnOpen { strategy } => {
                    json!({ "type": "focusOnOpen", "strategy": focus_name(strategy) })
                }
                PopoverEffect::RestoreTriggerFocus => json!({ "type": "restoreTriggerFocus" }),
            })
            .collect();
        row.assert_eq("expect", json!({
            "state": match state { PopoverState::Closed => "closed", PopoverState::Open => "open" },
            "effects": effects,
        }));
    });
}

#[test]
fn file_upload_vectors() {
    behavior("fileUpload", |row| {
        row.shape(&[
            "name",
            "fileName",
            "mediaType",
            "bytes",
            "maxSize",
            "accept",
            "expect",
        ]);
        let error = validate_upload_file(
            row.get("fileName").string(),
            Some(row.get("mediaType").string()),
            row.get("bytes").count(),
            Some(row.get("maxSize").count()),
            Some(row.get("accept").string()),
        )
        .err()
        .map(|error| error.to_string());
        row.assert_eq("expect", json!(error));
    });
}

#[test]
fn pinned_tabs_vectors() {
    behavior("pinnedTabs", |row| {
        row.shape(&["name", "items", "fromIndex", "toIndex", "expect"]);
        let items = row
            .get("items")
            .array()
            .iter()
            .map(|item| {
                item.shape(&["value", "pinned"]);
                TabsItem {
                    value: item.get("value").string().to_owned(),
                    disabled: false,
                    closable: false,
                    pinned: item.get("pinned").nullable(|pin| {
                        pin.parse(&[("start", TabPin::Start), ("end", TabPin::End)])
                    }),
                }
            })
            .collect();
        let from_index = row.get("fromIndex").index();
        let (context, effects) = tabs_transition(
            TabsContext {
                items,
                value: Some("edit".to_owned()),
                focus_index: from_index,
                activation_mode: ActivationMode::Manual,
                reorderable: true,
            },
            TabsEvent::Reorder {
                from_index,
                to_index: row.get("toIndex").index(),
            },
        );
        let effects: Vec<_> = effects
            .into_iter()
            .map(|effect| match effect {
                TabsEffect::FocusTab { index } => json!({ "type": "focusTab", "index": index }),
                TabsEffect::EmitReorder { order } => {
                    json!({ "type": "emitReorder", "order": order })
                }
                TabsEffect::EmitClose { value } => json!({ "type": "emitClose", "value": value }),
                TabsEffect::EmitValueChange { value } => {
                    json!({ "type": "emitValueChange", "value": value })
                }
            })
            .collect();
        row.assert_eq(
            "expect",
            json!({
                "order": context.items.iter().map(|item| &item.value).collect::<Vec<_>>(),
                "value": context.value, "focusIndex": context.focus_index, "effects": effects,
            }),
        );
    });
}

fn usability(input: &Fixture<'_>) -> LicenceUsability {
    match input.get("state").string() {
        "active" => {
            input.shape(&["state"]);
            LicenceUsability::Active
        }
        "clockRefused" => {
            input.shape(&["state"]);
            LicenceUsability::ClockRefused
        }
        "inGrace" => LicenceUsability::InGrace {
            until: input.shape(&["state", "until"]).get("until").integer(),
        },
        "useWindowExpired" => LicenceUsability::UseWindowExpired {
            at: input.shape(&["state", "at"]).get("at").integer(),
        },
        "leaseLapsed" => LicenceUsability::LeaseLapsed {
            at: input.shape(&["state", "at"]).get("at").integer(),
        },
        state => input.fail(&format!("unknown licence state {state:?}")),
    }
}

#[test]
fn licence_vectors() {
    behavior("licence", |row| {
        row.shape(&[
            "name",
            "usability",
            "trustBasis",
            "useUntil",
            "updateUntil",
            "usable",
            "attention",
            "expect",
        ]);
        let trust = row.get("trustBasis");
        let trust_basis = match trust.get("kind").string() {
            "offlineSignature" => {
                trust.shape(&["kind"]);
                LicenceTrustBasis::OfflineSignature
            }
            "remoteAssertion" => LicenceTrustBasis::RemoteAssertion {
                checked: trust.shape(&["kind", "checked"]).get("checked").integer(),
            },
            kind => trust.fail(&format!("unknown trust basis {kind:?}")),
        };
        let view = licence_status_view(LicenceStatusInput {
            usability: usability(&row.get("usability")),
            trust_basis,
            use_until: row.get("useUntil").nullable(Fixture::integer),
            update_until: row.get("updateUntil").nullable(Fixture::integer),
            usable: row.get("usable").bool(),
            attention: row.get("attention").parse(&[
                ("none", LicenceAttention::None),
                ("informational", LicenceAttention::Informational),
                ("actionable", LicenceAttention::Actionable),
            ]),
        });
        let timed = |timed: &LicenceTimedText| json!({ "text": timed.text, "timestamp": timed.timestamp_ms });
        let coverage: Vec<_> = view.coverage.iter().map(|coverage| json!({
            "id": match coverage.id { LicenceCoverageId::Use => "use", LicenceCoverageId::Update => "update" },
            "term": coverage.term, "text": coverage.text, "timestamp": coverage.timestamp_ms,
            "futurePrefix": coverage.future_prefix, "pastPrefix": coverage.past_prefix,
        })).collect();
        row.assert_eq("expect", json!({
            "state": view.state,
            "title": view.title,
            "body": timed(&view.body),
            "detail": view.detail.as_ref().map(timed),
            "indicator": match view.indicator {
                LicenceStatusIndicator::Neutral => "neutral", LicenceStatusIndicator::Success => "success",
                LicenceStatusIndicator::Warning => "warning", LicenceStatusIndicator::Danger => "danger",
            },
            "tone": match view.tone {
                LicenceStatusTone::Neutral => "neutral", LicenceStatusTone::Info => "info",
                LicenceStatusTone::Warning => "warning", LicenceStatusTone::Danger => "danger",
            },
            "attention": match view.attention {
                LicenceAttention::None => "none", LicenceAttention::Informational => "informational",
                LicenceAttention::Actionable => "actionable",
            },
            "usable": view.usable,
            "coverage": coverage,
            "trust": { "term": view.trust.term, "text": view.trust.text, "timestamp": view.trust.timestamp_ms },
        }));
    });
}
