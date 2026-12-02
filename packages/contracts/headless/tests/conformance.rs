//! Cross-runtime conformance: runs the shared vectors in
//! `vectors/machines.json` against the Rust machines. The TypeScript core
//! runs the same vectors (packages/core/test/conformance.test.ts).
//!
//! Effects are serialized back to the vector JSON shape and compared
//! order-sensitively.

#[path = "conformance/shared.rs"]
mod shared;

#[path = "conformance/fixtures.rs"]
mod fixtures;

use fixtures::{document, Fixture};

use serde_json::{json, Value};

use poodle_headless::active_option::{
    move_active_option, reconcile_active_option, ActiveOption, ActiveOptionMove,
};
use poodle_headless::audio::*;
use poodle_headless::checkbox::*;
use poodle_headless::disclosure::*;
use poodle_headless::drag_drop::*;
use poodle_headless::edit::*;
use poodle_headless::hover::*;
use poodle_headless::listbox::{
    listbox_transition, ListboxBoundary, ListboxContext, ListboxDirection, ListboxEffect,
    ListboxEvent, ListboxItem, ListboxOrientation, ListboxSelectionAction, ListboxSelectionMode,
};
use poodle_headless::menu::*;
use poodle_headless::modal::*;
use poodle_headless::select::{
    select_transition, SelectContext as SelectMachineContext, SelectEffect as SelectMachineEffect,
    SelectEvent as SelectMachineEvent, SelectOptionState,
};
use poodle_headless::selection::{
    selection_transition, SelectionEvent, SelectionMode as PortableSelectionMode, SelectionOptions,
};
use poodle_headless::single_select::*;
use poodle_headless::slider::*;
use poodle_headless::switch::*;
use poodle_headless::tabs::*;
use poodle_headless::toggle_group::*;

fixtures::fixture_tests!(include_str!("../vectors/machines.json"), "machines.json";
    active_option_conformance("activeOption"),
    selection_conformance("selection"),
    listbox_conformance("listbox"),
    checkbox_conformance("checkbox"),
    modal_conformance("modal"),
    hover_conformance("hover"),
    single_select_conformance("singleSelect"),
    slider_conformance("slider"),
    slider_snap_conformance("sliderSnap"),
    range_slider_conformance("rangeSlider"),
    menu_conformance("menu"),
    disclosure_conformance("disclosure"),
    switch_conformance("switch"),
    toggle_group_conformance("toggleGroup"),
    tabs_conformance("tabs"),
    select_conformance("select"),
    edit_conformance("edit"),
    drag_drop_conformance("dragDrop"),
    audio_controls_conformance("audioControls"),
);

fn b(value: &Fixture<'_>, key: &str) -> bool {
    value.get(key).bool()
}

fn f(value: &Fixture<'_>, key: &str) -> f64 {
    value.get(key).number()
}

fn s<'a>(value: &Fixture<'a>, key: &str) -> &'a str {
    value.get(key).string()
}

fn optional_bool(value: &Fixture<'_>, key: &str, default: bool) -> bool {
    value.optional(key).map_or(default, |field| field.bool())
}

fn opt_string(value: &Fixture<'_>, key: &str) -> Option<String> {
    value
        .optional(key)?
        .nullable(|field| field.string().to_owned())
}

fn opt_usize(value: &Fixture<'_>, key: &str) -> Option<usize> {
    value.optional(key)?.nullable(Fixture::index)
}

fn options_from(value: &Fixture<'_>) -> Vec<SelectOption> {
    value
        .get("options")
        .array()
        .iter()
        .map(|entry| SelectOption {
            value: s(entry, "value").to_owned(),
            disabled: optional_bool(entry, "disabled", false),
        })
        .collect()
}

fn assert_effects(expected: &Fixture<'_>, actual: Vec<Value>) {
    expected.get("effects").assert_array(actual);
}

fn assert_case(
    case: &Fixture<'_>,
    actual_effects: Vec<Value>,
    actual_state: Option<&str>,
    actual_context: Option<Value>,
) {
    assert_case_with_order(case, actual_effects, actual_state, actual_context, false);
}

fn assert_case_with_order(
    case: &Fixture<'_>,
    actual_effects: Vec<Value>,
    actual_state: Option<&str>,
    actual_context: Option<Value>,
    allow_order: bool,
) {
    let expected = case.get("expect");
    if allow_order {
        expected.shape(&["state", "context", "effects", "order"]);
    } else {
        expected.shape(&["state", "context", "effects"]);
    }
    if let Some(state) = actual_state {
        expected.assert_eq("state", json!(state));
    } else if let Some(state) = expected.optional("state") {
        state.fail("runner has no state to compare");
    }
    assert_effects(&expected, actual_effects);
    assert_context_expectation(&expected, actual_context);
}

fn assert_context_expectation(expected: &Fixture<'_>, actual_context: Option<Value>) {
    let context = match expected.optional("context") {
        Some(context) => context,
        None if actual_context.is_some() => expected.fail("requires context"),
        None => return,
    };
    let object = context
        .value
        .as_object()
        .unwrap_or_else(|| context.fail("expected an object"));
    if object.is_empty() {
        context.fail("expected a non-empty object");
    }
    let actual = actual_context.unwrap_or_else(|| context.fail("runner has no context to compare"));
    context.assert_fields(&actual);
}

fn active_options<'a>(value: &Fixture<'a>) -> Vec<ActiveOption<'a>> {
    value
        .array()
        .iter()
        .map(|item| ActiveOption {
            value: s(item, "value"),
            disabled: optional_bool(item, "disabled", false),
        })
        .collect()
}

fn active_option_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let context = &case.get("context");
        let event = &case.get("event");
        let items = active_options(&context.get("items"));
        let active = context.get("activeValue").nullable(Fixture::string);
        let value = match s(event, "type") {
            "MOVE" => {
                let movement = match s(event, "movement") {
                    "first" => ActiveOptionMove::First,
                    "last" => ActiveOptionMove::Last,
                    "next" => ActiveOptionMove::Next,
                    "previous" => ActiveOptionMove::Previous,
                    other => case.fail(&format!("unknown active-option movement: {other}")),
                };
                let wrap = optional_bool(context, "wrap", true);
                move_active_option(items, active, movement, wrap)
            }
            "REPLACE" => {
                reconcile_active_option(&items, &active_options(&event.get("items")), active)
            }
            other => case.fail(&format!("unknown active-option event: {other}")),
        };
        assert_case(case, vec![], None, Some(json!({ "activeValue": value })));
    }
}

fn selection_item(item: Fixture<'_>) -> Fixture<'_> {
    item.get("value").string();
    if let Some(label) = item.optional("label") {
        label.string();
    }
    item
}

fn selection_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let context = &case.get("context");
        let event = &case.get("event");
        let selected: Vec<_> = context
            .get("selected")
            .array()
            .into_iter()
            .map(selection_item)
            .collect();
        let disabled = optional_bool(event, "disabled", false);
        let item = event.optional("item").map(selection_item);
        let item = || {
            item.as_ref()
                .unwrap_or_else(|| event.fail("missing field item"))
        };
        let items;
        let action = match s(event, "type") {
            "SELECT" => SelectionEvent::Select {
                item: item(),
                disabled,
            },
            "TOGGLE" => SelectionEvent::Toggle {
                item: item(),
                disabled,
            },
            "REMOVE" => SelectionEvent::Remove { item: item() },
            "CLEAR" => SelectionEvent::Clear,
            "REPLACE" => {
                items = event
                    .get("items")
                    .array()
                    .into_iter()
                    .map(selection_item)
                    .collect::<Vec<_>>();
                SelectionEvent::Replace { items: &items }
            }
            other => case.fail(&format!("unknown selection event {other}")),
        };
        let options = SelectionOptions {
            mode: context
                .optional("mode")
                .map_or(PortableSelectionMode::Single, |mode| {
                    mode.parse(&[
                        ("single", PortableSelectionMode::Single),
                        ("multiple", PortableSelectionMode::Multiple),
                    ])
                }),
            max: opt_usize(context, "max"),
        };
        let next = selection_transition(&selected, action, options, |item| s(item, "value"));
        let next: Vec<_> = next.iter().map(|item| item.value).collect();
        assert_case(case, vec![], None, Some(json!({ "selected": next })));
    }
}

