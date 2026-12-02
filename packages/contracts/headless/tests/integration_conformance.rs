use poodle_headless::audio::{keyboard_press, keyboard_release, KeyboardContext, KeyboardEffect};
use poodle_headless::audio::{push_meter_frame, AudioMeterContext, MeterFeedFrame};
use poodle_headless::audio::{WaveformContext, WaveformPeakPyramid};
use poodle_headless::model_connection::{
    model_connection_setup_transition, ModelConnectionOption, ModelConnectionSetupContext,
    ModelConnectionSetupEffect, ModelConnectionSetupEvent, ModelConnectionSetupStage,
};
use poodle_headless::motion_policy::{restrict_motion_policy, MotionPolicy};
use serde_json::{json, Value};

fn vectors() -> Value {
    serde_json::from_str(include_str!("../vectors/integration.json"))
        .expect("valid integration vectors")
}
fn rows<'a>(v: &'a Value, key: &str) -> &'a Vec<Value> {
    v[key].as_array().expect("vector array")
}
fn string<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().expect("string field")
}
fn number(v: &Value, key: &str) -> f64 {
    v[key].as_f64().expect("number field")
}
fn integer(v: &Value, key: &str) -> u8 {
    u8::try_from(v[key].as_u64().expect("integer field")).expect("u8 field")
}
fn policy(v: &Value) -> Option<MotionPolicy> {
    match v.as_str() {
        None => None,
        Some("full") => Some(MotionPolicy::Full),
        Some("reduced") => Some(MotionPolicy::Reduced),
        Some("frozen") => Some(MotionPolicy::Frozen),
        _ => panic!("unknown policy"),
    }
}

#[test]
fn integration_conformance() {
    let v = vectors();
    for row in rows(&v, "motionPolicy") {
        assert_eq!(
            restrict_motion_policy(policy(&row["ancestor"]), policy(&row["requested"])).as_str(),
            string(row, "expect")
        );
    }
    for row in rows(&v, "modelConnection") {
        let stage = if string(row, "stage") == "choose" {
            ModelConnectionSetupStage::Choose
        } else {
            ModelConnectionSetupStage::Configure
        };
        let context = ModelConnectionSetupContext {
            stage,
            value: row["value"].as_str().map(str::to_owned),
            options: vec![ModelConnectionOption::new("route", "Provider", "group")],
            can_submit: true,
            is_pending: row["pending"].as_bool().expect("pending"),
            ..Default::default()
        };
        let event = match string(row, "event") {
            "CONTINUE" => ModelConnectionSetupEvent::Continue,
            "SUBMIT" => ModelConnectionSetupEvent::Submit,
            other => panic!("unknown event {other}"),
        };
        let result = model_connection_setup_transition(context, event);
        let stage = match result.context.stage {
            ModelConnectionSetupStage::Choose => "choose",
            ModelConnectionSetupStage::Configure => "configure",
        };
        let effects: Vec<Value> = result
            .effects
            .iter()
            .map(|effect| match effect {
                ModelConnectionSetupEffect::EmitStageChange {
                    stage: ModelConnectionSetupStage::Configure,
                } => json!({"type":"emitStageChange", "stage":"configure"}),
                ModelConnectionSetupEffect::EmitSubmit { id } => {
                    json!({"type":"emitSubmit", "id":id})
                }
                other => panic!("unexpected effect {other:?}"),
            })
            .collect();
        assert_eq!(stage, string(row, "expectStage"));
        assert_eq!(json!(effects), row["effects"]);
    }
    let mut meter = AudioMeterContext::default();
    for row in rows(&v, "meter") {
        meter = push_meter_frame(
            &meter,
            MeterFeedFrame {
                at_ms: number(row, "atMs"),
                peak: number(row, "peak"),
                mean_square: number(row, "meanSquare"),
                duration_ms: number(row, "durationMs"),
            },
        );
        assert!((meter.ballistic_db - number(row, "ballisticDb")).abs() < 1e-9);
        assert_eq!(meter.clip, row["clip"].as_bool().expect("clip"));
    }
    let mut keyboard = KeyboardContext::default();
    for row in rows(&v, "keyboard") {
        let (next, effects) = match string(row, "event") {
            "PRESS" => keyboard_press(
                keyboard,
                string(row, "inputId"),
                integer(row, "note"),
                integer(row, "velocity"),
            ),
            "RELEASE" => keyboard_release(keyboard, string(row, "inputId")),
            other => panic!("unknown event {other}"),
        };
        let effects: Vec<Value> = effects
            .iter()
            .map(|effect| match effect {
                KeyboardEffect::NoteOn { note, velocity } => {
                    json!({"type":"noteOn", "note":note, "velocity":velocity})
                }
                KeyboardEffect::NoteOff { note } => json!({"type":"noteOff", "note":note}),
            })
            .collect();
        assert_eq!(json!(effects), row["effects"]);
        keyboard = next;
    }
    let mut waveform = WaveformContext {
        pyramid: WaveformPeakPyramid {
            sample_count: 10,
            levels: vec![],
        },
        visible_start: 0,
        visible_end: 10,
        column_count: 512,
        cursor_sample: None,
        selection: None,
        selection_anchor: None,
        selecting: false,
        focus: false,
        disabled: false,
    };
    for row in rows(&v, "waveform") {
        let sample = usize::from(integer(row, "sample"));
        waveform = match string(row, "event") {
            "SELECT_BEGIN" => waveform.select_begin(sample),
            "SELECT_MOVE" => waveform.select_move(sample),
            other => panic!("unknown event {other}"),
        };
        let selection = waveform.selection.expect("selection");
        assert_eq!(json!(waveform.cursor_sample), row["cursor"]);
        assert_eq!(
            json!({"start": selection.start, "end": selection.end}),
            row["selection"]
        );
    }
}
