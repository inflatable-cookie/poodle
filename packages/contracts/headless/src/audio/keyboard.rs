//! Musical keyboard geometry, note ownership, and input mapping.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeyboardOrientation {
    Horizontal,
    Vertical,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum KeyboardKeyLayout {
    #[default]
    Piano,
    EqualRows,
}

pub fn normalize_keyboard_row_height_px(height: f64) -> f64 {
    if height.is_finite() {
        height.max(1.0)
    } else {
        16.0
    }
}

pub fn normalize_keyboard_scroll_offset_px(offset: f64) -> f64 {
    if offset.is_finite() {
        offset.max(0.0)
    } else {
        0.0
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct KeyboardKeyVisualState {
    pub note: u8,
    pub black: bool,
    pub start_norm: f64,
    pub length_norm: f64,
    pub start_px: Option<f64>,
    pub length_px: Option<f64>,
    pub breadth_norm: f64,
    pub held: bool,
    pub externally_held: bool,
    pub velocity: Option<u8>,
    pub focused: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct KeyboardVisualState {
    pub orientation: KeyboardOrientation,
    pub key_layout: KeyboardKeyLayout,
    pub row_height_px: f64,
    pub scroll_offset_px: f64,
    pub first_note: u8,
    pub last_note: u8,
    pub octave_shift: i8,
    pub keys: Vec<KeyboardKeyVisualState>,
    pub held_notes: Vec<u8>,
    pub external_held_notes: Vec<u8>,
    pub enabled: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct KeyboardContext {
    pub first_note: u8,
    pub last_note: u8,
    pub orientation: KeyboardOrientation,
    pub key_layout: KeyboardKeyLayout,
    pub row_height_px: f64,
    pub scroll_offset_px: f64,
    pub octave_shift: i8,
    /// Base MIDI note for computer-key offsets (contract `computerBaseNote`, default 60).
    pub computer_base_note: u8,
    /// Key to semitone offset (contract `computerKeyMap`). Defaults to the
    /// chromatic A–K map; callers overlay extra or replacement entries.
    pub computer_key_map: Vec<(String, i16)>,
    pub active_inputs: Vec<(String, u8, u8)>,
    pub external_held_notes: Vec<u8>,
    pub focused_note: Option<u8>,
    pub disabled: bool,
}

impl Default for KeyboardContext {
    fn default() -> Self {
        Self {
            first_note: 48,
            last_note: 72,
            orientation: KeyboardOrientation::Horizontal,
            key_layout: KeyboardKeyLayout::Piano,
            row_height_px: 16.0,
            scroll_offset_px: 0.0,
            octave_shift: 0,
            computer_base_note: 60,
            computer_key_map: default_computer_key_map(),
            active_inputs: vec![],
            external_held_notes: vec![],
            focused_note: None,
            disabled: false,
        }
    }
}

/// Chromatic A–K computer-key map (contract §3 default `computerKeyMap`).
pub const DEFAULT_COMPUTER_KEY_MAP: &[(&str, i16)] = &[
    ("a", 0),
    ("w", 1),
    ("s", 2),
    ("e", 3),
    ("d", 4),
    ("f", 5),
    ("t", 6),
    ("g", 7),
    ("y", 8),
    ("h", 9),
    ("u", 10),
    ("j", 11),
    ("k", 12),
];

fn default_computer_key_map() -> Vec<(String, i16)> {
    DEFAULT_COMPUTER_KEY_MAP
        .iter()
        .map(|(key, offset)| ((*key).to_string(), *offset))
        .collect()
}

/// Defaults first, then caller entries. A later pair for the same key
/// replaces the default — same as core `{ ...DEFAULT, ...input.computerKeyMap }`.
pub fn merge_computer_key_map<K, I>(overrides: I) -> Vec<(String, i16)>
where
    I: IntoIterator<Item = (K, i16)>,
    K: Into<String>,
{
    let mut map = default_computer_key_map();
    for (key, offset) in overrides {
        let key = key.into();
        if let Some((_, existing)) = map
            .iter_mut()
            .find(|(name, _)| name.eq_ignore_ascii_case(&key))
        {
            *existing = offset;
        } else {
            map.push((key, offset));
        }
    }
    map
}

fn computer_key_offset(context: &KeyboardContext, key: &str) -> Option<i16> {
    context
        .computer_key_map
        .iter()
        .rev()
        .find(|(name, _)| name.eq_ignore_ascii_case(key))
        .map(|(_, offset)| *offset)
}

/// MIDI note for a computer key: `computerBaseNote + offset + octaveShift * 12`.
/// The offset comes from `KeyboardContext.computer_key_map` (default A–K).
/// Returns `None` when the key is unmapped or the computed note is outside
/// 0..=127. Svelte's PRESS path rejects the raw sum the same way — it does
/// not saturate into range.
pub fn keyboard_computer_note(context: &KeyboardContext, key: &str) -> Option<u8> {
    let offset = computer_key_offset(context, key)?;
    let note = i32::from(context.computer_base_note)
        + i32::from(offset)
        + i32::from(context.octave_shift) * 12;
    u8::try_from(note).ok().filter(|note| *note <= 127)
}

pub fn keyboard_computer_key_down(
    context: KeyboardContext,
    key: &str,
    velocity: u8,
    repeat: bool,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    let key = key.to_ascii_lowercase();
    let input = format!("key:{key}");
    if repeat || context.active_inputs.iter().any(|active| active.0 == input) {
        return (context, vec![]);
    }
    let Some(note) = keyboard_computer_note(&context, &key) else {
        return (context, vec![]);
    };
    keyboard_press(context, input, note, velocity)
}

pub fn keyboard_computer_key_up(
    context: KeyboardContext,
    key: &str,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    keyboard_release(context, &format!("key:{}", key.to_ascii_lowercase()))
}

#[derive(Clone, Debug, PartialEq)]
pub enum KeyboardEffect {
    NoteOn { note: u8, velocity: u8 },
    NoteOff { note: u8 },
}

pub fn keyboard_press(
    mut context: KeyboardContext,
    input: impl Into<String>,
    note: u8,
    velocity: u8,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    let (first, last) = keyboard_range(context.first_note, context.last_note);
    let input = input.into();
    if context.disabled
        || note < first
        || note > last
        || context.active_inputs.iter().any(|active| active.0 == input)
    {
        return (context, vec![]);
    }
    let held = context.active_inputs.iter().any(|active| active.1 == note);
    let velocity = velocity.clamp(1, 127);
    context.active_inputs.push((input, note, velocity));
    context.focused_note = Some(note);
    let effects = if held {
        vec![]
    } else {
        vec![KeyboardEffect::NoteOn { note, velocity }]
    };
    (context, effects)
}

pub fn keyboard_release(
    mut context: KeyboardContext,
    input: &str,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    let Some(index) = context
        .active_inputs
        .iter()
        .position(|active| active.0 == input)
    else {
        return (context, vec![]);
    };
    let note = context.active_inputs.remove(index).1;
    let effects = if context.active_inputs.iter().any(|active| active.1 == note) {
        vec![]
    } else {
        vec![KeyboardEffect::NoteOff { note }]
    };
    (context, effects)
}

pub fn keyboard_retarget(
    mut context: KeyboardContext,
    input: &str,
    note: Option<u8>,
    velocity: u8,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    if context.disabled {
        return keyboard_release(context, input);
    }
    if let (Some(active), Some(note)) = (
        context
            .active_inputs
            .iter_mut()
            .find(|active| active.0 == input),
        note,
    ) {
        if active.1 == note {
            active.2 = velocity.clamp(1, 127);
            context.focused_note = Some(note);
            return (context, vec![]);
        }
    }
    let (released, mut effects) = keyboard_release(context, input);
    let Some(note) = note else {
        return (released, effects);
    };
    let (pressed, press_effects) = keyboard_press(released, input, note, velocity);
    effects.extend(press_effects);
    (pressed, effects)
}

fn black_note(note: u8) -> bool {
    matches!(note % 12, 1 | 3 | 6 | 8 | 10)
}

fn keyboard_range(first: u8, last: u8) -> (u8, u8) {
    (first.min(last).min(127), first.max(last).min(127))
}

/// Map pointer depth to MIDI velocity. A NaN depth yields zero.
pub fn keyboard_velocity(depth_norm: f64) -> u8 {
    if depth_norm.is_nan() {
        return 0;
    }
    // The clamp bounds the rounded result to 1..=127, including infinities.
    (1.0 + depth_norm.clamp(0.0, 1.0) * 126.0).round() as u8
}

/// MIDI velocity from a point in the keyboard box. `x_from_left` / `y_from_top`
/// are 0..=1 in the same space Svelte's `keyboardVelocityAtPoint` uses
/// (origin at the top-left of the painted keyboard).
pub fn keyboard_velocity_at_point(
    orientation: KeyboardOrientation,
    x_from_left: f64,
    y_from_top: f64,
) -> u8 {
    let depth = match orientation {
        KeyboardOrientation::Horizontal => y_from_top,
        KeyboardOrientation::Vertical => x_from_left,
    };
    keyboard_velocity(depth)
}

/// Note under a local point. Coordinates are 0..=1 from the top-left of the
/// keyboard, matching Svelte `keyboardHitTest`. Black keys win while the
/// depth is inside their breadth.
pub fn keyboard_hit_test(
    context: &KeyboardContext,
    x_from_left: f64,
    y_from_top: f64,
    major_axis_px: f64,
) -> Option<u8> {
    let (axis, depth) = match context.orientation {
        KeyboardOrientation::Horizontal => (x_from_left, y_from_top),
        KeyboardOrientation::Vertical => (y_from_top, x_from_left),
    };
    if !(0.0..=1.0).contains(&axis) || !(0.0..=1.0).contains(&depth) {
        return None;
    }
    if context.key_layout == KeyboardKeyLayout::EqualRows {
        let (first, last) = keyboard_range(context.first_note, context.last_note);
        if context.orientation == KeyboardOrientation::Horizontal {
            let count = last - first + 1;
            // Clamp before conversion so the inclusive right edge selects the last note.
            let column = (axis * f64::from(count)).min(f64::from(count - 1)) as u8;
            return Some(first + column);
        }
        if !major_axis_px.is_finite() || major_axis_px <= 0.0 {
            return None;
        }
        let y = axis * major_axis_px;
        let keys = keyboard_visual_state(context).keys;
        if let Some(key) = keys.iter().find(|key| {
            key.start_px
                .zip(key.length_px)
                .is_some_and(|(start, length)| y >= start && y < start + length)
        }) {
            return Some(key.note);
        }
        let bottom_key = keys.iter().find(|key| key.note == first)?;
        return bottom_key
            .start_px
            .zip(bottom_key.length_px)
            .filter(|(start, length)| y == start + length)
            .map(|_| first);
    }
    let keys = keyboard_visual_state(context).keys;
    keys.iter()
        .find(|key| {
            key.black
                && depth <= key.breadth_norm
                && axis >= key.start_norm
                && axis <= key.start_norm + key.length_norm
        })
        .or_else(|| {
            keys.iter().find(|key| {
                !key.black && axis >= key.start_norm && axis <= key.start_norm + key.length_norm
            })
        })
        .map(|key| key.note)
}

pub fn keyboard_focus_note(mut context: KeyboardContext, note: Option<u8>) -> KeyboardContext {
    context.focused_note = note;
    context
}

/// Arrow-key pitch step. Unfocused, a positive step lands on `first_note` and
/// a negative step on `last_note` — Svelte `MOVE_FOCUS`.
pub fn keyboard_move_focus(mut context: KeyboardContext, direction: i8) -> KeyboardContext {
    let (first, last) = keyboard_range(context.first_note, context.last_note);
    let current = match context.focused_note {
        Some(note) => i16::from(note),
        None if direction > 0 => i16::from(first) - 1,
        None => i16::from(last) + 1,
    };
    let next = (current + i16::from(direction)).clamp(i16::from(first), i16::from(last));
    context.focused_note = Some(u8::try_from(next).expect("focus is clamped to the MIDI range"));
    context
}

fn keyboard_release_matching(
    context: KeyboardContext,
    predicate: impl Fn(&str, u8) -> bool,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    let mut effects = Vec::new();
    let mut next = context;
    let inputs: Vec<String> = next
        .active_inputs
        .iter()
        .filter(|active| predicate(&active.0, active.1))
        .map(|active| active.0.clone())
        .collect();
    for input in inputs {
        let (released, more) = keyboard_release(next, &input);
        next = released;
        effects.extend(more);
    }
    (next, effects)
}

pub fn keyboard_release_all(context: KeyboardContext) -> (KeyboardContext, Vec<KeyboardEffect>) {
    keyboard_release_matching(context, |_, _| true)
}

/// Svelte `SET_RANGE`: notes outside the inclusive bounds emit `noteOff`.
pub fn keyboard_set_range(
    context: KeyboardContext,
    first_note: u8,
    last_note: u8,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    let (first, last) = keyboard_range(first_note, last_note);
    let (mut next, effects) =
        keyboard_release_matching(context, |_, note| note < first || note > last);
    next.first_note = first;
    next.last_note = last;
    (next, effects)
}

/// Svelte `SET_OCTAVE_SHIFT`: computer-key inputs (`key:…`) emit `noteOff`.
pub fn keyboard_set_octave_shift(
    context: KeyboardContext,
    octave_shift: i8,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    let (mut next, effects) = keyboard_release_matching(context, |id, _| id.starts_with("key:"));
    next.octave_shift = octave_shift;
    (next, effects)
}

/// Svelte `SET_DISABLED`: `true` releases every local input, then disables.
pub fn keyboard_set_disabled(
    context: KeyboardContext,
    disabled: bool,
) -> (KeyboardContext, Vec<KeyboardEffect>) {
    if !disabled {
        let mut next = context;
        next.disabled = false;
        return (next, vec![]);
    }
    let (mut next, effects) = keyboard_release_all(context);
    next.disabled = true;
    (next, effects)
}

pub fn keyboard_visual_state(context: &KeyboardContext) -> KeyboardVisualState {
    let (first_note, last_note) = keyboard_range(context.first_note, context.last_note);
    let notes: Vec<u8> = (first_note..=last_note).collect();
    let white: Vec<u8> = notes
        .iter()
        .copied()
        .filter(|note| !black_note(*note))
        .collect();
    let equal_rows = context.key_layout == KeyboardKeyLayout::EqualRows;
    let white_length = 1.0 / white.len().max(1) as f64;
    let row_length = 1.0 / notes.len().max(1) as f64;
    let keys = notes
        .iter()
        .map(|note| {
            let black = black_note(*note);
            let preceding = white.iter().filter(|candidate| **candidate < *note).count();
            let logical_start = if equal_rows {
                if context.orientation == KeyboardOrientation::Vertical {
                    f64::from(last_note - *note) * row_length
                } else {
                    f64::from(*note - first_note) * row_length
                }
            } else if black {
                ((preceding as f64 - 0.32) * white_length).max(0.0)
            } else {
                white
                    .iter()
                    .position(|candidate| candidate == note)
                    .unwrap_or(0) as f64
                    * white_length
            };
            let length_norm = if equal_rows {
                row_length
            } else if black {
                white_length * 0.64
            } else {
                white_length
            };
            let velocity = context
                .active_inputs
                .iter()
                .filter(|active| active.1 == *note)
                .map(|active| active.2)
                .max();
            KeyboardKeyVisualState {
                note: *note,
                black,
                start_norm: if equal_rows {
                    logical_start
                } else if context.orientation == KeyboardOrientation::Vertical {
                    1.0 - logical_start - length_norm
                } else {
                    logical_start
                },
                length_norm,
                start_px: if equal_rows && context.orientation == KeyboardOrientation::Vertical {
                    Some(
                        f64::from(last_note - *note)
                            * normalize_keyboard_row_height_px(context.row_height_px)
                            - normalize_keyboard_scroll_offset_px(context.scroll_offset_px),
                    )
                } else {
                    None
                },
                length_px: if equal_rows && context.orientation == KeyboardOrientation::Vertical {
                    Some(normalize_keyboard_row_height_px(context.row_height_px))
                } else {
                    None
                },
                breadth_norm: if black && !equal_rows { 0.62 } else { 1.0 },
                held: velocity.is_some(),
                externally_held: context.external_held_notes.contains(note),
                velocity,
                focused: context.focused_note == Some(*note),
            }
        })
        .collect();
    let mut held_notes: Vec<u8> = context
        .active_inputs
        .iter()
        .map(|active| active.1)
        .collect();
    held_notes.sort();
    held_notes.dedup();
    let mut external = context.external_held_notes.clone();
    external.sort();
    external.dedup();
    KeyboardVisualState {
        orientation: context.orientation,
        key_layout: context.key_layout,
        row_height_px: normalize_keyboard_row_height_px(context.row_height_px),
        scroll_offset_px: normalize_keyboard_scroll_offset_px(context.scroll_offset_px),
        first_note,
        last_note,
        octave_shift: context.octave_shift,
        keys,
        held_notes,
        external_held_notes: external,
        enabled: !context.disabled,
    }
}

/// Repositions a native visual state when a KeyboardSpec builder changes its
/// layout, preserving held/focused state while keeping renderer geometry core-owned.
pub fn keyboard_visual_state_with_layout(
    mut state: KeyboardVisualState,
    key_layout: KeyboardKeyLayout,
) -> KeyboardVisualState {
    state.key_layout = key_layout;
    (state.first_note, state.last_note) = keyboard_range(state.first_note, state.last_note);
    let count = usize::from(state.last_note - state.first_note) + 1;
    let whites = (state.first_note..=state.last_note)
        .filter(|note| !black_note(*note))
        .collect::<Vec<_>>();
    let white_length = 1.0 / whites.len().max(1) as f64;
    let row_length = 1.0 / count.max(1) as f64;
    for key in &mut state.keys {
        let note = key.note.clamp(state.first_note, state.last_note);
        let logical_start = if key_layout == KeyboardKeyLayout::EqualRows {
            if state.orientation == KeyboardOrientation::Vertical {
                f64::from(state.last_note - note) * row_length
            } else {
                f64::from(note - state.first_note) * row_length
            }
        } else if key.black {
            let preceding = whites.iter().filter(|note| **note < key.note).count();
            ((preceding as f64 - 0.32) * white_length).max(0.0)
        } else {
            whites
                .iter()
                .position(|note| *note == key.note)
                .unwrap_or(0) as f64
                * white_length
        };
        let length_norm = if key_layout == KeyboardKeyLayout::EqualRows {
            row_length
        } else if key.black {
            white_length * 0.64
        } else {
            white_length
        };
        key.start_norm = if key_layout == KeyboardKeyLayout::EqualRows {
            logical_start
        } else if state.orientation == KeyboardOrientation::Vertical {
            1.0 - logical_start - length_norm
        } else {
            logical_start
        };
        key.length_norm = length_norm;
        if key_layout == KeyboardKeyLayout::EqualRows
            && state.orientation == KeyboardOrientation::Vertical
        {
            key.start_px = Some(
                f64::from(state.last_note - note) * state.row_height_px - state.scroll_offset_px,
            );
            key.length_px = Some(state.row_height_px);
        } else {
            key.start_px = None;
            key.length_px = None;
        }
        key.breadth_norm = if key.black && key_layout == KeyboardKeyLayout::Piano {
            0.62
        } else {
            1.0
        };
    }
    state
}

#[cfg(test)]
mod tests {
    use super::{
        keyboard_computer_key_down, keyboard_computer_key_up, keyboard_computer_note,
        keyboard_hit_test, keyboard_move_focus, keyboard_press, keyboard_release,
        keyboard_release_all, keyboard_retarget, keyboard_set_disabled, keyboard_set_octave_shift,
        keyboard_set_range, keyboard_velocity, keyboard_velocity_at_point, keyboard_visual_state,
        keyboard_visual_state_with_layout, merge_computer_key_map, KeyboardContext, KeyboardEffect,
        KeyboardKeyLayout, KeyboardOrientation,
    };

    #[test]
    fn keyboard_conversions_keep_full_midi_range_and_pointer_endpoints() {
        let context = KeyboardContext {
            first_note: 0,
            last_note: 127,
            key_layout: KeyboardKeyLayout::EqualRows,
            ..KeyboardContext::default()
        };
        assert_eq!(keyboard_hit_test(&context, 0.0, 0.5, 128.0), Some(0));
        assert_eq!(keyboard_hit_test(&context, 1.0, 0.5, 128.0), Some(127));
        assert_eq!(keyboard_hit_test(&context, f64::NAN, 0.5, 128.0), None);
        assert_eq!(keyboard_move_focus(context, i8::MIN).focused_note, Some(0));
        assert_eq!(keyboard_velocity(f64::NEG_INFINITY), 1);
        assert_eq!(keyboard_velocity(f64::INFINITY), 127);
        assert_eq!(keyboard_velocity(f64::NAN), 0);
    }

    #[test]
    fn computer_keys_reject_extreme_offsets_without_integer_overflow() {
        let mut context = KeyboardContext {
            octave_shift: i8::MAX,
            computer_key_map: merge_computer_key_map([("a", i16::MAX), ("s", i16::MIN)]),
            ..KeyboardContext::default()
        };
        assert_eq!(keyboard_computer_note(&context, "a"), None);
        context.octave_shift = i8::MIN;
        assert_eq!(keyboard_computer_note(&context, "s"), None);
    }

    #[test]
    fn keyboard_hit_test_matches_svelte_geometry() {
        assert_eq!(
            keyboard_velocity_at_point(KeyboardOrientation::Horizontal, 0.5, 0.0),
            1
        );
        assert_eq!(
            keyboard_velocity_at_point(KeyboardOrientation::Horizontal, 0.5, 1.0),
            127
        );
        assert_eq!(
            keyboard_velocity_at_point(KeyboardOrientation::Vertical, 1.0, 0.5),
            127
        );
        let horizontal = KeyboardContext {
            first_note: 60,
            last_note: 61,
            ..KeyboardContext::default()
        };
        assert_eq!(keyboard_hit_test(&horizontal, 0.5, 0.9, 100.0), Some(60));
        assert_eq!(keyboard_hit_test(&horizontal, -0.1, 0.9, 100.0), None);
        assert_eq!(keyboard_hit_test(&horizontal, 1.1, 0.9, 100.0), None);
        assert_eq!(keyboard_hit_test(&horizontal, 0.5, -0.1, 100.0), None);
        assert_eq!(keyboard_hit_test(&horizontal, 0.5, 1.1, 100.0), None);
        let vertical = KeyboardContext {
            first_note: 60,
            last_note: 61,
            orientation: KeyboardOrientation::Vertical,
            ..KeyboardContext::default()
        };
        assert_eq!(keyboard_hit_test(&vertical, 0.9, 0.75, 100.0), Some(60));
        let moved = keyboard_move_focus(KeyboardContext::default(), 1);
        assert_eq!(moved.focused_note, Some(48));
        let (released, effects) =
            keyboard_release_all(keyboard_press(KeyboardContext::default(), "pointer", 60, 64).0);
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 60 }]);
        assert!(released.active_inputs.is_empty());
    }

    #[test]
    fn inverted_keyboard_bounds_are_ordered_for_focus_and_geometry() {
        let context = KeyboardContext {
            first_note: 62,
            last_note: 60,
            key_layout: KeyboardKeyLayout::EqualRows,
            ..Default::default()
        };
        assert_eq!(keyboard_hit_test(&context, 0.5, 0.5, 100.0), Some(61));
        let context = keyboard_move_focus(context, 1);
        assert_eq!(context.focused_note, Some(60));
        let mut visual = keyboard_visual_state(&context);
        assert_eq!((visual.first_note, visual.last_note), (60, 62));
        (visual.first_note, visual.last_note) = (61, 60);
        let visual = keyboard_visual_state_with_layout(visual, KeyboardKeyLayout::EqualRows);
        assert_eq!((visual.first_note, visual.last_note), (60, 61));
        assert!(visual
            .keys
            .iter()
            .all(|key| (0.0..=1.0).contains(&key.start_norm)));
    }

    #[test]
    fn equal_row_geometry_and_hit_testing_share_a_partial_scroll_offset() {
        let context = KeyboardContext {
            first_note: 60,
            last_note: 62,
            orientation: KeyboardOrientation::Vertical,
            key_layout: KeyboardKeyLayout::EqualRows,
            row_height_px: 10.0,
            scroll_offset_px: 5.0,
            ..KeyboardContext::default()
        };
        let visual = keyboard_visual_state(&context);
        let key = |note| visual.keys.iter().find(|key| key.note == note).unwrap();
        assert_eq!(key(62).start_norm, 0.0);
        assert_eq!(key(61).start_norm, 1.0 / 3.0);
        assert_eq!(key(60).start_norm, 2.0 / 3.0);
        assert!(visual
            .keys
            .iter()
            .all(|key| key.length_norm == 1.0 / 3.0 && key.breadth_norm == 1.0));
        assert_eq!(keyboard_hit_test(&context, 0.9, 0.0, 30.0), Some(62));
        assert_eq!(keyboard_hit_test(&context, 0.1, 7.0 / 30.0, 30.0), Some(61));
        assert_eq!(
            keyboard_hit_test(&context, 0.9, 20.0 / 30.0, 30.0),
            Some(60)
        );
        assert_eq!(keyboard_hit_test(&context, 0.9, 1.0, 30.0), None);
        assert_eq!(
            keyboard_velocity_at_point(KeyboardOrientation::Vertical, 0.9, 0.4),
            114
        );
    }

    #[test]
    fn phase_three_keyboard_pairs_notes_and_matches_velocity() {
        assert_eq!(keyboard_velocity(0.0), 1);
        assert_eq!(keyboard_velocity(1.0), 127);
        let (context, effects) = keyboard_press(KeyboardContext::default(), "pointer", 60, 64);
        assert_eq!(
            effects,
            vec![KeyboardEffect::NoteOn {
                note: 60,
                velocity: 64
            }]
        );
        assert_eq!(keyboard_visual_state(&context).held_notes, vec![60]);
        let (_, effects) = keyboard_release(context, "pointer");
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 60 }]);
    }

    #[test]
    fn phase_three_keyboard_retargets_captured_pointer_notes() {
        let (context, _) = keyboard_press(KeyboardContext::default(), "pointer", 60, 64);
        let (context, effects) = keyboard_retarget(context, "pointer", Some(62), 96);
        assert_eq!(
            effects,
            vec![
                KeyboardEffect::NoteOff { note: 60 },
                KeyboardEffect::NoteOn {
                    note: 62,
                    velocity: 96
                },
            ]
        );
        assert_eq!(keyboard_visual_state(&context).held_notes, vec![62]);
        let (context, effects) = keyboard_retarget(context, "pointer", Some(62), 110);
        assert!(effects.is_empty());
        assert_eq!(context.active_inputs[0].2, 110);
        let (context, effects) = keyboard_retarget(context, "pointer", None, 1);
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 62 }]);
        assert!(keyboard_visual_state(&context).held_notes.is_empty());
    }

    #[test]
    fn computer_keys_map_from_computer_base_note() {
        let mut context = KeyboardContext {
            first_note: 48,
            last_note: 96,
            ..KeyboardContext::default()
        };
        assert_eq!(context.computer_base_note, 60);
        assert_eq!(keyboard_computer_note(&context, "a"), Some(60));
        assert_eq!(keyboard_computer_note(&context, "A"), Some(60));
        assert_eq!(keyboard_computer_note(&context, "k"), Some(72));
        assert_eq!(keyboard_computer_note(&context, "z"), None);

        let (pressed, effects) = keyboard_computer_key_down(context.clone(), "a", 90, false);
        assert_eq!(
            effects,
            vec![KeyboardEffect::NoteOn {
                note: 60,
                velocity: 90
            }]
        );
        assert_eq!(
            keyboard_computer_key_down(pressed.clone(), "a", 90, true).1,
            vec![]
        );
        assert_eq!(keyboard_visual_state(&pressed).held_notes, vec![60]);

        context.computer_base_note = 48;
        context.octave_shift = 1;
        assert_eq!(keyboard_computer_note(&context, "a"), Some(60));
        let (pressed, effects) = keyboard_computer_key_down(context, "a", 100, false);
        assert_eq!(
            effects,
            vec![KeyboardEffect::NoteOn {
                note: 60,
                velocity: 100
            }]
        );
        let (_, effects) = keyboard_computer_key_up(pressed, "a");
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 60 }]);

        let mut high = KeyboardContext {
            first_note: 0,
            last_note: 127,
            computer_base_note: 127,
            ..KeyboardContext::default()
        };
        assert_eq!(keyboard_computer_note(&high, "k"), None);
        assert_eq!(
            keyboard_computer_key_down(high.clone(), "k", 90, false).1,
            vec![]
        );

        high.computer_base_note = 0;
        high.octave_shift = -1;
        assert_eq!(keyboard_computer_note(&high, "a"), None);
        assert_eq!(keyboard_computer_key_down(high, "a", 90, false).1, vec![]);
    }

    #[test]
    fn range_octave_and_disable_changes_close_held_notes() {
        let (context, _) = keyboard_press(KeyboardContext::default(), "pointer", 60, 127);
        let (context, effects) = keyboard_set_range(context, 61, 72);
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 60 }]);
        assert_eq!(context.first_note, 61);
        assert!(context.active_inputs.is_empty());

        let (context, _) = keyboard_press(KeyboardContext::default(), "pointer", 60, 127);
        let (context, effects) = keyboard_set_disabled(context, true);
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 60 }]);
        assert!(context.disabled);

        let (context, _) = keyboard_computer_key_down(
            KeyboardContext {
                first_note: 48,
                last_note: 96,
                ..KeyboardContext::default()
            },
            "a",
            90,
            false,
        );
        let (context, effects) = keyboard_set_octave_shift(context, 1);
        assert_eq!(effects, vec![KeyboardEffect::NoteOff { note: 60 }]);
        assert_eq!(context.octave_shift, 1);
        assert!(context.active_inputs.is_empty());

        let (context, _) = keyboard_press(KeyboardContext::default(), "pointer", 60, 64);
        let (context, effects) = keyboard_set_octave_shift(context, 1);
        assert!(effects.is_empty());
        assert_eq!(context.active_inputs[0].1, 60);
        assert_eq!(context.octave_shift, 1);
    }

    #[test]
    fn computer_keys_use_the_configured_key_map() {
        let context = KeyboardContext {
            first_note: 48,
            last_note: 96,
            computer_key_map: merge_computer_key_map([("a", 5), ("q", 0)]),
            ..KeyboardContext::default()
        };
        assert_eq!(keyboard_computer_note(&context, "a"), Some(65));
        assert_eq!(keyboard_computer_note(&context, "A"), Some(65));
        assert_eq!(keyboard_computer_note(&context, "s"), Some(62));
        assert_eq!(keyboard_computer_note(&context, "q"), Some(60));
        assert_eq!(keyboard_computer_note(&context, "Q"), Some(60));
        assert_eq!(keyboard_computer_note(&context, "z"), None);

        let (pressed, effects) = keyboard_computer_key_down(context.clone(), "q", 90, false);
        assert_eq!(
            effects,
            vec![KeyboardEffect::NoteOn {
                note: 60,
                velocity: 90
            }]
        );
        assert_eq!(keyboard_visual_state(&pressed).held_notes, vec![60]);

        let (pressed, effects) = keyboard_computer_key_down(context, "a", 90, false);
        assert_eq!(
            effects,
            vec![KeyboardEffect::NoteOn {
                note: 65,
                velocity: 90
            }]
        );
        assert_eq!(keyboard_visual_state(&pressed).held_notes, vec![65]);
    }
}