fn listbox_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let event = &case.get("event");
        let context = ListboxContext {
            items: ctx
                .get("items")
                .array()
                .iter()
                .map(|item| {
                    ListboxItem::new(s(item, "value"), s(item, "label"))
                        .with_disabled(optional_bool(item, "disabled", false))
                })
                .collect(),
            selection_mode: ctx.get("selectionMode").parse(&[
                ("single", ListboxSelectionMode::Single),
                ("multiple", ListboxSelectionMode::Multiple),
            ]),
            orientation: ctx.get("orientation").parse(&[
                ("vertical", ListboxOrientation::Vertical),
                ("horizontal", ListboxOrientation::Horizontal),
            ]),
            disabled: b(ctx, "disabled"),
            selected_values: ctx.get("selectedValues").strings(),
            focused_value: opt_string(ctx, "focusedValue"),
            anchor_value: opt_string(ctx, "anchorValue"),
            typeahead: s(ctx, "typeahead").to_owned(),
            typeahead_at: ctx.get("typeaheadAt").count(),
        };
        let event = match s(event, "type") {
            "MOVE" => ListboxEvent::Move {
                direction: match event.get("direction").integer() {
                    1 => ListboxDirection::Next,
                    -1 => ListboxDirection::Previous,
                    _ => event.fail("direction must be 1 or -1"),
                },
                extend_selection: optional_bool(event, "extendSelection", false),
            },
            "BOUNDARY" => ListboxEvent::Boundary {
                boundary: event.get("boundary").parse(&[
                    ("first", ListboxBoundary::First),
                    ("last", ListboxBoundary::Last),
                ]),
            },
            "SPACE" => ListboxEvent::Space,
            "SELECT" => ListboxEvent::Select {
                value: s(event, "value").to_owned(),
                action: match (
                    optional_bool(event, "additive", false),
                    optional_bool(event, "range", false),
                ) {
                    (false, false) => ListboxSelectionAction::Replace,
                    (true, false) => ListboxSelectionAction::Toggle,
                    (false, true) => ListboxSelectionAction::ReplaceRange,
                    (true, true) => ListboxSelectionAction::AddRange,
                },
            },
            other => case.fail(&format!("unknown listbox event: {other}")),
        };
        let result = listbox_transition(&context, event);
        let effects = result
            .effects
            .into_iter()
            .map(|effect| match effect {
                ListboxEffect::Focus { value } => json!({ "type": "focus", "value": value }),
                ListboxEffect::SelectionChanged { values } => {
                    json!({ "type": "selectionChanged", "values": values })
                }
                ListboxEffect::Activate { value } => json!({ "type": "activate", "value": value }),
            })
            .collect();
        assert_case(
            case,
            effects,
            None,
            Some(json!({
                "focusedValue": result.context.focused_value,
                "anchorValue": result.context.anchor_value,
                "selectedValues": result.context.selected_values,
            })),
        );
    }
}

fn checkbox_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = CheckboxContext {
            checked: b(ctx, "checked"),
            mixed: b(ctx, "mixed"),
            disabled: b(ctx, "disabled"),
            read_only: b(ctx, "readOnly"),
        };
        let event = match s(&case.get("event"), "type") {
            "TOGGLE" => CheckboxEvent::Toggle {
                next_checked: b(&case.get("event"), "nextChecked"),
            },
            "SET_CHECKED" => CheckboxEvent::SetChecked {
                checked: b(&case.get("event"), "checked"),
            },
            other => case.fail(&format!("unknown checkbox event {other}")),
        };

        let (next, effects) = checkbox_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                CheckboxEffect::RevertNativeChecked => json!({ "type": "revertNativeChecked" }),
                CheckboxEffect::EmitCheckedChange { checked } => {
                    json!({ "type": "emitCheckedChange", "checked": checked })
                }
            })
            .collect();

        assert_case(
            case,
            effects,
            None,
            Some(json!({ "checked": next.checked })),
        );
    }
}

fn modal_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = ModalContext {
            dismiss_on_escape: b(ctx, "dismissOnEscape"),
            dismiss_on_backdrop: b(ctx, "dismissOnBackdrop"),
        };
        let state = case
            .get("state")
            .parse(&[("open", ModalState::Open), ("closed", ModalState::Closed)]);
        let event = match s(&case.get("event"), "type") {
            "OPEN" => ModalEvent::Open,
            "CLOSE" => ModalEvent::Close,
            "REQUEST_CLOSE" => ModalEvent::RequestClose,
            "ESCAPE" => ModalEvent::Escape,
            "BACKDROP_CLICK" => ModalEvent::BackdropClick,
            other => case.fail(&format!("unknown modal event {other}")),
        };

        let (next_state, effects) = modal_transition(state, context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                ModalEffect::EmitOpenChange { open } => {
                    json!({ "type": "emitOpenChange", "open": open })
                }
                ModalEffect::EmitRequestClose => json!({ "type": "emitRequestClose" }),
                ModalEffect::SaveFocusAndEnter => json!({ "type": "saveFocusAndEnter" }),
                ModalEffect::LockBodyScroll => json!({ "type": "lockBodyScroll" }),
                ModalEffect::UnlockBodyScroll => json!({ "type": "unlockBodyScroll" }),
                ModalEffect::RestoreFocus => json!({ "type": "restoreFocus" }),
            })
            .collect();
        let state_name = if next_state == ModalState::Open {
            "open"
        } else {
            "closed"
        };

        assert_case(case, effects, Some(state_name), None);
    }
}

fn hover_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = HoverContext {
            open_delay_ms: f(ctx, "openDelayMs"),
            close_delay_ms: f(ctx, "closeDelayMs"),
        };
        let state = match s(case, "state") {
            "opening" => HoverState::Opening,
            "open" => HoverState::Open,
            "closing" => HoverState::Closing,
            "closed" => HoverState::Closed,
            other => case.fail(&format!("unknown hover state {other}")),
        };
        let event = match s(&case.get("event"), "type") {
            "ENTER" => HoverEvent::Enter,
            "LEAVE" => HoverEvent::Leave,
            "TIMER_FIRE" => HoverEvent::TimerFire,
            "DISMISS" => HoverEvent::Dismiss,
            "SET_OPEN" => HoverEvent::SetOpen {
                open: b(&case.get("event"), "open"),
            },
            other => case.fail(&format!("unknown hover event {other}")),
        };

        let (next_state, effects) = hover_transition(state, context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                HoverEffect::StartTimer { ms } => json!({ "type": "startTimer", "ms": ms }),
                HoverEffect::ClearTimer => json!({ "type": "clearTimer" }),
                HoverEffect::EmitOpenChange { open } => {
                    json!({ "type": "emitOpenChange", "open": open })
                }
            })
            .collect();
        let state_name = match next_state {
            HoverState::Closed => "closed",
            HoverState::Opening => "opening",
            HoverState::Open => "open",
            HoverState::Closing => "closing",
        };

        assert_case(case, effects, Some(state_name), None);
    }
}

fn single_select_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = SingleSelectContext {
            value: opt_string(ctx, "value"),
            options: options_from(ctx),
            disabled: b(ctx, "disabled"),
        };
        let event = match s(&case.get("event"), "type") {
            "SELECT" => SingleSelectEvent::Select {
                value: s(&case.get("event"), "value").to_string(),
            },
            "SET_VALUE" => SingleSelectEvent::SetValue {
                value: opt_string(&case.get("event"), "value"),
            },
            other => case.fail(&format!("unknown singleSelect event {other}")),
        };

        let (next, effects) = single_select_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                SingleSelectEffect::EmitValueChange { value } => {
                    json!({ "type": "emitValueChange", "value": value })
                }
            })
            .collect();

        assert_case(case, effects, None, Some(json!({ "value": next.value })));
    }
}

