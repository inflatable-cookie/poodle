//! Knob, fader, and drag number interaction machines.

use super::format::{format_value, parse_value, AudioValueFormat};
use super::laws::{constrain_value, denormalize_value, normalize_value, AudioValueLaw};
use super::types::{AudioControlVisualState, AutomationState, DragState};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum KnobDragMode {
    /// Anchored pointer delta over `drag_sensitivity` logical pixels.
    #[default]
    Vertical,
    /// Absolute position on the standard 270 degree sweep.
    Circular,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum FaderOrientation {
    #[default]
    Vertical,
    Horizontal,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ValueBound {
    Min,
    Max,
}

/// Shared scalar audio-control context. Mirrors the TypeScript
/// `AudioValueContextBase` plus `AudioValueInteraction`
/// (`packages/core/src/audio/value-controls.ts`).
#[derive(Clone, Debug, PartialEq)]
pub struct AudioValueContext {
    pub value: f64,
    pub min: f64,
    pub max: f64,
    pub law: AudioValueLaw,
    pub default_value: f64,
    pub keyboard_step: f64,
    pub format: AudioValueFormat,
    pub hover: bool,
    pub focus: bool,
    pub drag: DragState,
    pub automation: AutomationState,
    pub entry_open: bool,
    /// Value anchored when the gesture began or last rebased.
    pub drag_start_value: f64,
    /// Pointer position anchored with `drag_start_value`.
    pub drag_start_position: f64,
    pub disabled: bool,
}

impl Default for AudioValueContext {
    fn default() -> Self {
        Self {
            value: 0.0,
            min: 0.0,
            max: 1.0,
            law: AudioValueLaw::Linear,
            default_value: 0.0,
            keyboard_step: 0.01,
            format: AudioValueFormat::Number { decimals: 2 },
            hover: false,
            focus: false,
            drag: DragState::None,
            automation: AutomationState::None,
            entry_open: false,
            drag_start_value: 0.0,
            drag_start_position: 0.0,
            disabled: false,
        }
    }
}

impl AudioValueContext {
    /// Derive visual state from the current value and interaction state.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with the ascending range in this context.
    pub fn visual_state(&self) -> AudioControlVisualState {
        let mut state = AudioControlVisualState::from_value(
            self.value,
            self.min,
            self.max,
            self.law,
            !self.disabled,
        );
        state.hover = self.hover;
        state.focus = self.focus;
        state.drag = self.drag;
        state.automation = self.automation;
        state
    }

    pub fn value_text(&self) -> String {
        format_value(self.value, self.format)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct KnobContext {
    pub base: AudioValueContext,
    pub drag_mode: KnobDragMode,
    pub drag_sensitivity: f64,
}

impl Default for KnobContext {
    fn default() -> Self {
        Self {
            base: AudioValueContext::default(),
            drag_mode: KnobDragMode::Vertical,
            drag_sensitivity: 160.0,
        }
    }
}

impl KnobContext {
    /// Derive the knob's current visual state.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with the ascending range in `base`.
    pub fn visual_state(&self) -> AudioControlVisualState {
        self.base.visual_state()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct FaderContext {
    pub base: AudioValueContext,
    pub orientation: FaderOrientation,
    /// Plain snap values.
    pub detents: Vec<f64>,
    /// Normalized snap radius.
    pub detent_snap: f64,
}

impl Default for FaderContext {
    fn default() -> Self {
        Self {
            base: AudioValueContext::default(),
            orientation: FaderOrientation::Vertical,
            detents: Vec::new(),
            detent_snap: 0.015,
        }
    }
}

impl FaderContext {
    /// Derive the fader's current visual state.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with the ascending range in `base`.
    pub fn visual_state(&self) -> AudioControlVisualState {
        self.base.visual_state()
    }
}

/// DragNumberField scalar context: the shared scalar base plus the
/// plain-units-per-pixel drag sensitivity. Mirrors the TypeScript
/// `DragNumberContext` (`packages/core/src/audio/value-controls.ts`).
#[derive(Clone, Debug, PartialEq)]
pub struct DragNumberContext {
    pub base: AudioValueContext,
    pub drag_sensitivity: f64,
}

impl Default for DragNumberContext {
    fn default() -> Self {
        Self {
            base: AudioValueContext {
                min: -9_007_199_254_740_991.0,
                max: 9_007_199_254_740_991.0,
                keyboard_step: 1.0,
                ..AudioValueContext::default()
            },
            drag_sensitivity: 0.1,
        }
    }
}

impl DragNumberContext {
    /// Derive the field's current visual state.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with the ascending range in `base`.
    pub fn visual_state(&self) -> AudioControlVisualState {
        self.base.visual_state()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum AudioValueEvent {
    Hover {
        value: bool,
    },
    Focus {
        value: bool,
    },
    SetAutomation {
        value: AutomationState,
    },
    /// Host-owned value replacement. Not a user gesture, so it emits nothing.
    SetValue {
        value: f64,
    },
    DragBegin {
        position: f64,
        fine: bool,
    },
    /// Anchored pointer delta. Knob vertical mode only.
    DragMove {
        position: f64,
        fine: bool,
    },
    /// Adapter-resolved normalized position. Knob circular mode and Fader.
    DragSetNorm {
        value_norm: f64,
        fine: bool,
    },
    DragEnd,
    DragCancel,
    Wheel {
        direction: i8,
        fine: bool,
    },
    Reset,
    KeyNudge {
        direction: i8,
        multiplier: f64,
        fine: bool,
    },
    KeyBound {
        bound: ValueBound,
    },
    EntryOpen,
    EntryCancel,
    EntryCommit {
        text: String,
    },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AudioValueEffect {
    ValueChange(f64),
    ValueCommit(f64),
    GestureBegin,
    GestureEnd,
    RequestEntryFocus,
}

/// Keys, bounds, reset, wheel, and valid type-in are atomic: one change plus
/// one commit. They are never sustained pointer gestures.
fn atomic_value(context: &mut AudioValueContext, value: f64) -> Vec<AudioValueEffect> {
    let value = constrain_value(value, context.min, context.max, context.law);
    context.value = value;
    vec![
        AudioValueEffect::ValueChange(value),
        AudioValueEffect::ValueCommit(value),
    ]
}

/// Events shared by every scalar audio control. Returns `None` for the pointer
/// events, which each control resolves through its own mapping.
fn common_value_transition(
    context: &mut AudioValueContext,
    event: &AudioValueEvent,
) -> Option<Vec<AudioValueEffect>> {
    match event {
        AudioValueEvent::Hover { value } => {
            context.hover = *value;
            Some(vec![])
        }
        AudioValueEvent::Focus { value } => {
            context.focus = *value;
            Some(vec![])
        }
        AudioValueEvent::SetAutomation { value } => {
            context.automation = *value;
            Some(vec![])
        }
        AudioValueEvent::SetValue { value } => {
            context.value = constrain_value(*value, context.min, context.max, context.law);
            Some(vec![])
        }
        AudioValueEvent::Reset => {
            if context.disabled {
                return Some(vec![]);
            }
            let value = context.default_value;
            Some(atomic_value(context, value))
        }
        AudioValueEvent::Wheel { direction, fine } => {
            if context.disabled {
                return Some(vec![]);
            }
            let scale = if *fine { 0.1 } else { 1.0 };
            let value = context.value + *direction as f64 * context.keyboard_step * scale;
            Some(atomic_value(context, value))
        }
        AudioValueEvent::KeyNudge {
            direction,
            multiplier,
            fine,
        } => {
            if context.disabled {
                return Some(vec![]);
            }
            let scale = if *fine { 0.1 } else { 1.0 };
            let value =
                context.value + *direction as f64 * context.keyboard_step * *multiplier * scale;
            Some(atomic_value(context, value))
        }
        AudioValueEvent::KeyBound { bound } => {
            if context.disabled {
                return Some(vec![]);
            }
            let value = match bound {
                ValueBound::Min => context.min,
                ValueBound::Max => context.max,
            };
            Some(atomic_value(context, value))
        }
        AudioValueEvent::EntryOpen => {
            if context.disabled {
                return Some(vec![]);
            }
            context.entry_open = true;
            Some(vec![AudioValueEffect::RequestEntryFocus])
        }
        AudioValueEvent::EntryCancel => {
            context.entry_open = false;
            Some(vec![])
        }
        AudioValueEvent::EntryCommit { text } => {
            let parsed = parse_value(text, context.format);
            let disabled = context.disabled;
            context.entry_open = false;
            match parsed {
                Some(value) if !disabled => Some(atomic_value(context, value)),
                _ => Some(vec![]),
            }
        }
        _ => None,
    }
}

/// Accepts one pointer gesture. A second begin while one is open is inert, so
/// `GestureBegin` and `GestureEnd` stay paired exactly once per gesture.
fn begin_drag(context: &mut AudioValueContext, position: f64, fine: bool) -> Vec<AudioValueEffect> {
    if context.disabled || context.drag != DragState::None {
        return vec![];
    }
    context.drag = if fine {
        DragState::Fine
    } else {
        DragState::Coarse
    };
    context.drag_start_value = context.value;
    context.drag_start_position = position;
    vec![AudioValueEffect::GestureBegin]
}

/// Terminal for an accepted gesture. Release and cancellation close it the same
/// way and are inert once it is closed, so repeated, stale, lost-capture, and
/// teardown terminals cannot duplicate the pair. A control disabled mid-gesture
/// may still close: stranding it would latch host automation open.
fn end_drag(context: &mut AudioValueContext) -> Vec<AudioValueEffect> {
    if context.drag == DragState::None {
        return vec![];
    }
    context.drag = DragState::None;
    vec![
        AudioValueEffect::ValueCommit(context.value),
        AudioValueEffect::GestureEnd,
    ]
}

/// Coarse/fine switching re-anchors at the current value and current pointer,
/// so holding or releasing the modifier never jumps. The transition that flips
/// the modifier only rebases; travel resumes from the next move.
fn rebase_drag(context: &mut AudioValueContext, position: f64, fine: bool) -> bool {
    let next = if fine {
        DragState::Fine
    } else {
        DragState::Coarse
    };
    if context.drag == next {
        return false;
    }
    context.drag = next;
    context.drag_start_value = context.value;
    context.drag_start_position = position;
    true
}

/// A move is live only inside an accepted gesture on an enabled control.
fn dragging(context: &AudioValueContext) -> bool {
    !context.disabled && context.drag != DragState::None
}

/// Apply a scalar or pointer event to the knob.
///
/// # Panics
///
/// Pointer events that map a value panic if the law is incompatible with the
/// ascending range in `context.base`.
pub fn knob_transition(
    mut context: KnobContext,
    event: AudioValueEvent,
) -> (KnobContext, Vec<AudioValueEffect>) {
    if let Some(effects) = common_value_transition(&mut context.base, &event) {
        return (context, effects);
    }
    let effects = match event {
        AudioValueEvent::DragBegin { position, fine } => {
            begin_drag(&mut context.base, position, fine)
        }
        // Vertical mapping: anchored pointer delta over `drag_sensitivity`.
        AudioValueEvent::DragMove { position, fine } => {
            if context.drag_mode != KnobDragMode::Vertical || !dragging(&context.base) {
                return (context, vec![]);
            }
            if rebase_drag(&mut context.base, position, fine) {
                return (context, vec![]);
            }
            let base = &context.base;
            let scale = if fine { 0.1 } else { 1.0 };
            let start_norm = normalize_value(base.drag_start_value, base.min, base.max, base.law);
            let norm = start_norm
                + ((base.drag_start_position - position) / context.drag_sensitivity.max(1.0))
                    * scale;
            let value = denormalize_value(norm, base.min, base.max, base.law);
            context.base.value = value;
            vec![AudioValueEffect::ValueChange(value)]
        }
        // Circular mapping: the adapter resolves the 270 degree sweep position.
        AudioValueEvent::DragSetNorm { value_norm, fine } => {
            if context.drag_mode != KnobDragMode::Circular || !dragging(&context.base) {
                return (context, vec![]);
            }
            if rebase_drag(&mut context.base, value_norm, fine) {
                return (context, vec![]);
            }
            let base = &context.base;
            let start_norm = normalize_value(base.drag_start_value, base.min, base.max, base.law);
            let target = if fine {
                start_norm + (value_norm - base.drag_start_position) * 0.1
            } else {
                value_norm
            };
            let value = denormalize_value(target, base.min, base.max, base.law);
            context.base.value = value;
            vec![AudioValueEffect::ValueChange(value)]
        }
        AudioValueEvent::DragEnd | AudioValueEvent::DragCancel => end_drag(&mut context.base),
        _ => vec![],
    };
    (context, effects)
}

/// Nearest declared detent inside the normalized snap radius. The radius is
/// inclusive and the first declared detent wins a tie, so two equidistant
/// detents always resolve the same way.
fn snap_fader_detent(context: &FaderContext, norm: f64) -> f64 {
    let base = &context.base;
    let mut best = norm;
    let mut distance = f64::INFINITY;
    for detent in &context.detents {
        let detent_norm = normalize_value(*detent, base.min, base.max, base.law);
        let candidate = (norm - detent_norm).abs();
        if candidate <= context.detent_snap && candidate < distance {
            best = detent_norm;
            distance = candidate;
        }
    }
    best
}

/// Apply a scalar or pointer event to the fader.
///
/// # Panics
///
/// Pointer events that map a value panic if the law is incompatible with the
/// ascending range in `context.base`.
pub fn fader_transition(
    mut context: FaderContext,
    event: AudioValueEvent,
) -> (FaderContext, Vec<AudioValueEffect>) {
    if let Some(effects) = common_value_transition(&mut context.base, &event) {
        return (context, effects);
    }
    let effects = match event {
        AudioValueEvent::DragBegin { position, fine } => {
            begin_drag(&mut context.base, position, fine)
        }
        // The adapter resolves the axis position through `fader_point_to_norm`.
        AudioValueEvent::DragSetNorm { value_norm, fine } => {
            if !dragging(&context.base) {
                return (context, vec![]);
            }
            if rebase_drag(&mut context.base, value_norm, fine) {
                return (context, vec![]);
            }
            let base = &context.base;
            let start_norm = normalize_value(base.drag_start_value, base.min, base.max, base.law);
            let target = if fine {
                start_norm + (value_norm - base.drag_start_position) * 0.1
            } else {
                value_norm
            };
            let snapped = snap_fader_detent(&context, target);
            let base = &context.base;
            let value = denormalize_value(snapped, base.min, base.max, base.law);
            context.base.value = value;
            vec![AudioValueEffect::ValueChange(value)]
        }
        AudioValueEvent::DragEnd | AudioValueEvent::DragCancel => end_drag(&mut context.base),
        _ => vec![],
    };
    (context, effects)
}

/// DragNumberField keeps the pre-`g16.031` lifecycle on purpose, exactly as
/// the TypeScript `dragNumberTransition` does: a second `DragBegin` re-anchors
/// and announces another gesture, and only `DragEnd` closes it. `DragCancel`
/// is deliberately inert here; the adapters route a lost-host terminal as
/// `DragEnd` (the web `pointercancel` path does the same).
pub fn drag_number_transition(
    mut context: DragNumberContext,
    event: AudioValueEvent,
) -> (DragNumberContext, Vec<AudioValueEffect>) {
    if let Some(effects) = common_value_transition(&mut context.base, &event) {
        return (context, effects);
    }
    let effects = match event {
        AudioValueEvent::DragBegin { position, fine } => {
            if context.base.disabled {
                vec![]
            } else {
                context.base.drag = if fine {
                    DragState::Fine
                } else {
                    DragState::Coarse
                };
                context.base.drag_start_value = context.base.value;
                context.base.drag_start_position = position;
                vec![AudioValueEffect::GestureBegin]
            }
        }
        AudioValueEvent::DragMove { position, fine } => {
            if !dragging(&context.base) {
                return (context, vec![]);
            }
            if rebase_drag(&mut context.base, position, fine) {
                return (context, vec![]);
            }
            let scale = if fine { 0.1 } else { 1.0 };
            let base = &context.base;
            let target = base.drag_start_value
                + (position - base.drag_start_position) * context.drag_sensitivity * scale;
            let value = constrain_value(target, base.min, base.max, base.law);
            context.base.value = value;
            context.base.drag = if fine {
                DragState::Fine
            } else {
                DragState::Coarse
            };
            vec![AudioValueEffect::ValueChange(value)]
        }
        AudioValueEvent::DragEnd => end_drag(&mut context.base),
        _ => vec![],
    };
    (context, effects)
}

#[cfg(test)]
mod tests {
    use super::{
        drag_number_transition, knob_transition, AudioValueContext, AudioValueEffect,
        AudioValueEvent, DragNumberContext, KnobContext,
    };
    use crate::audio::AudioValueFormat;

    #[test]
    fn drag_number_default_accepts_values_beyond_the_normalized_range() {
        let (context, effects) = drag_number_transition(
            DragNumberContext::default(),
            AudioValueEvent::EntryCommit {
                text: "-440".into(),
            },
        );
        assert_eq!(context.base.value, -440.0);
        assert_eq!(effects.last(), Some(&AudioValueEffect::ValueCommit(-440.0)));
        for text in ["nan", "inf", "1e309"] {
            let (unchanged, effects) = drag_number_transition(
                context.clone(),
                AudioValueEvent::EntryCommit { text: text.into() },
            );
            assert_eq!(unchanged, context);
            assert!(effects.is_empty());
        }
    }

    fn knob(base: AudioValueContext) -> KnobContext {
        KnobContext {
            base,
            ..Default::default()
        }
    }

    #[test]
    fn knob_entry_parses_the_declared_millisecond_unit() {
        let context = knob(AudioValueContext {
            value: 250.0,
            min: 0.0,
            max: 5000.0,
            default_value: 440.0,
            keyboard_step: 1.0,
            format: AudioValueFormat::Milliseconds { decimals: 1 },
            ..Default::default()
        });
        // The shared vectors cover percent entry; millisecond units are proven only here.
        let (context, _) = knob_transition(
            context,
            AudioValueEvent::EntryCommit {
                text: "1.5 s".into(),
            },
        );
        assert_eq!(context.base.value, 1500.0);
    }
}
