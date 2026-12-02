//! CodeInput — segmented code entry with visual digit slots.
//!
//! Contract: `docs/contracts/components/code-input.md`
//!
//! Runtime gaps (noted): the real/hidden input, paste, autofill, one-time-code
//! autocomplete, slot-click caret placement and the text caret are host/engine
//! concerns. This builder renders the slot grid, the distributed value, the
//! active-slot highlight, and the error label.

use poodle_headless::text_input::CodeInputAlphabet;
use poodle_node::{
    CrossAxisAlignment, LayoutDirection, LayoutSizing, MainAxisAlignment, Node, NodeRole,
    ShadowLayer, TextAlign,
};
use poodle_specs::{CodeInputCompletion, CodeInputSpec, ControlDensity, ValidationState};

use crate::color::with_alpha;
use crate::context::RenderContext;
use crate::presentation::{code_input_slot_font_rem, code_input_slot_size_rem, rem_to_px};

fn code_input_alphabet(numbers_only: bool) -> CodeInputAlphabet {
    if numbers_only {
        CodeInputAlphabet::AsciiDigits
    } else {
        CodeInputAlphabet::Text
    }
}

/// Ordered input intent for a controlled CodeInput reducer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CodeInputIntent {
    Key(String),
    Paste(String),
}

/// Apply one [`CodeInputIntent`] against live session state (`value`, `selection`).
/// Returns `true` when the transition completes a full code.
pub fn apply_code_input_intent(
    value: &mut String,
    selection: &mut (usize, usize),
    length: usize,
    numbers_only: bool,
    intent: CodeInputIntent,
) -> bool {
    let alphabet = code_input_alphabet(numbers_only);
    match intent {
        CodeInputIntent::Key(key) => {
            let Some((next, next_selection)) = poodle_headless::text_input::code_transition(
                value, *selection, &key, length, alphabet,
            ) else {
                return false;
            };
            let changed = next != *value;
            *selection = next_selection;
            if changed {
                *value = next;
                value.chars().count() == length
            } else {
                false
            }
        }
        CodeInputIntent::Paste(text) => {
            let next = poodle_headless::text_input::code_paste(&text, length, alphabet);
            if next == *value {
                return false;
            }
            let len = next.chars().count();
            *value = next;
            *selection = (len, len);
            len == length
        }
    }
}

/// Host callbacks.
///
/// `on_value_change` reports the sanitized code on every keystroke;
/// `on_complete` fires the moment it reaches `length`, which is the whole point
/// of a one-time-code field — the host submits without a button.
#[derive(Default)]
pub struct CodeInputHandlers {
    pub on_value_change: Option<poodle_node::TextChangeHandler>,
    pub on_complete: Option<poodle_node::TextChangeHandler>,
    /// Where the caret moved to, as character indices. Host state on the Rust
    /// targets, the same as `TextInputHandlers::on_selection_change`.
    pub on_selection_change: Option<std::sync::Arc<dyn Fn(usize, usize) + Send + Sync>>,
    /// Ordered input intents emitted without computing against the painted spec.
    pub on_intent: Option<std::sync::Arc<dyn Fn(CodeInputIntent) + Send + Sync>>,
}

pub fn code_input(spec: &CodeInputSpec, ctx: &RenderContext<'_>) -> Node {
    code_input_with_handlers(spec, ctx, CodeInputHandlers::default())
}