fn slider_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = SliderContext {
            value: f(ctx, "value"),
            min: f(ctx, "min"),
            max: f(ctx, "max"),
            step: f(ctx, "step"),
            disabled: b(ctx, "disabled"),
        };
        let event = match s(&case.get("event"), "type") {
            "INPUT" => SliderEvent::Input {
                raw: f(&case.get("event"), "raw"),
            },
            "COMMIT" => SliderEvent::Commit {
                raw: f(&case.get("event"), "raw"),
            },
            "SET_VALUE" => SliderEvent::SetValue {
                value: f(&case.get("event"), "value"),
            },
            other => case.fail(&format!("unknown slider event {other}")),
        };

        let (next, effects) = slider_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                SliderEffect::EmitValueChange { value } => {
                    json!({ "type": "emitValueChange", "value": value })
                }
                SliderEffect::EmitValueCommit { value } => {
                    json!({ "type": "emitValueCommit", "value": value })
                }
            })
            .collect();

        assert_case(case, effects, None, Some(json!({ "value": next.value })));
    }
}

/// Shared step-quantization tie-law vectors: `sliderSnap` drives
/// `snap_to_step` directly so the portable half-toward-+infinity law stays
/// pinned even where the min clamp would mask a drifted tie law.
fn slider_snap_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let event = case.get("event");
        event.get("type").parse(&[("SNAP", ())]);
        let value = snap_to_step(f(&event, "raw"), f(ctx, "min"), f(ctx, "step"));
        let expectation = case.get("expect");
        let expected = expectation.shape(&["context"]);
        assert_context_expectation(expected, Some(json!({ "value": value })));
    }
}

fn range_slider_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = RangeSliderContext {
            value: range_pair(&ctx.get("value")),
            min: f(ctx, "min"),
            max: f(ctx, "max"),
            step: f(ctx, "step"),
            disabled: b(ctx, "disabled"),
        };
        let event = match s(&case.get("event"), "type") {
            "INPUT" => RangeSliderEvent::Input {
                thumb: range_thumb(&case.get("event")),
                raw: f(&case.get("event"), "raw"),
            },
            "COMMIT" => RangeSliderEvent::Commit {
                thumb: range_thumb(&case.get("event")),
                raw: f(&case.get("event"), "raw"),
            },
            "SET_VALUE" => RangeSliderEvent::SetValue {
                value: range_pair(&case.get("event").get("value")),
            },
            other => case.fail(&format!("unknown range slider event {other}")),
        };

        let (next, effects) = range_slider_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                RangeSliderEffect::EmitValueChange { value } => json!({
                    "type": "emitValueChange",
                    "value": [value.0, value.1]
                }),
                RangeSliderEffect::EmitValueCommit { value } => json!({
                    "type": "emitValueCommit",
                    "value": [value.0, value.1]
                }),
            })
            .collect();

        assert_case(
            case,
            effects,
            None,
            Some(json!({ "value": [next.value.0, next.value.1] })),
        );
    }
}

fn range_pair(value: &Fixture<'_>) -> (f64, f64) {
    let entries = value.array();
    let [lower, upper] = entries.as_slice() else {
        value.fail("expected exactly two numbers");
    };
    (lower.number(), upper.number())
}

fn range_thumb(event: &Fixture<'_>) -> RangeThumb {
    match s(event, "thumb") {
        "lower" => RangeThumb::Lower,
        "upper" => RangeThumb::Upper,
        other => event.fail(&format!("unknown range slider thumb {other}")),
    }
}

fn menu_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let context = MenuContext {
            disabled: optional_bool(&case.get("context"), "disabled", false),
        };
        let state = case
            .get("state")
            .parse(&[("open", MenuState::Open), ("closed", MenuState::Closed)]);
        let event = match s(&case.get("event"), "type") {
            "TOGGLE" => MenuEvent::Toggle,
            "OPEN" => MenuEvent::Open,
            "CLOSE" => MenuEvent::Close,
            "ESCAPE" => MenuEvent::Escape,
            "OUTSIDE_INTERACT" => MenuEvent::OutsideInteract,
            "ACTION" => MenuEvent::Action {
                value: s(&case.get("event"), "value").to_string(),
            },
            other => case.fail(&format!("unknown menu event {other}")),
        };

        let (next_state, effects) = menu_transition(state, context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                MenuEffect::EmitOpenChange { open } => {
                    json!({ "type": "emitOpenChange", "open": open })
                }
                MenuEffect::EmitAction { value } => json!({ "type": "emitAction", "value": value }),
                MenuEffect::FocusFirstItem => json!({ "type": "focusFirstItem" }),
            })
            .collect();
        let state_name = if next_state == MenuState::Open {
            "open"
        } else {
            "closed"
        };

        assert_case(case, effects, Some(state_name), None);
    }
}

fn disclosure_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = DisclosureContext {
            open: b(ctx, "open"),
            disabled: b(ctx, "disabled"),
        };
        let event = match s(&case.get("event"), "type") {
            "TOGGLE" => DisclosureEvent::Toggle,
            "SET_OPEN" => DisclosureEvent::SetOpen {
                open: b(&case.get("event"), "open"),
            },
            other => case.fail(&format!("unknown disclosure event {other}")),
        };

        let (next, effects) = disclosure_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                DisclosureEffect::EmitOpenChange { open } => {
                    json!({ "type": "emitOpenChange", "open": open })
                }
            })
            .collect();

        assert_case(case, effects, None, Some(json!({ "open": next.open })));
    }
}

fn switch_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = SwitchContext {
            checked: b(ctx, "checked"),
            disabled: b(ctx, "disabled"),
            read_only: b(ctx, "readOnly"),
        };
        let event = match s(&case.get("event"), "type") {
            "TOGGLE" => SwitchEvent::Toggle {
                next_checked: b(&case.get("event"), "nextChecked"),
            },
            "SET_CHECKED" => SwitchEvent::SetChecked {
                checked: b(&case.get("event"), "checked"),
            },
            other => case.fail(&format!("unknown switch event {other}")),
        };

        let (next, effects) = switch_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                SwitchEffect::RevertNativeChecked => json!({ "type": "revertNativeChecked" }),
                SwitchEffect::EmitCheckedChange { checked } => {
                    json!({ "type": "emitCheckedChange", "checked": checked })
                }
            })
            .collect();

        assert_case(
            case,
            effects,
            None,
            Some(json!({ "checked": next.checked })),
        );
    }
}

fn toggle_value_from(value: &Fixture<'_>, mode: SelectionMode) -> ToggleGroupValue {
    match mode {
        SelectionMode::Multiple => ToggleGroupValue::Multiple(value.strings()),
        SelectionMode::Single => {
            ToggleGroupValue::Single(value.nullable(|item| item.string().to_owned()))
        }
    }
}

fn toggle_value_to_json(value: &ToggleGroupValue) -> Value {
    match value {
        ToggleGroupValue::Single(Some(single)) => json!(single),
        ToggleGroupValue::Single(None) => Value::Null,
        ToggleGroupValue::Multiple(entries) => json!(entries),
    }
}

fn toggle_group_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let mode = ctx.get("selectionMode").parse(&[
            ("single", SelectionMode::Single),
            ("multiple", SelectionMode::Multiple),
        ]);
        let context = ToggleGroupContext {
            value: toggle_value_from(&ctx.get("value"), mode),
            options: options_from(ctx),
            allow_deactivation: b(ctx, "allowDeactivation"),
            disabled: b(ctx, "disabled"),
        };
        let event = match s(&case.get("event"), "type") {
            "TOGGLE" => ToggleGroupEvent::Toggle {
                value: s(&case.get("event"), "value").to_string(),
            },
            other => case.fail(&format!("unknown toggleGroup event {other}")),
        };

        let (next, effects) = toggle_group_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                ToggleGroupEffect::EmitValueChange { value } => {
                    json!({ "type": "emitValueChange", "value": toggle_value_to_json(value) })
                }
            })
            .collect();

        assert_case(
            case,
            effects,
            None,
            Some(json!({ "value": toggle_value_to_json(&next.value) })),
        );
    }
}

