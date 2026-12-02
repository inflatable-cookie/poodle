use poodle_headless::audio::*;
use serde_json::json;

use super::super::{audio_value_effect_json, drag_state_json};
use super::fixtures::{cases, steps, Fixture};

fn audio(group: &str, run: impl Fn(Fixture<'_>)) {
    cases(
        include_str!("../../vectors/audio.json"),
        "audio",
        &["typeIn", "envelope", "modMatrix", "dragNumber"],
        group,
        "name",
        run,
    );
}

fn assert_scalar_step(
    step: &Fixture<'_>,
    context: &AudioValueContext,
    effects: &[AudioValueEffect],
) {
    step.assert_eq(
        "expect",
        json!({
            "value": context.value,
            "drag": drag_state_json(context.drag),
            "entryOpen": context.entry_open,
            "effects": effects.iter().map(audio_value_effect_json).collect::<Vec<_>>(),
        }),
    );
}

#[test]
fn type_in_vectors() {
    audio("typeIn", |row| {
        row.shape(&["name", "value", "min", "max", "format", "steps"]);
        let mut context = KnobContext {
            base: AudioValueContext {
                value: row.get("value").number(),
                min: row.get("min").number(),
                max: row.get("max").number(),
                format: row.get("format").parse(&[
                    ("db", AudioValueFormat::Db { decimals: 1 }),
                    ("percent", AudioValueFormat::Percent { decimals: 0 }),
                ]),
                ..Default::default()
            },
            ..Default::default()
        };
        for step in steps(&row) {
            let input = step.get("event");
            let event = match input.get("type").string() {
                "ENTRY_OPEN" => {
                    input.shape(&["type"]);
                    AudioValueEvent::EntryOpen
                }
                "ENTRY_COMMIT" => AudioValueEvent::EntryCommit {
                    text: input
                        .shape(&["type", "text"])
                        .get("text")
                        .string()
                        .to_owned(),
                },
                kind => input.fail(&format!("unknown type-in event {kind:?}")),
            };
            let (next, effects) = knob_transition(context, event);
            assert_scalar_step(&step, &next.base, &effects);
            context = next;
        }
    });
}

#[test]
fn envelope_vectors() {
    audio("envelope", |row| {
        row.shape(&["name", "points", "at", "expect"]);
        let points: Vec<_> = row
            .get("points")
            .array()
            .iter()
            .map(|point| {
                point.shape(&["id", "x", "y", "curve"]);
                EnvelopePoint {
                    id: point.get("id").string().to_owned(),
                    x: point.get("x").number(),
                    y: point.get("y").number(),
                    curve: point.get("curve").number(),
                }
            })
            .collect();
        let points =
            normalize_envelope_points(&points).unwrap_or_else(|error| row.fail(&error.to_string()));
        let [from, to] = points.as_slice() else {
            row.fail("expected two envelope points")
        };
        row.assert_eq("expect", json!({
            "points": points.iter().map(|p| json!({ "id": p.id, "x": p.x, "y": p.y, "curve": p.curve })).collect::<Vec<_>>(),
            "sample": envelope_segment_value_at(from, to, row.get("at").number()),
        }));
    });
}

#[test]
fn mod_matrix_vectors() {
    audio("modMatrix", |row| {
        row.shape(&[
            "name",
            "sources",
            "destinations",
            "cell",
            "step",
            "focusRow",
            "focusColumn",
            "expect",
        ]);
        let headers = |key| {
            row.get(key)
                .array()
                .iter()
                .map(|id| {
                    let id = id.string().to_owned();
                    ModMatrixHeader {
                        label: id.clone(),
                        id,
                    }
                })
                .collect()
        };
        let cell = row.get("cell");
        cell.shape(&["sourceId", "destinationId", "amount", "enabled"]);
        let context = ModMatrixContext::try_new(
            headers("sources"),
            headers("destinations"),
            vec![ModMatrixCell {
                source_id: cell.get("sourceId").string().to_owned(),
                destination_id: cell.get("destinationId").string().to_owned(),
                amount: cell.get("amount").number(),
                enabled: cell.get("enabled").bool(),
                parameters: ModMatrixCellParameters {
                    min: -1.0,
                    max: 1.0,
                    step: row.get("step").number(),
                    law: AudioValueLaw::Linear,
                },
            }],
        )
        .unwrap_or_else(|error| row.fail(&error.to_string()));
        let focus_index = |key| {
            let field = row.get(key);
            isize::try_from(field.count())
                .unwrap_or_else(|_| field.fail("focus index out of range"))
        };
        let view = context
            .move_focus(focus_index("focusRow"), focus_index("focusColumn"))
            .toggle()
            .nudge(1.0, false)
            .visual_state();
        row.assert_eq(
            "expect",
            json!({
                "focus": view.focus,
                "cells": view.cells.iter().map(|visual| {
                    let cell = &visual.cell;
                    json!({ "sourceId": cell.source_id, "destinationId": cell.destination_id,
                        "amount": cell.amount, "enabled": cell.enabled })
                }).collect::<Vec<_>>(),
            }),
        );
    });
}

fn drag_number_event(input: &Fixture<'_>) -> AudioValueEvent {
    let kind = input.get("type").string();
    match kind {
        "DRAG_BEGIN" | "DRAG_MOVE" => {
            input.shape(&["type", "position", "fine"]);
            let position = input.get("position").number();
            let fine = input.get("fine").bool();
            if kind == "DRAG_BEGIN" {
                AudioValueEvent::DragBegin { position, fine }
            } else {
                AudioValueEvent::DragMove { position, fine }
            }
        }
        "DRAG_CANCEL" => {
            input.shape(&["type"]);
            AudioValueEvent::DragCancel
        }
        "DRAG_END" => {
            input.shape(&["type"]);
            AudioValueEvent::DragEnd
        }
        _ => input.fail(&format!("unknown drag number event {kind:?}")),
    }
}

#[test]
fn drag_number_vectors() {
    audio("dragNumber", |row| {
        row.shape(&["name", "value", "min", "max", "sensitivity", "steps"]);
        let mut context = DragNumberContext::default();
        context.base.value = row.get("value").number();
        context.base.min = row.get("min").number();
        context.base.max = row.get("max").number();
        context.drag_sensitivity = row.get("sensitivity").number();
        for step in steps(&row) {
            let (next, effects) =
                drag_number_transition(context, drag_number_event(&step.get("event")));
            assert_scalar_step(&step, &next.base, &effects);
            context = next;
        }
    });
}