/// Render a code input that can actually be typed into.
///
/// The contract's web target hides a real `<input>` behind the slots and lets
/// the browser own typing. There is no such input here, so the slot row itself
/// takes focus and the keys, and the slots stay pure visuals — the same
/// division, reached differently.
pub fn code_input_with_handlers(
    spec: &CodeInputSpec,
    ctx: &RenderContext<'_>,
    handlers: CodeInputHandlers,
) -> Node {
    let theme = ctx.theme();
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);
    let validation = spec.effective_validation_state();
    let is_invalid = validation == ValidationState::Invalid;
    let accessible_name = spec
        .aria_label
        .as_deref()
        .filter(|label| !label.is_empty())
        .unwrap_or(&spec.label)
        .to_string();

    // ── Token resolution ──
    let surface = theme.resolve_color("color.background.surface");
    let text_primary = theme.resolve_color("color.text.primary");
    let text_secondary = theme.resolve_color("color.text.secondary");
    let border_default = theme.resolve_color("color.border.default");
    let accent_border = theme.resolve_color("color.accent.line");
    let focus_ring = theme.resolve_color("color.accent.focusRing");
    let danger = theme.resolve_color("color.status.danger");
    let success = theme.resolve_color("color.status.success");
    let radius = theme.resolve_radius("radius.control");

    // Contract §7: only the invalid case (or an error) changes slot colors.
    let slot_border = if is_invalid { danger } else { border_default };
    let active_border = if is_invalid { danger } else { accent_border };
    let active_ring = if is_invalid { danger } else { focus_ring };

    // ── Sizing (contract §7) ──
    // Slots are square at every size; font follows the slot font ladder.
    let slot_size = rem_to_px(code_input_slot_size_rem(effective_size));
    let font_size = rem_to_px(code_input_slot_font_rem(effective_size));
    let border_width = rem_to_px(0.0625); // 1px = 0.0625rem, contract border width
                                          // Inter-slot gap: compact space.inline.xs, default space.inline.sm,
                                          // comfortable space.inline.md.
    let gap = match density {
        ControlDensity::Compact => theme.resolve_space("space.inline.xs"),
        ControlDensity::Default => theme.resolve_space("space.inline.sm"),
        ControlDensity::Comfortable => theme.resolve_space("space.inline.md"),
    };
    // ── Explicit visual groups (contract §7) ──
    // Break positions come from the spec's explicit partition of `length`
    // (`--group-end` margin at every group end); the old inferred 3+3 split is
    // gone. The separator renders at the same boundaries, presentation-only.
    let group_ends = spec.group_end_indices();
    let split_margin = theme.resolve_space("space.inline.md");
    let has_separator = spec.separator.as_deref().is_some_and(|s| !s.is_empty());

    // ── Distribute the sanitized value across slots (per numbers_only) ──
    let chars = spec.sanitized_chars();

    // ── Root container ──
    let mut row = Node::container();
    row.masked = spec.mask;
    row.style.descriptor.layout.direction = LayoutDirection::Row;
    row.style.descriptor.layout.spacing.gap = gap;
    row.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
    row.a11y.role = Some(NodeRole::TextInput);
    row.a11y.label = Some(accessible_name.clone());
    if !spec.mask && !spec.current_value().is_empty() {
        row.a11y.value_text = Some(spec.current_value().to_owned());
    }
    row.interaction.disabled = spec.is_disabled;
    row.interaction.focusable = !spec.is_disabled;

    // The old tier keeps the component label, slot row, and supporting copy
    // in one column. Keeping that wrapper is part of the visual contract.
    // The active slot follows the caret, not the value length: clicking slot 1
    // of a filled code has to highlight slot 1.
    let (caret_start, caret_end) = spec.selection_range();
    let active_idx = caret_start.min(spec.length.saturating_sub(1));

    // ── Visual slots ──
    for i in 0..spec.length {
        let ch = chars.get(i).copied();
        // Active slot = the next empty slot, or the final slot when complete.
        let is_active = i == active_idx && !spec.is_disabled;
        let display_text = match ch {
            Some(_) if spec.mask => "\u{2022}".to_string(),
            Some(c) => c.to_string(),
            None => String::new(),
        };

        let slot_text_color = if ch.is_some() {
            text_primary
        } else {
            text_secondary
        };

        let mut slot = Node::container();
        {
            let s = &mut slot.style;
            s.descriptor.layout.width = LayoutSizing::Fixed(slot_size);
            s.descriptor.layout.height = LayoutSizing::Fixed(slot_size);
            let c = &mut s.descriptor.corner_radii;
            c.top_left = radius;
            c.top_right = radius;
            c.bottom_right = radius;
            c.bottom_left = radius;
            s.descriptor.background = Some(surface);
            s.descriptor.border.width = border_width;
            s.descriptor.border.color = if is_active {
                active_border
            } else {
                slot_border
            };
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
            if is_active {
                s.shadow_layers = vec![ShadowLayer {
                    offset_x: 0.0,
                    offset_y: 0.0,
                    blur: 0.0,
                    spread: rem_to_px(0.125),
                    color: with_alpha(active_ring, active_ring.3 * 0.28),
                    inset: false,
                }];
            }
            // Explicit group ends: the margin applies at every group boundary,
            // not at an inferred split.
            if group_ends.contains(&i) {
                s.descriptor.layout.spacing.margin.right = split_margin;
            }
        }

        // Slot value uses the code font family (contract §7).
        let mut value = Node::text(&display_text);
        {
            let s = &mut value.style;
            s.text_size = Some(font_size);
            s.descriptor.text_color = Some(slot_text_color);
            s.text_weight = Some(600);
            s.text_align = Some(TextAlign::Center);
        }

        // Clicking a slot puts the caret there — and selects that character
        // when the slot is filled, so the next keystroke replaces it in place.
        // The rule is `code_slot_selection`, shared with the web target.
        if !spec.is_disabled {
            if let Some(on_selection_change) = handlers.on_selection_change.clone() {
                let filled = chars.len();
                slot.style.descriptor.cursor = poodle_node::CursorHint::Pointer;
                slot.interaction.on_activate = Some(std::sync::Arc::new(move || {
                    let (start, end) = poodle_headless::text_input::code_slot_selection(i, filled);
                    on_selection_change(start, end);
                }));
            }
        }

        row = row.child(slot.child(value));

        // Presentation-only group separator at each valid boundary: code
        // typography in secondary text, never part of the accessible value.
        if has_separator && group_ends.contains(&i) {
            let mut sep = Node::text(spec.separator.as_deref().unwrap_or_default());
            sep.style.text_size = Some(font_size);
            sep.style.descriptor.text_color = Some(text_secondary);
            sep.style.text_weight = Some(600);
            row = row.child(sep);
        }
    }

    // ── Completion result (contract §7) ──
    // The tick/cross follows the last slot or group separator, belongs to the
    // exact value the check ran against (stale results never render), and
    // carries the polite check-passed/check-failed status label.
    if let Some(completion) = spec.visible_completion() {
        let (icon, color, status) = match completion {
            CodeInputCompletion::Passed(_) => ("check", success, "Code check passed"),
            CodeInputCompletion::Failed(_) => ("x", danger, "Code check failed"),
        };
        let mut indicator = Node::icon(icon, font_size);
        indicator.style.descriptor.text_color = Some(color);
        indicator.a11y.label = Some(status.to_string());
        row = row.child(indicator);
    }

    // Keys land on the slot row, not on any one slot: the value is one string
    // and the active slot is derived from its length, so there is nothing
    // per-slot to dispatch to.
    if !spec.is_disabled
        && (handlers.on_value_change.is_some()
            || handlers.on_complete.is_some()
            || handlers.on_intent.is_some())
    {
        row.interaction.focusable = true;
        let value = spec.current_value().to_string();
        let length = spec.length;
        let alphabet = code_input_alphabet(spec.numbers_only);
        let on_value_change = handlers.on_value_change.clone();
        let on_complete = handlers.on_complete.clone();
        let selection = (caret_start, caret_end);
        let on_selection_change = handlers.on_selection_change.clone();
        let on_intent = handlers.on_intent.clone();
        row.interaction.on_edit_key = Some(std::sync::Arc::new(move |key: &str, _mods| {
            if let Some(intent) = &on_intent {
                intent(CodeInputIntent::Key(key.to_string()));
            }
            if on_value_change.is_none() && on_complete.is_none() && on_selection_change.is_none() {
                return;
            }
            let Some((next, next_selection)) = poodle_headless::text_input::code_transition(
                &value, selection, key, length, alphabet,
            ) else {
                return;
            };
            if next != value {
                if let Some(handler) = &on_value_change {
                    handler(&next);
                }
                // Completion is a distinct event, and it fires on the
                // transition *into* a full code — not on every keystroke that
                // leaves it full.
                if next.chars().count() == length {
                    if let Some(handler) = &on_complete {
                        handler(&next);
                    }
                }
            }
            // Reported even when the value did not change: the arrows move the
            // caret and nothing else.
            if next_selection != selection {
                if let Some(handler) = &on_selection_change {
                    handler(next_selection.0, next_selection.1);
                }
            }
        }));
        // Paste arrives as content rather than a keystroke, and a one-time code
        // is far more often pasted than typed.
        let paste_value = spec.current_value().to_string();
        let on_value_change = handlers.on_value_change.clone();
        let on_complete = handlers.on_complete;
        let on_intent = handlers.on_intent;
        row.interaction.on_edit_insert = Some(std::sync::Arc::new(move |text: &str| {
            if let Some(intent) = &on_intent {
                intent(CodeInputIntent::Paste(text.to_string()));
            }
            if on_value_change.is_none() && on_complete.is_none() {
                return;
            }
            let next = poodle_headless::text_input::code_paste(text, length, alphabet);
            if next == paste_value {
                return;
            }
            if let Some(handler) = &on_value_change {
                handler(&next);
            }
            if next.chars().count() == length {
                if let Some(handler) = &on_complete {
                    handler(&next);
                }
            }
        }));
    }

    let mut outer = Node::container();
    {
        let s = &mut outer.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.descriptor.layout.spacing.gap = theme.resolve_space("space.inline.sm");
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Start;
    }
    if !spec.label.is_empty() {
        let mut label = Node::text(spec.label.as_str());
        label.style.text_size = Some(rem_to_px(crate::presentation::size_font_rem(
            effective_size,
        )));
        label.style.text_weight = Some(500);
        label.style.descriptor.text_color = Some(text_primary);
        outer = outer.child(label);
    }
    outer = outer.child(row);

    if let Some(ref hint) = spec.hint {
        if spec.error.is_none() {
            let mut hint_node = Node::text(hint.as_str());
            hint_node.style.text_size = Some(theme.resolve_space("typography.label.size"));
            hint_node.style.descriptor.text_color = Some(text_secondary);
            outer = outer.child(hint_node);
        }
    }
    if let Some(ref error) = spec.error {
        let mut error_label = Node::text(error.as_str());
        error_label.style.text_size = Some(theme.resolve_space("typography.label.size"));
        error_label.style.descriptor.text_color = Some(danger);
        outer = outer.child(error_label);
    }

    // ── Disabled state ──
    if spec.is_disabled {
        outer.style.descriptor.opacity = theme.resolve_opacity("state.opacity.disabled");
        outer.interaction.disabled = true;
    }

    outer.a11y.role = Some(NodeRole::Group);
    outer.a11y.label = Some(accessible_name);
    outer
}