fn tabs_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let items = ctx
            .get("items")
            .array()
            .iter()
            .map(|item| TabsItem {
                value: s(item, "value").to_owned(),
                disabled: optional_bool(item, "disabled", false),
                closable: optional_bool(item, "closable", false),
                pinned: item.optional("pinned").and_then(|pin| {
                    pin.nullable(|pin| pin.parse(&[("start", TabPin::Start), ("end", TabPin::End)]))
                }),
            })
            .collect();
        let context = TabsContext {
            items,
            value: opt_string(ctx, "value"),
            focus_index: ctx.get("focusIndex").index(),
            activation_mode: ctx.get("activationMode").parse(&[
                ("manual", ActivationMode::Manual),
                ("automatic", ActivationMode::Automatic),
            ]),
            reorderable: b(ctx, "reorderable"),
        };
        let event_value = &case.get("event");
        let from_index = || opt_usize(event_value, "fromIndex");
        let event = match s(event_value, "type") {
            "SELECT" => TabsEvent::Select {
                value: s(event_value, "value").to_string(),
            },
            "FOCUS_MOVE" => TabsEvent::FocusMove {
                direction: event_value.get("direction").parse(&[
                    ("prev", FocusDirection::Prev),
                    ("first", FocusDirection::First),
                    ("last", FocusDirection::Last),
                    ("next", FocusDirection::Next),
                ]),
                from_index: from_index(),
            },
            "ACTIVATE" => TabsEvent::Activate {
                index: from_index(),
            },
            "CLOSE" => TabsEvent::Close {
                value: s(event_value, "value").to_string(),
            },
            "REORDER_STEP" => TabsEvent::ReorderStep {
                direction: event_value.get("direction").i32(),
                from_index: from_index(),
            },
            "REORDER" => TabsEvent::Reorder {
                from_index: event_value.get("fromIndex").index(),
                to_index: event_value.get("toIndex").index(),
            },
            other => case.fail(&format!("unknown tabs event {other}")),
        };

        let (next, effects) = tabs_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                TabsEffect::EmitValueChange { value } => {
                    json!({ "type": "emitValueChange", "value": value })
                }
                TabsEffect::EmitReorder { order } => {
                    json!({ "type": "emitReorder", "order": order })
                }
                TabsEffect::EmitClose { value } => json!({ "type": "emitClose", "value": value }),
                TabsEffect::FocusTab { index } => json!({ "type": "focusTab", "index": index }),
            })
            .collect();

        if let Some(order) = case.get("expect").optional("order") {
            let actual: Vec<_> = next.items.iter().map(|item| &item.value).collect();
            order.assert_value(&json!(actual));
        }

        assert_case_with_order(
            case,
            effects,
            None,
            Some(json!({ "value": next.value, "focusIndex": next.focus_index })),
            true,
        );
    }
}

fn select_options_from(value: &Fixture<'_>) -> Vec<SelectOptionState> {
    value
        .get("options")
        .array()
        .iter()
        .map(|entry| SelectOptionState {
            value: s(entry, "value").to_owned(),
            label: s(entry, "label").to_owned(),
            disabled: b(entry, "disabled"),
        })
        .collect()
}

fn select_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = SelectMachineContext {
            value: s(ctx, "value").to_string(),
            open: b(ctx, "open"),
            query: s(ctx, "query").to_string(),
            highlighted_value: opt_string(ctx, "highlightedValue"),
            options: select_options_from(ctx),
            clear_value: s(ctx, "clearValue").to_string(),
            searchable: b(ctx, "searchable"),
            freeform: b(ctx, "freeform"),
            disabled: b(ctx, "disabled"),
        };
        let event_value = &case.get("event");
        let event = match s(event_value, "type") {
            "OPEN" => SelectMachineEvent::Open,
            "CLOSE" => SelectMachineEvent::Close,
            "TOGGLE" => SelectMachineEvent::Toggle,
            "QUERY" => SelectMachineEvent::Query {
                query: s(event_value, "query").to_string(),
            },
            "HIGHLIGHT" => SelectMachineEvent::Highlight {
                value: s(event_value, "value").to_string(),
            },
            "HIGHLIGHT_PREV" => SelectMachineEvent::HighlightPrev,
            "HIGHLIGHT_NEXT" => SelectMachineEvent::HighlightNext,
            "HIGHLIGHT_FIRST" => SelectMachineEvent::HighlightFirst,
            "HIGHLIGHT_LAST" => SelectMachineEvent::HighlightLast,
            "COMMIT_HIGHLIGHTED" => SelectMachineEvent::CommitHighlighted,
            "COMMIT_OPTION" => SelectMachineEvent::CommitOption {
                value: s(event_value, "value").to_string(),
            },
            "COMMIT_FREEFORM" => SelectMachineEvent::CommitFreeform,
            "CLEAR" => SelectMachineEvent::Clear,
            "OPTIONS_CHANGED" => SelectMachineEvent::OptionsChanged {
                options: select_options_from(event_value),
            },
            other => case.fail(&format!("unknown select event {other}")),
        };

        let (next, effects) = select_transition(context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                SelectMachineEffect::OpenChanged { open } => {
                    json!({ "type": "openChanged", "open": open })
                }
                SelectMachineEffect::QueryChanged { query } => {
                    json!({ "type": "queryChanged", "query": query })
                }
                SelectMachineEffect::ValueChanged { value } => {
                    json!({ "type": "valueChanged", "value": value })
                }
            })
            .collect();

        assert_case(
            case,
            effects,
            None,
            Some(json!({
                "value": next.value,
                "open": next.open,
                "query": next.query,
                "highlightedValue": next.highlighted_value,
            })),
        );
    }
}

// ---------------------------------------------------------------------------
// Drag-and-drop semantic kernel.
//
// The drag session is the one machine whose claims are about ordering across a
// whole lifecycle rather than a single transition, so its cases are step
// sequences. Every case starts at `Idle` with no session; each step asserts the
// resulting phase, the effects that step emitted in order, and — where the case
// pins it — a subset of the resulting session. The TypeScript core runs the
// same shape (packages/core/test/conformance.test.ts).
// ---------------------------------------------------------------------------

fn drag_operation(value: &Fixture<'_>) -> DragOperation {
    match value.string() {
        "move" => DragOperation::Move,
        "copy" => DragOperation::Copy,
        "link" => DragOperation::Link,
        other => value.fail(&format!("unknown drag operation {other}")),
    }
}

fn drag_operation_json(operation: DragOperation) -> Value {
    json!(match operation {
        DragOperation::Move => "move",
        DragOperation::Copy => "copy",
        DragOperation::Link => "link",
    })
}

fn drag_subject(value: &Fixture<'_>) -> DragSubject {
    DragSubject {
        kind: s(value, "kind").to_string(),
        id: s(value, "id").to_string(),
    }
}

fn drag_subject_json(subject: &DragSubject) -> Value {
    json!({ "kind": subject.kind, "id": subject.id })
}

fn drop_intent(value: &Fixture<'_>) -> DropIntent {
    DropIntent {
        target_id: s(value, "targetId").to_string(),
        position: s(value, "position").to_string(),
        operation: drag_operation(&value.get("operation")),
        destination: value
            .optional("destination")
            .map(|destination| DropDestination {
                target_id: s(&destination, "targetId").to_string(),
                position: s(&destination, "position").to_string(),
            }),
    }
}

fn drop_intent_json(intent: &DropIntent) -> Value {
    let mut value = json!({
        "targetId": intent.target_id,
        "position": intent.position,
        "operation": drag_operation_json(intent.operation),
    });
    if let Some(destination) = &intent.destination {
        value["destination"] = json!({
            "targetId": destination.target_id,
            "position": destination.position,
        });
    }
    value
}

fn drag_cancel_reason(value: &Fixture<'_>) -> DragCancelReason {
    match value.string() {
        "preparation-declined" => DragCancelReason::PreparationDeclined,
        "preparation-failed" => DragCancelReason::PreparationFailed,
        "superseded" => DragCancelReason::Superseded,
        "escape" => DragCancelReason::Escape,
        "explicit" => DragCancelReason::Explicit,
        "source-lost" => DragCancelReason::SourceLost,
        "target-lost" => DragCancelReason::TargetLost,
        "transport-lost" => DragCancelReason::TransportLost,
        "window-lost" => DragCancelReason::WindowLost,
        other => value.fail(&format!("unknown drag cancel reason {other}")),
    }
}

/// The host-authoritative outcome a cross-window bridge reports, decoded from
/// the same JSON shape `drag_outcome_json` emits.
fn drag_terminal_outcome(value: &Fixture<'_>) -> DragTerminalOutcome {
    match s(value, "status") {
        "committed" => DragTerminalOutcome::Committed {
            intent: drop_intent(&value.get("intent")),
        },
        "rejected" => DragTerminalOutcome::Rejected {
            reason: opt_string(value, "reason"),
        },
        "failed" => DragTerminalOutcome::Failed {
            reason: opt_string(value, "reason"),
        },
        "cancelled" => DragTerminalOutcome::Cancelled {
            reason: drag_cancel_reason(&value.get("reason")),
        },
        other => value.fail(&format!("unknown drag terminal status {other}")),
    }
}

fn drag_fallback_transport(value: &Fixture<'_>) -> Option<DragFallbackTransport> {
    value
        .optional("transport")
        .map(|transport| transport.parse(&[("local", DragFallbackTransport::Local)]))
}

fn drag_event(value: &Fixture<'_>) -> DragSessionEvent {
    let session_id = s(value, "sessionId").to_string();

    match s(value, "type") {
        "PREPARE" => DragSessionEvent::Prepare {
            session_id,
            source_id: s(value, "sourceId").to_string(),
            subject: drag_subject(&value.get("subject")),
            operation: drag_operation(&value.get("operation")),
            allowed_operations: value
                .get("allowedOperations")
                .array()
                .iter()
                .map(drag_operation)
                .collect(),
        },
        "PREPARED" => DragSessionEvent::Prepared { session_id },
        "PREPARE_DECLINED" => DragSessionEvent::PrepareDeclined {
            session_id,
            transport: drag_fallback_transport(value),
        },
        "PREPARE_FAILED" => DragSessionEvent::PrepareFailed {
            session_id,
            transport: drag_fallback_transport(value),
        },
        "ACTIVATE" => DragSessionEvent::Activate { session_id },
        "TARGET_INTENT" => DragSessionEvent::TargetIntent {
            session_id,
            intent: drop_intent(&value.get("intent")),
        },
        "TARGET_CLEARED" => DragSessionEvent::TargetCleared { session_id },
        "OPERATION_CHANGED" => DragSessionEvent::OperationChanged {
            session_id,
            operation: drag_operation(&value.get("operation")),
        },
        "DROP_REQUESTED" => DragSessionEvent::DropRequested { session_id },
        "DROP_COMMITTED" => DragSessionEvent::DropCommitted {
            session_id,
            intent: drop_intent(&value.get("intent")),
        },
        "DROP_REJECTED" => DragSessionEvent::DropRejected {
            session_id,
            reason: opt_string(value, "reason"),
        },
        "DROP_FAILED" => DragSessionEvent::DropFailed {
            session_id,
            reason: opt_string(value, "reason"),
        },
        "ESCAPE" => DragSessionEvent::Escape { session_id },
        "CANCEL" => DragSessionEvent::Cancel { session_id },
        "SOURCE_LOST" => DragSessionEvent::SourceLost { session_id },
        "TARGET_LOST" => DragSessionEvent::TargetLost {
            session_id,
            target_id: s(value, "targetId").to_string(),
        },
        "TRANSPORT_LOST" => DragSessionEvent::TransportLost { session_id },
        "WINDOW_LOST" => DragSessionEvent::WindowLost { session_id },
        "HOST_TERMINAL" => DragSessionEvent::HostTerminal {
            session_id,
            outcome: drag_terminal_outcome(&value.get("outcome")),
        },
        "RESET" => DragSessionEvent::Reset { session_id },
        other => value.fail(&format!("unknown dragDrop event {other}")),
    }
}

fn drag_phase_json(phase: DragSessionPhase) -> Value {
    json!(match phase {
        DragSessionPhase::Idle => "idle",
        DragSessionPhase::Preparing => "preparing",
        DragSessionPhase::Armed => "armed",
        DragSessionPhase::Dragging => "dragging",
        DragSessionPhase::Dropping => "dropping",
        DragSessionPhase::Ended => "ended",
        DragSessionPhase::Cancelled => "cancelled",
    })
}

fn drag_cancel_reason_json(reason: DragCancelReason) -> Value {
    json!(match reason {
        DragCancelReason::PreparationDeclined => "preparation-declined",
        DragCancelReason::PreparationFailed => "preparation-failed",
        DragCancelReason::Superseded => "superseded",
        DragCancelReason::Escape => "escape",
        DragCancelReason::Explicit => "explicit",
        DragCancelReason::SourceLost => "source-lost",
        DragCancelReason::TargetLost => "target-lost",
        DragCancelReason::TransportLost => "transport-lost",
        DragCancelReason::WindowLost => "window-lost",
    })
}

fn drag_announcement_json(kind: DragAnnouncementKind) -> Value {
    json!(match kind {
        DragAnnouncementKind::Pickup => "pickup",
        DragAnnouncementKind::IntentChanged => "intentChanged",
        DragAnnouncementKind::IntentCleared => "intentCleared",
        DragAnnouncementKind::Dropped => "dropped",
        DragAnnouncementKind::Rejected => "rejected",
        DragAnnouncementKind::Failed => "failed",
        DragAnnouncementKind::Cancelled => "cancelled",
    })
}

/// An absent reason is an absent key, matching the TypeScript effect exactly.
fn drag_status_json(status: &str, reason: &Option<String>) -> Value {
    match reason {
        Some(reason) => json!({ "status": status, "reason": reason }),
        None => json!({ "status": status }),
    }
}

fn drag_outcome_json(outcome: &DragTerminalOutcome) -> Value {
    match outcome {
        DragTerminalOutcome::Committed { intent } => {
            json!({ "status": "committed", "intent": drop_intent_json(intent) })
        }
        DragTerminalOutcome::Rejected { reason } => drag_status_json("rejected", reason),
        DragTerminalOutcome::Failed { reason } => drag_status_json("failed", reason),
        DragTerminalOutcome::Cancelled { reason } => {
            json!({ "status": "cancelled", "reason": drag_cancel_reason_json(*reason) })
        }
    }
}

fn drag_effect_json(effect: &DragSessionEffect) -> Value {
    match effect {
        DragSessionEffect::PrepareSession {
            session_id,
            source_id,
            subject,
        } => json!({
            "type": "prepareSession",
            "sessionId": session_id,
            "sourceId": source_id,
            "subject": drag_subject_json(subject),
        }),
        DragSessionEffect::EmitDragStart {
            session_id,
            source_id,
            subject,
            operation,
        } => json!({
            "type": "emitDragStart",
            "sessionId": session_id,
            "sourceId": source_id,
            "subject": drag_subject_json(subject),
            "operation": drag_operation_json(*operation),
        }),
        DragSessionEffect::RequestDrop { session_id, intent } => json!({
            "type": "requestDrop",
            "sessionId": session_id,
            "intent": drop_intent_json(intent),
        }),
        DragSessionEffect::EmitDropResult {
            session_id,
            outcome,
        } => json!({
            "type": "emitDropResult",
            "sessionId": session_id,
            "outcome": drag_outcome_json(outcome),
        }),
        DragSessionEffect::Announce { kind } => {
            json!({ "type": "announce", "kind": drag_announcement_json(*kind) })
        }
        DragSessionEffect::ReturnFocus {
            session_id,
            subject,
        } => json!({
            "type": "returnFocus",
            "sessionId": session_id,
            "subject": drag_subject_json(subject),
        }),
        DragSessionEffect::CleanupSession { session_id } => {
            json!({ "type": "cleanupSession", "sessionId": session_id })
        }
    }
}

fn drag_session_json(session: &Option<DragSession>) -> Value {
    match session {
        None => Value::Null,
        Some(session) => json!({
            "sessionId": session.session_id,
            "sourceId": session.source_id,
            "subject": drag_subject_json(&session.subject),
            "operation": drag_operation_json(session.operation),
            "allowedOperations": session
                .allowed_operations
                .iter()
                .map(|operation| drag_operation_json(*operation))
                .collect::<Vec<Value>>(),
            "intent": session
                .intent
                .as_ref()
                .map_or(Value::Null, drop_intent_json),
        }),
    }
}