#[cfg(test)]
mod tests {
    use super::*;

    use crate::test_support::test_theme as theme;

    #[test]
    fn masked_code_paints_bullets_and_withholds_its_accessible_value() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = CodeInputSpec::new().with_length(4).with_value("7294");
        fn input_row(node: &Node) -> &Node {
            node.find(&|n| n.a11y.role == Some(NodeRole::TextInput))
                .expect("accessible input row")
        }
        let plain = code_input(&spec, &ctx);
        assert_eq!(input_row(&plain).a11y.value_text.as_deref(), Some("7294"));

        let node = code_input(&spec.with_mask(true), &ctx);
        let masked = input_row(&node);
        assert!(masked.masked);
        assert_eq!(masked.a11y.value_text, None);
        assert_eq!(masked.texts(), ["•", "•", "•", "•"]);
        assert!(!format!("{masked:?} {:?}", masked.a11y).contains("7294"));
    }

    fn typed(spec: &CodeInputSpec, key: &str) -> (Vec<String>, Vec<String>) {
        let changes = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let completes = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let c = std::sync::Arc::clone(&changes);
        let k = std::sync::Arc::clone(&completes);
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(
            spec,
            &ctx,
            CodeInputHandlers {
                on_value_change: Some(std::sync::Arc::new(move |v: &str| {
                    c.lock().unwrap().push(v.to_string())
                })),
                on_complete: Some(std::sync::Arc::new(move |v: &str| {
                    k.lock().unwrap().push(v.to_string())
                })),
                ..CodeInputHandlers::default()
            },
        );
        let row = node
            .find(&|n| n.interaction.on_edit_key.is_some())
            .expect("something takes the keys");
        (row.interaction.on_edit_key.as_ref().unwrap())(key, poodle_node::NodeModifiers::default());
        let changes = changes.lock().unwrap().clone();
        let completes = completes.lock().unwrap().clone();
        (changes, completes)
    }

    /// The row takes focus and the keys; the slots stay visuals. Focusing a
    /// slot would mean six focus stops for one value.
    #[test]
    fn the_slot_row_takes_the_keys_and_no_slot_does() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(
            &CodeInputSpec::new().with_length(4),
            &ctx,
            CodeInputHandlers {
                on_value_change: Some(std::sync::Arc::new(|_| {})),
                ..CodeInputHandlers::default()
            },
        );
        fn count_keys(n: &Node) -> usize {
            usize::from(n.interaction.on_edit_key.is_some())
                + n.children.iter().map(count_keys).sum::<usize>()
        }
        assert_eq!(count_keys(&node), 1);
    }

    #[test]
    fn a_digit_appends_and_the_last_one_completes() {
        let spec = CodeInputSpec::new().with_length(4).with_value("12");
        let (changes, completes) = typed(&spec, "3");
        assert_eq!(changes, vec!["123".to_string()]);
        assert!(completes.is_empty(), "three of four is not complete");

        let spec = CodeInputSpec::new().with_length(4).with_value("123");
        let (changes, completes) = typed(&spec, "4");
        assert_eq!(changes, vec!["1234".to_string()]);
        assert_eq!(completes, vec!["1234".to_string()]);
    }

    /// A key that changes nothing reports nothing.
    #[test]
    fn keys_that_change_nothing_report_nothing() {
        let spec = CodeInputSpec::new().with_length(4);
        let (changes, _) = typed(&spec, "backspace");
        assert!(changes.is_empty(), "backspace on an empty code");

        // A letter in a digits-only code is consumed and discarded.
        let spec = CodeInputSpec::new().with_length(4).with_value("12");
        let (changes, _) = typed(&spec, "q");
        assert!(
            changes.is_empty(),
            "a letter cannot enter a digits-only code"
        );
    }

    /// A full code keeps its caret on the last slot, so a further digit
    /// *replaces* that slot — the web target's rule, ported rather than
    /// reinvented. It reports a change, and completion again, because the code
    /// is still full and its value is different.
    #[test]
    fn typing_into_a_full_code_overwrites_the_last_slot() {
        let spec = CodeInputSpec::new().with_length(4).with_value("1234");
        let (changes, completes) = typed(&spec, "5");
        assert_eq!(changes, vec!["1235".to_string()]);
        assert_eq!(completes, vec!["1235".to_string()]);
    }

    /// Clicking a filled slot selects that character, so the next keystroke
    /// replaces it in place rather than appending.
    #[test]
    fn clicking_a_filled_slot_selects_its_character() {
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = std::sync::Arc::clone(&seen);
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(
            &CodeInputSpec::new().with_length(4).with_value("12"),
            &ctx,
            CodeInputHandlers {
                on_selection_change: Some(std::sync::Arc::new(move |a, b| {
                    sink.lock().unwrap().push((a, b))
                })),
                ..CodeInputHandlers::default()
            },
        );
        fn slots<'a>(n: &'a Node, out: &mut Vec<&'a Node>) {
            if n.interaction.on_activate.is_some() {
                out.push(n);
            }
            for c in &n.children {
                slots(c, out);
            }
        }
        let mut found = Vec::new();
        slots(&node, &mut found);
        assert_eq!(found.len(), 4, "every slot is clickable");

        (found[1].interaction.on_activate.as_ref().unwrap())();
        assert_eq!(seen.lock().unwrap().last().copied(), Some((1, 2)), "filled");
        (found[3].interaction.on_activate.as_ref().unwrap())();
        assert_eq!(
            seen.lock().unwrap().last().copied(),
            Some((2, 2)),
            "past the value: collapsed at the end"
        );
    }

    #[test]
    fn a_disabled_code_input_takes_no_keys() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(
            &CodeInputSpec::new().with_length(4).with_disabled(true),
            &ctx,
            CodeInputHandlers {
                on_value_change: Some(std::sync::Arc::new(|_| {})),
                ..CodeInputHandlers::default()
            },
        );
        assert!(node
            .find(&|n| n.interaction.on_edit_key.is_some())
            .is_none());
    }

    /// Paste is how a one-time code usually arrives, and it completes too.
    #[test]
    fn pasting_a_code_fills_it_and_completes() {
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = std::sync::Arc::clone(&seen);
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(
            &CodeInputSpec::new().with_length(6),
            &ctx,
            CodeInputHandlers {
                on_complete: Some(std::sync::Arc::new(move |v: &str| {
                    sink.lock().unwrap().push(v.to_string())
                })),
                ..CodeInputHandlers::default()
            },
        );
        let row = node
            .find(&|n| n.interaction.on_edit_insert.is_some())
            .expect("paste target");
        (row.interaction.on_edit_insert.as_ref().unwrap())("123-456");
        assert_eq!(*seen.lock().unwrap(), vec!["123456".to_string()]);
    }

    /// The group-end margin applies only at explicit partition boundaries.
    /// A six-character input without `groups` has no break anywhere.
    #[test]
    fn group_margins_follow_explicit_partitions_only() {
        fn margin_rights(spec: &CodeInputSpec) -> Vec<usize> {
            let theme = theme();
            let ctx = RenderContext::new(&theme);
            let node = code_input_with_handlers(spec, &ctx, CodeInputHandlers::default());
            let row = node
                .find(&|n| n.interaction.on_edit_key.is_some() || n.interaction.focusable)
                .expect("slot row");
            row.children
                .iter()
                .enumerate()
                .filter(|(_, slot)| slot.style.descriptor.layout.spacing.margin.right > 0.0)
                .map(|(i, _)| i)
                .collect()
        }

        // No inference: length 6 without groups is uninterrupted.
        assert!(margin_rights(&CodeInputSpec::new().with_length(6)).is_empty());

        // Explicit 5x4: breaks after slots 4, 9, 14.
        let grouped = CodeInputSpec::new()
            .with_length(20)
            .with_groups([5, 5, 5, 5]);
        assert_eq!(margin_rights(&grouped), vec![4, 9, 14]);

        // Explicit 3+3: the break after slot 2, exactly where the old
        // inference put it — now because the caller said so.
        let split = CodeInputSpec::new().with_length(6).with_groups([3, 3]);
        assert_eq!(margin_rights(&split), vec![2]);

        // An invalid partition has no breaks.
        let invalid = CodeInputSpec::new().with_length(6).with_groups([2, 2]);
        assert!(margin_rights(&invalid).is_empty());
    }

    /// Separators render only at valid group boundaries, never without a
    /// valid multi-group pattern, and never enter the value.
    #[test]
    fn separators_follow_valid_group_boundaries() {
        fn separator_count(spec: &CodeInputSpec) -> usize {
            let theme = theme();
            let ctx = RenderContext::new(&theme);
            let node = code_input_with_handlers(spec, &ctx, CodeInputHandlers::default());
            fn count(n: &Node, out: &mut usize) {
                if matches!(&n.kind, poodle_node::NodeKind::Text { content } if content == "-") {
                    *out += 1;
                }
                for c in &n.children {
                    count(c, out);
                }
            }
            let mut out = 0;
            count(&node, &mut out);
            out
        }

        let grouped = CodeInputSpec::new()
            .with_length(20)
            .with_groups([5, 5, 5, 5]);
        assert_eq!(separator_count(&grouped), 0, "separator without separator");
        assert_eq!(
            separator_count(&grouped.clone().with_separator("-")),
            3,
            "one separator per boundary"
        );

        // A separator is ignored without a valid multi-group pattern.
        assert_eq!(
            separator_count(&CodeInputSpec::new().with_length(6).with_separator("-")),
            0
        );
        assert_eq!(
            separator_count(
                &CodeInputSpec::new()
                    .with_length(6)
                    .with_groups([2, 2])
                    .with_separator("-")
            ),
            0
        );
        // A separator never enters the value: the slots still distribute the
        // joined code (a licence key is arbitrary text, not digits).
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(
            &CodeInputSpec::new()
                .with_length(20)
                .with_groups([5, 5, 5, 5])
                .with_separator("-")
                .with_numbers_only(false)
                .with_value("ABCDEFGHIJKLMNOPQRST"),
            &ctx,
            CodeInputHandlers::default(),
        );
        let row = node.find(&|n| n.interaction.focusable).expect("slot row");
        let slot_chars: Vec<char> = row
            .children
            .iter()
            .filter_map(|slot| {
                slot.children.iter().find_map(|c| match &c.kind {
                    poodle_node::NodeKind::Text { content } => content.chars().next(),
                    _ => None,
                })
            })
            .collect();
        assert_eq!(slot_chars.len(), 20, "the joined value stays intact");
    }

    /// The completion tick/cross renders only for the exact value the check
    /// ran against; editing the code removes the indicator immediately.
    #[test]
    fn completion_indicator_renders_for_the_checked_value_only() {
        fn indicator(node: &Node) -> Option<(&str, &str)> {
            fn find(n: &Node) -> Option<(&str, &str)> {
                if let poodle_node::NodeKind::Icon { name, .. } = &n.kind {
                    if let Some(label) = n.a11y.label.as_deref() {
                        return Some((name.as_str(), label));
                    }
                }
                n.children.iter().find_map(find)
            }
            find(node)
        }

        let checked = CodeInputSpec::new()
            .with_length(6)
            .with_value("123456")
            .with_completion_result(CodeInputCompletion::Passed("123456".to_string()));
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = code_input_with_handlers(&checked, &ctx, CodeInputHandlers::default());
        assert_eq!(indicator(&node), Some(("check", "Code check passed")));

        let failed = checked
            .clone()
            .with_completion_result(CodeInputCompletion::Failed("123456".to_string()));
        let node = code_input_with_handlers(&failed, &ctx, CodeInputHandlers::default());
        assert_eq!(indicator(&node), Some(("x", "Code check failed")));

        // The value changed: the result no longer belongs to it.
        let edited = checked.clone().with_value("654321");
        let node = code_input_with_handlers(&edited, &ctx, CodeInputHandlers::default());
        assert_eq!(indicator(&node), None);

        // A short code has no indicator either.
        let partial = checked.clone().with_value("123");
        let node = code_input_with_handlers(&partial, &ctx, CodeInputHandlers::default());
        assert_eq!(indicator(&node), None);
    }
}