fn drop_target_candidate(value: &Fixture<'_>) -> DropTargetCandidate {
    let eligibility = &value.get("eligibility");

    DropTargetCandidate {
        target_id: s(value, "targetId").to_string(),
        depth: value.get("depth").i32(),
        order: value.get("order").i32(),
        priority: value.optional("priority").map_or(0, |field| field.i32()),
        contains_point: b(value, "containsPoint"),
        eligibility: if b(eligibility, "accepted") {
            DropEligibility::Accepted {
                intent: drop_intent(&eligibility.get("intent")),
            }
        } else {
            DropEligibility::Rejected {
                reason: opt_string(eligibility, "reason"),
            }
        },
    }
}

fn edit_conformance(group: &Fixture<'_>) {
    for case in &group.named_rows() {
        let ctx = &case.get("context");
        let context = EditLabelContext {
            value: s(ctx, "value").to_string(),
            draft: s(ctx, "draft").to_string(),
            disabled: b(ctx, "disabled"),
            max_length: opt_usize(ctx, "maxLength"),
        };
        let state = match s(case, "state") {
            "editing" => EditLabelState::Editing,
            "view" => EditLabelState::View,
            other => case.fail(&format!("unknown edit state {other}")),
        };
        let event = match s(&case.get("event"), "type") {
            "START_EDIT" => EditLabelEvent::StartEdit,
            "SET_DRAFT" => EditLabelEvent::SetDraft {
                draft: s(&case.get("event"), "draft").to_string(),
            },
            "COMMIT" => EditLabelEvent::Commit,
            "COMMIT_BLUR" => EditLabelEvent::CommitBlur,
            "CANCEL" => EditLabelEvent::Cancel,
            "REPLACE_VALUE" => EditLabelEvent::ReplaceValue {
                value: s(&case.get("event"), "value").to_string(),
            },
            "SET_DISABLED" => EditLabelEvent::SetDisabled {
                disabled: b(&case.get("event"), "disabled"),
            },
            "TEARDOWN" => EditLabelEvent::Teardown,
            other => case.fail(&format!("unknown edit event {other}")),
        };

        let (next_state, next, effects) = edit_label_transition(state, context, event);
        let effects = effects
            .iter()
            .map(|effect| match effect {
                EditLabelEffect::EmitEditStart => json!({ "type": "emitEditStart" }),
                EditLabelEffect::FocusInput => json!({ "type": "focusInput" }),
                EditLabelEffect::EmitCommit {
                    value,
                    previous_value,
                    restore_focus,
                } => json!({
                    "type": "emitCommit",
                    "value": value,
                    "previousValue": previous_value,
                    "restoreFocus": restore_focus,
                }),
                EditLabelEffect::EmitCancel { restore_focus } => json!({
                    "type": "emitCancel",
                    "restoreFocus": restore_focus,
                }),
            })
            .collect();
        let state_name = match next_state {
            EditLabelState::View => "view",
            EditLabelState::Editing => "editing",
        };

        assert_case(
            case,
            effects,
            Some(state_name),
            Some(json!({
                "value": next.value,
                "draft": next.draft,
                "disabled": next.disabled,
                "maxLength": next.max_length,
            })),
        );
    }
}

fn drag_drop_conformance(group: &Fixture<'_>) {
    let [sessions, arbitration] = group.groups(["sessions", "arbitration"]);
    for case in &sessions.named_rows() {
        let mut phase = DragSessionPhase::Idle;
        let mut context = DragSessionContext::default();

        for step in &case.get("steps").rows() {
            step.shape(&["event", "phase", "effects", "session"]);
            let (next_phase, next_context, effects) =
                drag_session_transition(phase, context, drag_event(&step.get("event")));

            step.assert_eq("phase", drag_phase_json(next_phase));
            assert_effects(step, effects.iter().map(drag_effect_json).collect());
            if let Some(expected) = step.optional("session") {
                let actual = drag_session_json(&next_context.session);
                if expected.value.is_null() {
                    expected.assert_value(&actual);
                } else {
                    expected.assert_fields(&actual);
                }
            }

            phase = next_phase;
            context = next_context;
        }
    }

    for case in &arbitration.named_rows() {
        let candidates: Vec<_> = case
            .get("candidates")
            .array()
            .iter()
            .map(drop_target_candidate)
            .collect();
        let actual = resolve_drop_target(&candidates)
            .as_ref()
            .map_or(Value::Null, drop_intent_json);
        case.get("expect")
            .shape(&["intent"])
            .assert_eq("intent", actual);
    }
}

// ---------------------------------------------------------------------------
// Continuous audio controls (g16.031)
//
// The continuous-audio controls make lifetime claims — one accepted begin, one
// terminal, rebase without a jump — so their cases are ordered step sequences
// over one context rather than single transitions. Every step pins the effects
// it emitted in order and, where the case claims it, a subset of the resulting
// context. The TypeScript mirror runs the same shape
// (packages/core/test/conformance.test.ts).
// ---------------------------------------------------------------------------

fn audio_law(value: &Fixture<'_>) -> AudioValueLaw {
    match s(value, "type") {
        "linear" => AudioValueLaw::Linear,
        "logarithmic" => AudioValueLaw::Logarithmic,
        "exponential" => AudioValueLaw::Exponential {
            exponent: f(value, "exponent"),
        },
        "bipolar-center" => AudioValueLaw::BipolarCenter {
            center: f(value, "center"),
        },
        "stepped" => AudioValueLaw::Stepped {
            step: f(value, "step"),
            law: match value
                .optional("law")
                .map_or(AudioValueLaw::Linear, |law| audio_law(&law))
            {
                AudioValueLaw::Logarithmic => ContinuousAudioValueLaw::Logarithmic,
                AudioValueLaw::Exponential { exponent } => {
                    ContinuousAudioValueLaw::Exponential { exponent }
                }
                AudioValueLaw::BipolarCenter { center } => {
                    ContinuousAudioValueLaw::BipolarCenter { center }
                }
                AudioValueLaw::Linear => ContinuousAudioValueLaw::Linear,
                AudioValueLaw::Stepped { .. } => {
                    value.fail("stepped law requires a continuous law")
                }
            },
        },
        other => value.fail(&format!("unknown audio law {other}")),
    }
}

fn audio_format(value: &Fixture<'_>) -> AudioValueFormat {
    let decimals = value.optional("decimals").map(|places| places.unsigned());
    match s(value, "type") {
        "number" => AudioValueFormat::Number {
            decimals: decimals.unwrap_or(2),
        },
        "db" => AudioValueFormat::Db {
            decimals: decimals.unwrap_or(1),
        },
        "hz" => AudioValueFormat::Hz {
            decimals: decimals.unwrap_or(1),
        },
        "khz" => AudioValueFormat::Khz {
            decimals: decimals.unwrap_or(2),
        },
        "percent" => AudioValueFormat::Percent {
            decimals: decimals.unwrap_or(1),
        },
        "ratio" => AudioValueFormat::Ratio {
            decimals: decimals.unwrap_or(2),
        },
        "milliseconds" => AudioValueFormat::Milliseconds {
            decimals: decimals.unwrap_or(1),
        },
        "note" => AudioValueFormat::Note,
        "semitones" => AudioValueFormat::Semitones {
            decimals: decimals.unwrap_or(1),
        },
        other => value.fail(&format!("unknown audio format {other}")),
    }
}

fn automation_state(value: &Fixture<'_>) -> AutomationState {
    match value.string() {
        "none" => AutomationState::None,
        "touched" => AutomationState::Touched,
        "latched" => AutomationState::Latched,
        "writing" => AutomationState::Writing,
        "read" => AutomationState::Read,
        other => value.fail(&format!("unknown automation state {other}")),
    }
}

fn automation_state_json(state: AutomationState) -> Value {
    json!(match state {
        AutomationState::None => "none",
        AutomationState::Touched => "touched",
        AutomationState::Latched => "latched",
        AutomationState::Writing => "writing",
        AutomationState::Read => "read",
    })
}

fn drag_state(value: &Fixture<'_>) -> DragState {
    match value.string() {
        "none" => DragState::None,
        "coarse" => DragState::Coarse,
        "fine" => DragState::Fine,
        other => value.fail(&format!("unknown drag state {other}")),
    }
}

fn drag_state_json(state: DragState) -> Value {
    json!(match state {
        DragState::None => "none",
        DragState::Coarse => "coarse",
        DragState::Fine => "fine",
    })
}

fn override_f(value: &Fixture<'_>, key: &str, current: f64) -> f64 {
    value.optional(key).map_or(current, |field| field.number())
}

/// Case overrides applied over the control's default scalar context.
fn audio_value_context(value: &Fixture<'_>) -> AudioValueContext {
    let base = AudioValueContext::default();
    AudioValueContext {
        value: override_f(value, "value", base.value),
        min: override_f(value, "min", base.min),
        max: override_f(value, "max", base.max),
        law: value
            .optional("law")
            .map_or(base.law, |law| audio_law(&law)),
        default_value: override_f(value, "defaultValue", base.default_value),
        keyboard_step: override_f(value, "keyboardStep", base.keyboard_step),
        format: value
            .optional("format")
            .map_or(base.format, |format| audio_format(&format)),
        hover: optional_bool(value, "hover", base.hover),
        focus: optional_bool(value, "focus", base.focus),
        drag: value
            .optional("drag")
            .map_or(base.drag, |field| drag_state(&field)),
        automation: value
            .optional("automation")
            .map_or(base.automation, |field| automation_state(&field)),
        entry_open: optional_bool(value, "entryOpen", base.entry_open),
        drag_start_value: override_f(value, "dragStartValue", base.drag_start_value),
        drag_start_position: override_f(value, "dragStartPosition", base.drag_start_position),
        disabled: optional_bool(value, "disabled", base.disabled),
    }
}

fn knob_context(value: &Fixture<'_>) -> KnobContext {
    let defaults = KnobContext::default();
    KnobContext {
        base: audio_value_context(value),
        drag_mode: value
            .optional("dragMode")
            .map_or(defaults.drag_mode, |mode| {
                mode.parse(&[
                    ("circular", KnobDragMode::Circular),
                    ("vertical", KnobDragMode::Vertical),
                ])
            }),
        drag_sensitivity: override_f(value, "dragSensitivity", defaults.drag_sensitivity),
    }
}

fn fader_context(value: &Fixture<'_>) -> FaderContext {
    let defaults = FaderContext::default();
    FaderContext {
        base: audio_value_context(value),
        orientation: fader_orientation(value),
        detents: value.optional("detents").map_or(defaults.detents, |field| {
            field.array().iter().map(Fixture::number).collect()
        }),
        detent_snap: override_f(value, "detentSnap", defaults.detent_snap),
    }
}

fn fader_orientation(value: &Fixture<'_>) -> FaderOrientation {
    value
        .optional("orientation")
        .map_or(FaderOrientation::Vertical, |orientation| {
            orientation.parse(&[
                ("horizontal", FaderOrientation::Horizontal),
                ("vertical", FaderOrientation::Vertical),
            ])
        })
}

fn xy_pad_context(value: &Fixture<'_>) -> XYPadContext {
    let base = XYPadContext::default();
    XYPadContext {
        x: override_f(value, "x", base.x),
        y: override_f(value, "y", base.y),
        min_x: override_f(value, "minX", base.min_x),
        max_x: override_f(value, "maxX", base.max_x),
        min_y: override_f(value, "minY", base.min_y),
        max_y: override_f(value, "maxY", base.max_y),
        law_x: value
            .optional("lawX")
            .map_or(base.law_x, |law| audio_law(&law)),
        law_y: value
            .optional("lawY")
            .map_or(base.law_y, |law| audio_law(&law)),
        default_x: override_f(value, "defaultX", base.default_x),
        default_y: override_f(value, "defaultY", base.default_y),
        keyboard_step_x: override_f(value, "keyboardStepX", base.keyboard_step_x),
        keyboard_step_y: override_f(value, "keyboardStepY", base.keyboard_step_y),
        hover: optional_bool(value, "hover", base.hover),
        focus: optional_bool(value, "focus", base.focus),
        drag: value
            .optional("drag")
            .map_or(base.drag, |field| drag_state(&field)),
        automation: value
            .optional("automation")
            .map_or(base.automation, |field| automation_state(&field)),
        drag_start_x: override_f(value, "dragStartX", base.drag_start_x),
        drag_start_y: override_f(value, "dragStartY", base.drag_start_y),
        drag_start_norm_x: override_f(value, "dragStartNormX", base.drag_start_norm_x),
        drag_start_norm_y: override_f(value, "dragStartNormY", base.drag_start_norm_y),
        disabled: optional_bool(value, "disabled", base.disabled),
    }
}

fn value_bound(value: &Fixture<'_>) -> ValueBound {
    match value.string() {
        "min" => ValueBound::Min,
        "max" => ValueBound::Max,
        other => value.fail(&format!("unknown bound {other}")),
    }
}

fn xy_pad_axis(value: &Fixture<'_>) -> XYPadAxis {
    match value.string() {
        "x" => XYPadAxis::X,
        "y" => XYPadAxis::Y,
        other => value.fail(&format!("unknown axis {other}")),
    }
}

fn audio_direction(value: &Fixture<'_>) -> i8 {
    i8::try_from(value.integer()).unwrap_or_else(|_| value.fail("direction outside i8 range"))
}

fn audio_value_event(value: &Fixture<'_>) -> AudioValueEvent {
    let fine = optional_bool(value, "fine", false);
    match s(value, "type") {
        "HOVER" => AudioValueEvent::Hover {
            value: b(value, "value"),
        },
        "FOCUS" => AudioValueEvent::Focus {
            value: b(value, "value"),
        },
        "SET_AUTOMATION" => AudioValueEvent::SetAutomation {
            value: automation_state(&value.get("value")),
        },
        "SET_VALUE" => AudioValueEvent::SetValue {
            value: f(value, "value"),
        },
        "DRAG_BEGIN" => AudioValueEvent::DragBegin {
            position: f(value, "position"),
            fine,
        },
        "DRAG_MOVE" => AudioValueEvent::DragMove {
            position: f(value, "position"),
            fine,
        },
        "DRAG_SET_NORM" => AudioValueEvent::DragSetNorm {
            value_norm: f(value, "valueNorm"),
            fine,
        },
        "DRAG_END" => AudioValueEvent::DragEnd,
        "DRAG_CANCEL" => AudioValueEvent::DragCancel,
        "WHEEL" => AudioValueEvent::Wheel {
            direction: audio_direction(&value.get("direction")),
            fine,
        },
        "RESET" => AudioValueEvent::Reset,
        "KEY_NUDGE" => AudioValueEvent::KeyNudge {
            direction: audio_direction(&value.get("direction")),
            multiplier: override_f(value, "multiplier", 1.0),
            fine,
        },
        "KEY_BOUND" => AudioValueEvent::KeyBound {
            bound: value_bound(&value.get("bound")),
        },
        "ENTRY_OPEN" => AudioValueEvent::EntryOpen,
        "ENTRY_CANCEL" => AudioValueEvent::EntryCancel,
        "ENTRY_COMMIT" => AudioValueEvent::EntryCommit {
            text: s(value, "text").to_string(),
        },
        other => value.fail(&format!("unknown audio value event {other}")),
    }
}

fn xy_pad_event(value: &Fixture<'_>) -> XYPadEvent {
    let fine = optional_bool(value, "fine", false);
    match s(value, "type") {
        "SET_VALUES" => XYPadEvent::SetValues {
            x: f(value, "x"),
            y: f(value, "y"),
        },
        "HOVER" => XYPadEvent::Hover {
            value: b(value, "value"),
        },
        "FOCUS" => XYPadEvent::Focus {
            value: b(value, "value"),
        },
        "SET_AUTOMATION" => XYPadEvent::SetAutomation {
            value: automation_state(&value.get("value")),
        },
        "DRAG_BEGIN" => XYPadEvent::DragBegin {
            x_norm: f(value, "xNorm"),
            y_norm: f(value, "yNorm"),
            fine,
        },
        "DRAG_MOVE" => XYPadEvent::DragMove {
            x_norm: f(value, "xNorm"),
            y_norm: f(value, "yNorm"),
            fine,
        },
        "DRAG_END" => XYPadEvent::DragEnd,
        "DRAG_CANCEL" => XYPadEvent::DragCancel,
        "RESET" => XYPadEvent::Reset,
        "NUDGE" => XYPadEvent::Nudge {
            axis: xy_pad_axis(&value.get("axis")),
            direction: audio_direction(&value.get("direction")),
            multiplier: override_f(value, "multiplier", 1.0),
            fine,
        },
        "BOUND" => XYPadEvent::Bound {
            axis: xy_pad_axis(&value.get("axis")),
            bound: value_bound(&value.get("bound")),
        },
        other => value.fail(&format!("unknown xy pad event {other}")),
    }
}

fn audio_value_effect_json(effect: &AudioValueEffect) -> Value {
    match effect {
        AudioValueEffect::ValueChange(value) => {
            json!({ "type": "emitValueChange", "value": value })
        }
        AudioValueEffect::ValueCommit(value) => {
            json!({ "type": "emitValueCommit", "value": value })
        }
        AudioValueEffect::GestureBegin => json!({ "type": "beginGesture" }),
        AudioValueEffect::GestureEnd => json!({ "type": "endGesture" }),
        AudioValueEffect::RequestEntryFocus => json!({ "type": "requestEntryFocus" }),
    }
}

fn xy_pad_effect_json(effect: &XYPadEffect) -> Value {
    match effect {
        XYPadEffect::ValueChange(x, y) => json!({ "type": "emitValueChange", "x": x, "y": y }),
        XYPadEffect::ValueCommit(x, y) => json!({ "type": "emitValueCommit", "x": x, "y": y }),
        XYPadEffect::GestureBegin => json!({ "type": "beginGesture" }),
        XYPadEffect::GestureEnd => json!({ "type": "endGesture" }),
    }
}

fn assert_audio_step(step: &Fixture<'_>, actual_effects: Vec<Value>, actual_context: Value) {
    step.shape(&["event", "effects", "context"]);
    assert_effects(step, actual_effects);
    if let Some(expected) = step.optional("context") {
        expected.assert_fields(&actual_context);
    }
}

fn scalar_context_json(context: &AudioValueContext) -> Value {
    json!({
        "value": context.value,
        "drag": drag_state_json(context.drag),
        "entryOpen": context.entry_open,
        "hover": context.hover,
        "focus": context.focus,
        "automation": automation_state_json(context.automation),
        "dragStartValue": context.drag_start_value,
        "dragStartPosition": context.drag_start_position,
    })
}

fn point_from(value: &Fixture<'_>) -> AudioPoint {
    AudioPoint {
        x: f(value, "x"),
        y: f(value, "y"),
    }
}

fn rect_from(value: &Fixture<'_>) -> AudioRect {
    AudioRect {
        left: f(value, "left"),
        top: f(value, "top"),
        width: f(value, "width"),
        height: f(value, "height"),
    }
}

fn audio_controls_conformance(group: &Fixture<'_>) {
    let [description, knob, fader, xy_pad, geometry] =
        group.groups(["description", "knob", "fader", "xyPad", "geometry"]);
    description.string();

    for case in &knob.named_rows() {
        let mut context = knob_context(&case.get("context"));

        for step in &case.get("steps").rows() {
            let (next, effects) = knob_transition(context, audio_value_event(&step.get("event")));
            assert_audio_step(
                step,
                effects.iter().map(audio_value_effect_json).collect(),
                scalar_context_json(&next.base),
            );
            context = next;
        }
    }

    for case in &fader.named_rows() {
        let mut context = fader_context(&case.get("context"));

        for step in &case.get("steps").rows() {
            let (next, effects) = fader_transition(context, audio_value_event(&step.get("event")));
            assert_audio_step(
                step,
                effects.iter().map(audio_value_effect_json).collect(),
                scalar_context_json(&next.base),
            );
            context = next;
        }
    }

    for case in &xy_pad.named_rows() {
        let mut context = xy_pad_context(&case.get("context"));

        for step in &case.get("steps").rows() {
            let (next, effects) = xy_pad_transition(context, xy_pad_event(&step.get("event")));
            let actual_context = json!({
                "x": next.x,
                "y": next.y,
                "drag": drag_state_json(next.drag),
                "hover": next.hover,
                "focus": next.focus,
                "automation": automation_state_json(next.automation),
            });
            assert_audio_step(
                step,
                effects.iter().map(xy_pad_effect_json).collect(),
                actual_context,
            );
            context = next;
        }
    }

    let [knob, fader, xy_pad, hit_test] = geometry.groups(["knob", "fader", "xyPad", "hitTest"]);
    for case in &knob.named_rows() {
        case.assert_eq(
            "expect",
            json!(knob_point_to_norm(
                point_from(&case.get("point")),
                rect_from(&case.get("rect"))
            )),
        );
    }

    for case in &fader.named_rows() {
        case.assert_eq(
            "expect",
            json!(fader_point_to_norm(
                point_from(&case.get("point")),
                rect_from(&case.get("rect")),
                fader_orientation(case),
            )),
        );
    }

    for case in &xy_pad.named_rows() {
        let (x_norm, y_norm) =
            xy_pad_point_to_norm(point_from(&case.get("point")), rect_from(&case.get("rect")));
        case.assert_eq("expect", json!({ "xNorm": x_norm, "yNorm": y_norm }));
    }

    for case in &hit_test.named_rows() {
        let point = point_from(&case.get("point"));
        let rect = rect_from(&case.get("rect"));
        let hit = match s(case, "shape") {
            "circle" => hit_test_circle(point, rect),
            "rect" => hit_test_rect(point, rect),
            other => case.fail(&format!("unknown hit-test shape {other}")),
        };
        case.assert_eq("expect", json!(hit));
    }
}

#[path = "integration_conformance.rs"]
mod integration_conformance;

#[test]
#[should_panic(expected = "unknown field order")]
fn unsupported_machine_expectation_is_rejected() {
    let value = json!({ "expect": { "effects": [], "context": {}, "order": [] } });
    assert_case(
        &document(&value, "malformed"),
        vec![],
        None,
        Some(json!({})),
    );
}

fn assert_active_option_expectation_rejected(expect: Value) {
    let value = json!([{
        "name": "malformed expectation",
        "context": { "items": [{ "value": "a" }], "activeValue": null },
        "event": { "type": "MOVE", "movement": "first" },
        "expect": expect,
    }]);
    active_option_conformance(&document(&value, "malformed"));
}

#[test]
#[should_panic(expected = "requires context")]
fn active_option_requires_context_expectation() {
    assert_active_option_expectation_rejected(json!({ "effects": [] }));
}

#[test]
#[should_panic(expected = "requires context")]
fn listbox_requires_context_expectation() {
    let mut value: Value = serde_json::from_str(include_str!("../vectors/machines.json"))
        .expect("checked-in machine vectors are valid JSON");
    value["listbox"][0]["expect"]
        .as_object_mut()
        .expect("listbox expectation is an object")
        .remove("context");
    listbox_conformance(&document(&value["listbox"], "malformed/listbox"));
}

#[test]
#[should_panic(expected = "expected a non-empty object")]
fn empty_context_expectation_is_rejected() {
    assert_active_option_expectation_rejected(json!({ "context": {}, "effects": [] }));
}

#[test]
#[should_panic(expected = "expected an object")]
fn non_object_context_expectation_is_rejected() {
    assert_active_option_expectation_rejected(json!({ "context": [], "effects": [] }));
}

#[test]
#[should_panic(expected = "unknown field unexpected")]
fn unknown_expectation_field_is_rejected() {
    assert_active_option_expectation_rejected(json!({
        "context": { "activeValue": "a" },
        "effects": [],
        "unexpected": true,
    }));
}

#[test]
#[should_panic(expected = "missing field effects")]
fn missing_effects_expectation_is_rejected() {
    assert_active_option_expectation_rejected(json!({ "context": { "activeValue": "a" } }));
}

#[test]
#[should_panic(expected = "unknown field context")]
fn drag_drop_arbitration_rejects_unsupported_expectations() {
    let mut value: Value = serde_json::from_str(include_str!("../vectors/machines.json"))
        .expect("checked-in machine vectors are valid JSON");
    value["dragDrop"]["arbitration"][0]["expect"]["context"] = json!({});
    drag_drop_conformance(&document(&value["dragDrop"], "malformed/dragDrop"));
}
