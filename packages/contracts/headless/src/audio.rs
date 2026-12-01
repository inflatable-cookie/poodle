//! Audio-control laws, formatting, feed integration, and serializable visual
//! state. Mirrors `packages/core/src/audio` without a framework or renderer.

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ContinuousAudioValueLaw {
    Linear,
    Logarithmic,
    Exponential { exponent: f64 },
    BipolarCenter { center: f64 },
}

impl Default for ContinuousAudioValueLaw {
    fn default() -> Self {
        Self::Linear
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AudioValueLaw {
    Linear,
    Logarithmic,
    Exponential {
        exponent: f64,
    },
    BipolarCenter {
        center: f64,
    },
    Stepped {
        step: f64,
        law: ContinuousAudioValueLaw,
    },
}

impl Default for AudioValueLaw {
    fn default() -> Self {
        Self::Linear
    }
}

pub fn clamp_value(value: f64, min: f64, max: f64) -> f64 {
    if max <= min {
        min
    } else if min.is_nan() || max.is_nan() {
        f64::NAN
    } else {
        value.clamp(min, max)
    }
}

fn decimal_places(value: f64) -> usize {
    value
        .to_string()
        .split_once('.')
        .map_or(0, |(_, fraction)| fraction.len())
}

fn round_ties_up(value: f64) -> f64 {
    if value.fract() == -0.5 {
        value.ceil()
    } else {
        value.round()
    }
}

pub fn snap_value(value: f64, min: f64, step: f64) -> f64 {
    if !step.is_finite() || step <= 0.0 {
        return value;
    }
    let snapped = min + round_ties_up((value - min) / step) * step;
    if !snapped.is_finite() {
        return snapped;
    }
    let precision = decimal_places(min).max(decimal_places(step));
    format!("{snapped:.precision$}").parse().unwrap_or(snapped)
}

pub fn constrain_value(value: f64, min: f64, max: f64, law: AudioValueLaw) -> f64 {
    let value = match law {
        AudioValueLaw::Stepped { step, .. } => snap_value(value, min, step),
        _ => value,
    };
    clamp_value(value, min, max)
}

fn continuous_law(law: AudioValueLaw) -> ContinuousAudioValueLaw {
    match law {
        AudioValueLaw::Linear => ContinuousAudioValueLaw::Linear,
        AudioValueLaw::Logarithmic => ContinuousAudioValueLaw::Logarithmic,
        AudioValueLaw::Exponential { exponent } => {
            ContinuousAudioValueLaw::Exponential { exponent }
        }
        AudioValueLaw::BipolarCenter { center } => {
            ContinuousAudioValueLaw::BipolarCenter { center }
        }
        AudioValueLaw::Stepped { law, .. } => law,
    }
}

fn valid_law(law: ContinuousAudioValueLaw, min: f64, max: f64) -> bool {
    match law {
        ContinuousAudioValueLaw::Logarithmic => min > 0.0 && max > min,
        ContinuousAudioValueLaw::Exponential { exponent } => exponent.is_finite() && exponent > 0.0,
        ContinuousAudioValueLaw::BipolarCenter { center } => center > min && center < max,
        _ => true,
    }
}

pub fn normalize_value(value: f64, min: f64, max: f64, law: AudioValueLaw) -> f64 {
    if min.is_nan() || max.is_nan() {
        return f64::NAN;
    }
    if max <= min {
        return 0.0;
    }
    let base = continuous_law(law);
    assert!(valid_law(base, min, max), "invalid audio value law");
    let plain = constrain_value(value, min, max, law);
    match base {
        ContinuousAudioValueLaw::Linear => (plain - min) / (max - min),
        ContinuousAudioValueLaw::Logarithmic => (plain / min).ln() / (max / min).ln(),
        ContinuousAudioValueLaw::Exponential { exponent } => {
            ((plain - min) / (max - min)).powf(1.0 / exponent)
        }
        ContinuousAudioValueLaw::BipolarCenter { center } if plain <= center => {
            ((plain - min) / (center - min)) * 0.5
        }
        ContinuousAudioValueLaw::BipolarCenter { center } => {
            0.5 + ((plain - center) / (max - center)) * 0.5
        }
    }
}

pub fn denormalize_value(norm: f64, min: f64, max: f64, law: AudioValueLaw) -> f64 {
    if min.is_nan() || max.is_nan() {
        return f64::NAN;
    }
    if max <= min {
        return min;
    }
    let base = continuous_law(law);
    assert!(valid_law(base, min, max), "invalid audio value law");
    let n = norm.clamp(0.0, 1.0);
    let value = match base {
        ContinuousAudioValueLaw::Linear => min + n * (max - min),
        ContinuousAudioValueLaw::Logarithmic => min * (max / min).powf(n),
        ContinuousAudioValueLaw::Exponential { exponent } => min + n.powf(exponent) * (max - min),
        ContinuousAudioValueLaw::BipolarCenter { center } if n <= 0.5 => {
            min + (n / 0.5) * (center - min)
        }
        ContinuousAudioValueLaw::BipolarCenter { center } => {
            center + ((n - 0.5) / 0.5) * (max - center)
        }
    };
    constrain_value(value, min, max, law)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum DragState {
    #[default]
    None,
    Coarse,
    Fine,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AutomationState {
    #[default]
    None,
    Touched,
    Latched,
    Writing,
    Read,
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioControlVisualState {
    pub value_norm: f64,
    pub raw_value: f64,
    pub bipolar_center: Option<f64>,
    pub hover: bool,
    pub focus: bool,
    pub drag: DragState,
    pub automation: AutomationState,
    pub enabled: bool,
}

impl AudioControlVisualState {
    pub fn from_value(value: f64, min: f64, max: f64, law: AudioValueLaw, enabled: bool) -> Self {
        Self {
            value_norm: normalize_value(value, min, max, law),
            raw_value: value,
            bipolar_center: match continuous_law(law) {
                ContinuousAudioValueLaw::BipolarCenter { center } => Some(center),
                _ => None,
            },
            hover: false,
            focus: false,
            drag: DragState::None,
            automation: AutomationState::None,
            enabled,
        }
    }
}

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

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AudioPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AudioRect {
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
}

pub fn hit_test_rect(point: AudioPoint, rect: AudioRect) -> bool {
    point.x >= rect.left
        && point.x <= rect.left + rect.width
        && point.y >= rect.top
        && point.y <= rect.top + rect.height
}

pub fn hit_test_circle(point: AudioPoint, rect: AudioRect) -> bool {
    let radius = rect.width.min(rect.height) / 2.0;
    let center_x = rect.left + rect.width / 2.0;
    let center_y = rect.top + rect.height / 2.0;
    (point.x - center_x).hypot(point.y - center_y) <= radius
}

/// Standard 270 degree knob sweep: -135 degrees is zero and +135 degrees is one.
pub fn knob_point_to_norm(point: AudioPoint, rect: AudioRect) -> f64 {
    let x = point.x - (rect.left + rect.width / 2.0);
    let y = point.y - (rect.top + rect.height / 2.0);
    let mut degrees = y.atan2(x) * 180.0 / std::f64::consts::PI + 90.0;
    if degrees < -180.0 {
        degrees += 360.0;
    }
    if degrees > 180.0 {
        degrees -= 360.0;
    }
    ((degrees + 135.0) / 270.0).clamp(0.0, 1.0)
}

pub fn fader_point_to_norm(
    point: AudioPoint,
    rect: AudioRect,
    orientation: FaderOrientation,
) -> f64 {
    match orientation {
        FaderOrientation::Horizontal => {
            ((point.x - rect.left) / rect.width.max(1.0)).clamp(0.0, 1.0)
        }
        FaderOrientation::Vertical => {
            1.0 - ((point.y - rect.top) / rect.height.max(1.0)).clamp(0.0, 1.0)
        }
    }
}

/// Normalized pad coordinates: x increases right and y increases upward.
pub fn xy_pad_point_to_norm(point: AudioPoint, rect: AudioRect) -> (f64, f64) {
    (
        ((point.x - rect.left) / rect.width.max(1.0)).clamp(0.0, 1.0),
        1.0 - ((point.y - rect.top) / rect.height.max(1.0)).clamp(0.0, 1.0),
    )
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AudioValueFormat {
    Number { decimals: usize },
    Db { decimals: usize },
    Hz { decimals: usize },
    Khz { decimals: usize },
    Percent { decimals: usize },
    Ratio { decimals: usize },
    Milliseconds { decimals: usize },
    Note,
    Semitones { decimals: usize },
}
impl Default for AudioValueFormat {
    fn default() -> Self {
        Self::Number { decimals: 2 }
    }
}

fn fixed(value: f64, decimals: usize) -> String {
    if value.is_nan() {
        return "NaN".into();
    }
    if value.is_infinite() {
        return if value.is_sign_negative() {
            "-Infinity"
        } else {
            "Infinity"
        }
        .into();
    }
    if value.abs() >= 1e21 {
        return format!("{value:e}").replace('e', "e+");
    }

    let decimals = decimals.min(12) as u32;
    let bits = value.abs().to_bits();
    let significand = (bits & ((1 << 52) - 1)) | (1 << 52);
    // Scale the binary significand exactly so multiplication cannot turn a
    // near tie (such as 2.55 at one decimal place) into a halfway value.
    let scaled = u128::from(significand) * 5_u128.pow(decimals);
    let exponent = (bits >> 52) as i32 - 1075 + decimals as i32;
    let rounded = if exponent >= 0 {
        scaled << exponent
    } else {
        let shift = exponent.unsigned_abs();
        if shift >= u128::BITS {
            0
        } else {
            (scaled + (1_u128 << (shift - 1))) >> shift
        }
    };
    let sign = if value < 0.0 { "-" } else { "" };
    let scale = 10_u128.pow(decimals);
    let whole = rounded / scale;
    let fraction = rounded % scale;
    if fraction == 0 {
        format!("{sign}{whole}")
    } else {
        let fraction = format!("{fraction:0width$}", width = decimals as usize);
        format!("{sign}{whole}.{}", fraction.trim_end_matches('0'))
    }
}

pub fn format_value(value: f64, format: AudioValueFormat) -> String {
    match format {
        AudioValueFormat::Number { decimals } => fixed(value, decimals),
        AudioValueFormat::Db { decimals } => format!("{} dB", fixed(value, decimals)),
        AudioValueFormat::Hz { decimals } if value.abs() >= 1000.0 => {
            format!("{} kHz", fixed(value / 1000.0, decimals))
        }
        AudioValueFormat::Hz { decimals } => format!("{} Hz", fixed(value, decimals)),
        AudioValueFormat::Khz { decimals } => format!("{} kHz", fixed(value, decimals)),
        AudioValueFormat::Percent { decimals } => format!("{}%", fixed(value * 100.0, decimals)),
        AudioValueFormat::Ratio { decimals } => format!("{}:1", fixed(value, decimals)),
        AudioValueFormat::Milliseconds { decimals } if value.abs() >= 1000.0 => {
            format!("{} s", fixed(value / 1000.0, decimals))
        }
        AudioValueFormat::Milliseconds { decimals } => format!("{} ms", fixed(value, decimals)),
        AudioValueFormat::Note => {
            const NAMES: [&str; 12] = [
                "C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B",
            ];
            let midi = round_ties_up(value);
            let octave = fixed((midi / 12.0).floor() - 1.0, 0);
            let name = if midi.is_finite() {
                NAMES[midi.rem_euclid(12.0) as usize]
            } else {
                "undefined"
            };
            format!("{name}{octave}")
        }
        AudioValueFormat::Semitones { decimals } => format!(
            "{}{} st",
            if value > 0.0 { "+" } else { "" },
            fixed(value, decimals)
        ),
    }
}

fn parse_number(text: &str) -> Option<(f64, &str)> {
    let text = text.trim_start();
    let integer = text.strip_prefix(['+', '-']).unwrap_or(text);
    let mut rest = integer.trim_start_matches(|c: char| c.is_ascii_digit());
    if let Some(fraction) = rest.strip_prefix(['.', ',']) {
        rest = fraction.trim_start_matches(|c: char| c.is_ascii_digit());
    }
    if let Some(exponent) = rest.strip_prefix(['e', 'E']) {
        let digits = exponent.strip_prefix(['+', '-']).unwrap_or(exponent);
        let suffix = digits.trim_start_matches(|c: char| c.is_ascii_digit());
        if suffix.len() < digits.len() {
            rest = suffix;
        }
    }
    let prefix = &text[..text.len() - rest.len()];
    let value = if prefix.contains(',') {
        prefix.replace(',', ".").parse::<f64>().ok()?
    } else {
        prefix.parse::<f64>().ok()?
    };
    value.is_finite().then_some((value, rest.trim()))
}

pub fn parse_value(text: &str, format: AudioValueFormat) -> Option<f64> {
    if format == AudioValueFormat::Note {
        if let Some((value, _)) = parse_number(text) {
            return Some(value);
        }
        let value = text.trim();
        let split = value
            .char_indices()
            .find(|(_, c)| c.is_ascii_digit() || *c == '-')?
            .0;
        let (pitch, octave) = value.split_at(split);
        let mut chars = pitch.chars();
        let natural = match chars.next()?.to_ascii_uppercase() {
            'C' => 0,
            'D' => 2,
            'E' => 4,
            'F' => 5,
            'G' => 7,
            'A' => 9,
            'B' => 11,
            _ => return None,
        };
        let accidental = match chars.next() {
            Some('#' | '♯') => 1,
            Some('b' | '♭') => -1,
            None => 0,
            _ => return None,
        };
        let digits = octave.strip_prefix('-').unwrap_or(octave);
        if chars.next().is_some()
            || digits.is_empty()
            || !digits.bytes().all(|c| c.is_ascii_digit())
        {
            return None;
        }
        let note = (octave.parse::<f64>().ok()? + 1.0) * 12.0 + f64::from(natural + accidental);
        return note.is_finite().then_some(note);
    }
    let (value, suffix) = parse_number(text)?;
    let lower = suffix.to_ascii_lowercase();
    let value = match format {
        AudioValueFormat::Percent { .. } => value / 100.0,
        AudioValueFormat::Hz { .. } if lower.contains("khz") => value * 1000.0,
        AudioValueFormat::Khz { .. } if lower.contains("hz") && !lower.contains("khz") => {
            value / 1000.0
        }
        AudioValueFormat::Milliseconds { .. } if lower == "s" => value * 1000.0,
        _ => value,
    };
    value.is_finite().then_some(value)
}

pub const VU_INTEGRATION_MS: f64 = 300.0;
pub const PPM_ATTACK_MS: f64 = 10.0;
pub const PPM_RELEASE_MS: f64 = 1500.0;
pub const RMS_WINDOW_MS: f64 = 300.0;
pub const PEAK_HOLD_MS: f64 = 1500.0;
pub const PEAK_DECAY_DB_PER_SECOND: f64 = 20.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AudioMeterMode {
    Vu,
    Ppm,
    #[default]
    SamplePeak,
    Rms,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MeterFeedFrame {
    pub at_ms: f64,
    pub peak: f64,
    pub mean_square: f64,
    pub duration_ms: f64,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RmsSlice {
    pub mean_square: f64,
    pub duration_ms: f64,
}
#[derive(Clone, Debug, PartialEq)]
pub struct AudioMeterContext {
    pub mode: AudioMeterMode,
    pub min_db: f64,
    pub max_db: f64,
    pub enabled: bool,
    pub last_at_ms: Option<f64>,
    pub input_db: f64,
    pub ballistic_db: f64,
    pub peak_hold_db: Option<f64>,
    pub peak_hold_until_ms: Option<f64>,
    pub clip: bool,
    pub rms_window: Vec<RmsSlice>,
}
impl Default for AudioMeterContext {
    fn default() -> Self {
        Self {
            mode: AudioMeterMode::SamplePeak,
            min_db: -60.0,
            max_db: 0.0,
            enabled: true,
            last_at_ms: None,
            input_db: -60.0,
            ballistic_db: -60.0,
            peak_hold_db: None,
            peak_hold_until_ms: None,
            clip: false,
            rms_window: vec![],
        }
    }
}

pub fn amplitude_to_db(amplitude: f64) -> f64 {
    if amplitude > 0.0 {
        20.0 * amplitude.log10()
    } else {
        f64::NEG_INFINITY
    }
}
pub fn db_to_amplitude(db: f64) -> f64 {
    if db.is_finite() {
        10_f64.powf(db / 20.0)
    } else {
        0.0
    }
}
pub fn normalize_meter_db(db: f64, min: f64, max: f64) -> f64 {
    if max <= min || !db.is_finite() {
        0.0
    } else {
        ((db - min) / (max - min)).clamp(0.0, 1.0)
    }
}

fn smooth_amplitude(current_db: f64, target: f64, elapsed: f64, time: f64) -> f64 {
    let alpha = 1.0 - (-elapsed.max(0.0) / time).exp();
    amplitude_to_db(db_to_amplitude(current_db) + (target - db_to_amplitude(current_db)) * alpha)
}

fn push_rms(window: &[RmsSlice], frame: MeterFeedFrame) -> Vec<RmsSlice> {
    let mut next = window.to_vec();
    next.push(RmsSlice {
        mean_square: frame.mean_square.max(0.0),
        duration_ms: frame.duration_ms.max(0.0),
    });
    let mut excess = next.iter().map(|s| s.duration_ms).sum::<f64>() - RMS_WINDOW_MS;
    while excess > 0.0 && !next.is_empty() {
        if next[0].duration_ms <= excess {
            excess -= next.remove(0).duration_ms;
        } else {
            next[0].duration_ms -= excess;
            excess = 0.0;
        }
    }
    next
}

fn meter_peak_hold(
    context: &AudioMeterContext,
    at_ms: f64,
    input_db: f64,
) -> (Option<f64>, Option<f64>) {
    let new_hold = (Some(input_db), Some(at_ms + PEAK_HOLD_MS));
    let Some(held_peak) = context.peak_hold_db else {
        return new_hold;
    };
    if input_db >= held_peak {
        return new_hold;
    }

    let hold = context.peak_hold_until_ms.unwrap_or(at_ms);
    if at_ms <= hold {
        return (Some(held_peak), context.peak_hold_until_ms);
    }

    let start = context.last_at_ms.unwrap_or(hold).max(hold);
    let decayed = held_peak - (at_ms - start) / 1000.0 * PEAK_DECAY_DB_PER_SECOND;
    (Some(decayed.max(context.min_db)), Some(hold))
}

pub fn push_meter_frame(context: &AudioMeterContext, frame: MeterFeedFrame) -> AudioMeterContext {
    if !context.enabled
        || !frame.at_ms.is_finite()
        || !frame.peak.is_finite()
        || !frame.mean_square.is_finite()
        || !frame.duration_ms.is_finite()
        || frame.peak < 0.0
        || frame.mean_square < 0.0
        || frame.duration_ms <= 0.0
        || context.last_at_ms.is_some_and(|last| frame.at_ms < last)
    {
        return context.clone();
    }
    let elapsed = context
        .last_at_ms
        .map_or(frame.duration_ms, |last| (frame.at_ms - last).max(0.0));
    let peak = frame.peak.max(0.0);
    let input_db = amplitude_to_db(peak).max(context.min_db);
    let rms_window = push_rms(&context.rms_window, frame);
    let ballistic = match context.mode {
        AudioMeterMode::Vu => smooth_amplitude(
            context.ballistic_db,
            frame.mean_square.max(0.0).sqrt(),
            elapsed,
            VU_INTEGRATION_MS,
        ),
        AudioMeterMode::Ppm => smooth_amplitude(
            context.ballistic_db,
            peak,
            elapsed,
            if input_db >= context.ballistic_db {
                PPM_ATTACK_MS
            } else {
                PPM_RELEASE_MS
            },
        ),
        AudioMeterMode::SamplePeak if input_db >= context.ballistic_db => input_db,
        AudioMeterMode::SamplePeak => (context.ballistic_db
            - elapsed / 1000.0 * PEAK_DECAY_DB_PER_SECOND)
            .max(input_db)
            .max(context.min_db),
        AudioMeterMode::Rms => {
            let duration = rms_window.iter().map(|s| s.duration_ms).sum::<f64>();
            if duration <= 0.0 {
                context.min_db
            } else {
                amplitude_to_db(
                    (rms_window
                        .iter()
                        .map(|s| s.mean_square * s.duration_ms)
                        .sum::<f64>()
                        / duration)
                        .sqrt(),
                )
                .max(context.min_db)
            }
        }
    };
    let (peak_hold_db, peak_hold_until_ms) = meter_peak_hold(context, frame.at_ms, input_db);
    AudioMeterContext {
        last_at_ms: Some(frame.at_ms),
        input_db,
        ballistic_db: clamp_value(ballistic, context.min_db, context.max_db),
        peak_hold_db,
        peak_hold_until_ms,
        clip: context.clip || peak >= 1.0,
        rms_window,
        ..context.clone()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioMeterVisualState {
    pub control: AudioControlVisualState,
    pub ballistic_value: f64,
    pub peak_hold: Option<f64>,
    pub clip: bool,
}
impl AudioMeterContext {
    pub fn visual_state(&self) -> AudioMeterVisualState {
        AudioMeterVisualState {
            control: AudioControlVisualState {
                value_norm: normalize_meter_db(self.input_db, self.min_db, self.max_db),
                raw_value: self.input_db,
                bipolar_center: None,
                hover: false,
                focus: false,
                drag: DragState::None,
                automation: AutomationState::None,
                enabled: self.enabled,
            },
            ballistic_value: normalize_meter_db(self.ballistic_db, self.min_db, self.max_db),
            peak_hold: self
                .peak_hold_db
                .map(|db| normalize_meter_db(db, self.min_db, self.max_db)),
            clip: self.clip,
        }
    }
}

pub const GAIN_REDUCTION_ATTACK_MS: f64 = 10.0;
pub const GAIN_REDUCTION_RELEASE_MS: f64 = 300.0;
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GainReductionFrame {
    pub at_ms: f64,
    pub reduction_db: f64,
    pub duration_ms: f64,
}
#[derive(Clone, Debug, PartialEq)]
pub struct GainReductionContext {
    pub max_reduction_db: f64,
    pub enabled: bool,
    pub last_at_ms: Option<f64>,
    pub reduction_db: f64,
    pub ballistic_db: f64,
}
impl Default for GainReductionContext {
    fn default() -> Self {
        Self {
            max_reduction_db: 30.0,
            enabled: true,
            last_at_ms: None,
            reduction_db: 0.0,
            ballistic_db: 0.0,
        }
    }
}
pub fn push_gain_reduction_frame(
    context: &GainReductionContext,
    frame: GainReductionFrame,
) -> GainReductionContext {
    if !context.enabled
        || !frame.at_ms.is_finite()
        || !frame.reduction_db.is_finite()
        || !frame.duration_ms.is_finite()
        || frame.reduction_db < 0.0
        || frame.duration_ms <= 0.0
        || context.last_at_ms.is_some_and(|last| frame.at_ms < last)
    {
        return context.clone();
    }
    let elapsed = context
        .last_at_ms
        .map_or(frame.duration_ms, |last| frame.at_ms - last);
    let reduction = clamp_value(frame.reduction_db, 0.0, context.max_reduction_db);
    let time = if reduction >= context.ballistic_db {
        GAIN_REDUCTION_ATTACK_MS
    } else {
        GAIN_REDUCTION_RELEASE_MS
    };
    let alpha = 1.0 - (-elapsed.max(0.0) / time).exp();
    GainReductionContext {
        last_at_ms: Some(frame.at_ms),
        reduction_db: reduction,
        ballistic_db: clamp_value(
            context.ballistic_db + (reduction - context.ballistic_db) * alpha,
            0.0,
            context.max_reduction_db,
        ),
        ..context.clone()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct GainReductionVisualState {
    pub meter: AudioMeterVisualState,
    pub reduction_db: f64,
}
impl GainReductionContext {
    pub fn visual_state(&self) -> GainReductionVisualState {
        let max = self.max_reduction_db.max(f64::EPSILON);
        GainReductionVisualState {
            meter: AudioMeterVisualState {
                control: AudioControlVisualState {
                    value_norm: (self.reduction_db / max).clamp(0.0, 1.0),
                    raw_value: self.reduction_db,
                    bipolar_center: None,
                    hover: false,
                    focus: false,
                    drag: DragState::None,
                    automation: AutomationState::None,
                    enabled: self.enabled,
                },
                ballistic_value: (self.ballistic_db / max).clamp(0.0, 1.0),
                peak_hold: None,
                clip: false,
            },
            reduction_db: self.reduction_db,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AudioSwitchMode {
    #[default]
    Latch,
    Momentary,
    Multi,
}
#[derive(Clone, Debug, PartialEq)]
pub struct AudioSwitchVisualState {
    pub state: usize,
    pub state_count: usize,
    pub pressed: bool,
    pub lamp_on: bool,
    pub hover: bool,
    pub focus: bool,
    pub enabled: bool,
}
pub fn switch_visual_state(
    mode: AudioSwitchMode,
    state: usize,
    count: usize,
    pressed: bool,
    lamp: Option<bool>,
    enabled: bool,
) -> AudioSwitchVisualState {
    let count = count.max(2);
    let state = state.min(count - 1);
    let _ = mode;
    AudioSwitchVisualState {
        state,
        state_count: count,
        pressed,
        lamp_on: lamp.unwrap_or(state > 0),
        hover: false,
        focus: false,
        enabled,
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioSwitchContext {
    pub mode: AudioSwitchMode,
    pub state: usize,
    pub state_count: usize,
    pub lamp_on: Option<bool>,
    pub pressed: bool,
    pub disabled: bool,
}
impl Default for AudioSwitchContext {
    fn default() -> Self {
        Self {
            mode: AudioSwitchMode::Latch,
            state: 0,
            state_count: 2,
            lamp_on: None,
            pressed: false,
            disabled: false,
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AudioSwitchEvent {
    Press,
    Release,
    Cancel,
    Previous,
    Next,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AudioSwitchEffect {
    StateChange(usize),
    StateCommit(usize),
}

pub fn audio_switch_transition(
    mut context: AudioSwitchContext,
    event: AudioSwitchEvent,
) -> (AudioSwitchContext, Vec<AudioSwitchEffect>) {
    context.state_count = context.state_count.max(2);
    context.state = context.state.min(context.state_count - 1);
    match (context.mode, event) {
        (_, AudioSwitchEvent::Press) if context.disabled || context.pressed => (context, vec![]),
        (AudioSwitchMode::Momentary, AudioSwitchEvent::Press) => {
            context.pressed = true;
            context.state = 1;
            (context, vec![AudioSwitchEffect::StateChange(1)])
        }
        (_, AudioSwitchEvent::Press) => {
            context.pressed = true;
            (context, vec![])
        }
        (AudioSwitchMode::Momentary, AudioSwitchEvent::Release | AudioSwitchEvent::Cancel)
            if context.pressed =>
        {
            context.pressed = false;
            context.state = 0;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(0),
                    AudioSwitchEffect::StateCommit(0),
                ],
            )
        }
        (_, AudioSwitchEvent::Release) if context.disabled => {
            context.pressed = false;
            (context, vec![])
        }
        (AudioSwitchMode::Latch, AudioSwitchEvent::Release) if context.pressed => {
            context.pressed = false;
            context.state = usize::from(context.state == 0);
            let state = context.state;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(state),
                    AudioSwitchEffect::StateCommit(state),
                ],
            )
        }
        (AudioSwitchMode::Multi, AudioSwitchEvent::Release) if context.pressed => {
            context.pressed = false;
            context.state = (context.state + 1) % context.state_count;
            let state = context.state;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(state),
                    AudioSwitchEffect::StateCommit(state),
                ],
            )
        }
        (_, AudioSwitchEvent::Cancel) => {
            context.pressed = false;
            (context, vec![])
        }
        (_, AudioSwitchEvent::Previous | AudioSwitchEvent::Next) if !context.disabled => {
            context.state = if event == AudioSwitchEvent::Next {
                (context.state + 1) % context.state_count
            } else if context.state == 0 {
                context.state_count - 1
            } else {
                context.state - 1
            };
            let state = context.state;
            (
                context,
                vec![
                    AudioSwitchEffect::StateChange(state),
                    AudioSwitchEffect::StateCommit(state),
                ],
            )
        }
        _ => (context, vec![]),
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopePoint {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub curve: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum EnvelopePointError {
    EmptyId,
    DuplicateId(String),
}

impl std::fmt::Display for EnvelopePointError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::EmptyId => f.write_str("envelope point ids must be non-empty"),
            Self::DuplicateId(id) => write!(f, "duplicate envelope point id {id:?}"),
        }
    }
}

impl std::error::Error for EnvelopePointError {}

#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopeVisualPoint {
    pub id: String,
    pub x_norm: f64,
    pub y_norm: f64,
    pub curve: f64,
    pub selected: bool,
    pub dragging: bool,
}
#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopeVisualState {
    pub points: Vec<EnvelopeVisualPoint>,
    pub hover_point_id: Option<String>,
    pub focus: bool,
    pub enabled: bool,
}
pub fn envelope_segment_value_at(from: &EnvelopePoint, to: &EnvelopePoint, t: f64) -> f64 {
    let t = finite_or_zero(t).clamp(0.0, 1.0);
    let shaped = if from.curve == 0.0 {
        t
    } else if from.curve > 0.0 {
        t.powf(1.0 + from.curve * 4.0)
    } else {
        1.0 - (1.0 - t).powf(1.0 + from.curve.abs() * 4.0)
    };
    from.y + (to.y - from.y) * shaped
}

fn finite_or_zero(value: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        0.0
    }
}

fn normalize_envelope_points_in_place(
    points: &mut [EnvelopePoint],
) -> Result<(), EnvelopePointError> {
    let mut seen = std::collections::HashSet::with_capacity(points.len());
    for point in points.iter() {
        if point.id.is_empty() {
            return Err(EnvelopePointError::EmptyId);
        }
        if !seen.insert(point.id.as_str()) {
            return Err(EnvelopePointError::DuplicateId(point.id.clone()));
        }
    }
    for point in points.iter_mut() {
        point.x = finite_or_zero(point.x).clamp(0.0, 1.0) + 0.0;
        point.y = finite_or_zero(point.y).clamp(0.0, 1.0) + 0.0;
        point.curve = finite_or_zero(point.curve).clamp(-1.0, 1.0);
    }
    points.sort_by(|a, b| a.x.total_cmp(&b.x));
    Ok(())
}

/// Clamp point coordinates and curves, and sort by x. Non-finite values become zero.
///
/// # Errors
///
/// Returns an error if any id is empty or appears more than once.
pub fn normalize_envelope_points(
    points: &[EnvelopePoint],
) -> Result<Vec<EnvelopePoint>, EnvelopePointError> {
    let mut next = points.to_vec();
    normalize_envelope_points_in_place(&mut next)?;
    Ok(next)
}

/// Move a point and normalize the result.
///
/// # Errors
///
/// Returns an error if any id is empty or appears more than once.
pub fn move_envelope_point(
    points: &[EnvelopePoint],
    id: &str,
    x: f64,
    y: f64,
) -> Result<Vec<EnvelopePoint>, EnvelopePointError> {
    let mut next = points.to_vec();
    if let Some(point) = next.iter_mut().find(|point| point.id == id) {
        point.x = x;
        point.y = y;
    }
    normalize_envelope_points_in_place(&mut next)?;
    Ok(next)
}

/// Remove a point from a normalized envelope.
///
/// # Errors
///
/// Returns an error if any id is empty or appears more than once.
pub fn remove_envelope_point(
    points: &[EnvelopePoint],
    id: &str,
) -> Result<Vec<EnvelopePoint>, EnvelopePointError> {
    let mut next = normalize_envelope_points(points)?;
    next.retain(|point| point.id != id);
    Ok(next)
}

#[derive(Clone, Debug, PartialEq)]
pub struct XYPadVisualState {
    pub x_norm: f64,
    pub y_norm: f64,
    pub raw_x: f64,
    pub raw_y: f64,
    pub hover: bool,
    pub focus: bool,
    pub drag: DragState,
    pub automation: AutomationState,
    pub enabled: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum XYPadAxis {
    X,
    Y,
}

#[derive(Clone, Debug, PartialEq)]
pub struct XYPadContext {
    pub x: f64,
    pub y: f64,
    pub min_x: f64,
    pub max_x: f64,
    pub min_y: f64,
    pub max_y: f64,
    pub law_x: AudioValueLaw,
    pub law_y: AudioValueLaw,
    pub default_x: f64,
    pub default_y: f64,
    pub keyboard_step_x: f64,
    pub keyboard_step_y: f64,
    pub hover: bool,
    pub focus: bool,
    pub drag: DragState,
    pub automation: AutomationState,
    /// Pair anchored when the gesture began or last rebased.
    pub drag_start_x: f64,
    pub drag_start_y: f64,
    /// Normalized pointer position anchored with the start pair.
    pub drag_start_norm_x: f64,
    pub drag_start_norm_y: f64,
    pub disabled: bool,
}
impl Default for XYPadContext {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            min_x: 0.0,
            max_x: 1.0,
            min_y: 0.0,
            max_y: 1.0,
            law_x: AudioValueLaw::Linear,
            law_y: AudioValueLaw::Linear,
            default_x: 0.0,
            default_y: 0.0,
            keyboard_step_x: 0.01,
            keyboard_step_y: 0.01,
            hover: false,
            focus: false,
            drag: DragState::None,
            automation: AutomationState::None,
            drag_start_x: 0.0,
            drag_start_y: 0.0,
            drag_start_norm_x: 0.0,
            drag_start_norm_y: 0.0,
            disabled: false,
        }
    }
}
impl XYPadContext {
    pub fn visual_state(&self) -> XYPadVisualState {
        XYPadVisualState {
            x_norm: normalize_value(self.x, self.min_x, self.max_x, self.law_x),
            y_norm: normalize_value(self.y, self.min_y, self.max_y, self.law_y),
            raw_x: self.x,
            raw_y: self.y,
            hover: self.hover,
            focus: self.focus,
            drag: self.drag,
            automation: self.automation,
            enabled: !self.disabled,
        }
    }

    fn constrained(&self, x: f64, y: f64) -> (f64, f64) {
        (
            constrain_value(x, self.min_x, self.max_x, self.law_x),
            constrain_value(y, self.min_y, self.max_y, self.law_y),
        )
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum XYPadEvent {
    /// Host-owned pair replacement. Not a user gesture, so it emits nothing.
    SetValues {
        x: f64,
        y: f64,
    },
    Hover {
        value: bool,
    },
    Focus {
        value: bool,
    },
    SetAutomation {
        value: AutomationState,
    },
    DragBegin {
        x_norm: f64,
        y_norm: f64,
        fine: bool,
    },
    DragMove {
        x_norm: f64,
        y_norm: f64,
        fine: bool,
    },
    DragEnd,
    DragCancel,
    Reset,
    Nudge {
        axis: XYPadAxis,
        direction: i8,
        multiplier: f64,
        fine: bool,
    },
    Bound {
        axis: XYPadAxis,
        bound: ValueBound,
    },
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum XYPadEffect {
    ValueChange(f64, f64),
    ValueCommit(f64, f64),
    GestureBegin,
    GestureEnd,
}

/// Keys, bounds, and reset move the pair atomically: one change plus one
/// commit carrying both axes. Axis values are never emitted separately.
fn xy_atomic(context: &mut XYPadContext, x: f64, y: f64) -> Vec<XYPadEffect> {
    let (x, y) = context.constrained(x, y);
    context.x = x;
    context.y = y;
    vec![
        XYPadEffect::ValueChange(x, y),
        XYPadEffect::ValueCommit(x, y),
    ]
}

pub fn xy_pad_transition(
    mut context: XYPadContext,
    event: XYPadEvent,
) -> (XYPadContext, Vec<XYPadEffect>) {
    let effects = match event {
        XYPadEvent::SetValues { x, y } => {
            let (x, y) = context.constrained(x, y);
            context.x = x;
            context.y = y;
            vec![]
        }
        XYPadEvent::Hover { value } => {
            context.hover = value;
            vec![]
        }
        XYPadEvent::Focus { value } => {
            context.focus = value;
            vec![]
        }
        XYPadEvent::SetAutomation { value } => {
            context.automation = value;
            vec![]
        }
        XYPadEvent::Reset => {
            if context.disabled {
                vec![]
            } else {
                let (x, y) = (context.default_x, context.default_y);
                xy_atomic(&mut context, x, y)
            }
        }
        // One accepted gesture at a time: a second begin cannot reopen or
        // re-anchor an open one, so begin/end stay paired exactly once.
        XYPadEvent::DragBegin {
            x_norm,
            y_norm,
            fine,
        } => {
            if context.disabled || context.drag != DragState::None {
                vec![]
            } else {
                // A coarse press moves the pair to the accepted press
                // position; a fine press only anchors.
                let (x, y) = if fine {
                    (context.x, context.y)
                } else {
                    context.constrained(
                        denormalize_value(x_norm, context.min_x, context.max_x, context.law_x),
                        denormalize_value(y_norm, context.min_y, context.max_y, context.law_y),
                    )
                };
                context.x = x;
                context.y = y;
                context.drag = if fine {
                    DragState::Fine
                } else {
                    DragState::Coarse
                };
                context.drag_start_x = x;
                context.drag_start_y = y;
                context.drag_start_norm_x = x_norm;
                context.drag_start_norm_y = y_norm;
                if fine {
                    vec![XYPadEffect::GestureBegin]
                } else {
                    vec![XYPadEffect::GestureBegin, XYPadEffect::ValueChange(x, y)]
                }
            }
        }
        XYPadEvent::DragMove {
            x_norm,
            y_norm,
            fine,
        } => {
            let next = if fine {
                DragState::Fine
            } else {
                DragState::Coarse
            };
            if context.disabled || context.drag == DragState::None {
                vec![]
            } else if next != context.drag {
                // Modifier flip rebases both axes at the current pair and
                // pointer; travel resumes from the next move.
                context.drag = next;
                context.drag_start_x = context.x;
                context.drag_start_y = context.y;
                context.drag_start_norm_x = x_norm;
                context.drag_start_norm_y = y_norm;
                vec![]
            } else {
                let start_x_norm = normalize_value(
                    context.drag_start_x,
                    context.min_x,
                    context.max_x,
                    context.law_x,
                );
                let start_y_norm = normalize_value(
                    context.drag_start_y,
                    context.min_y,
                    context.max_y,
                    context.law_y,
                );
                let target_x = if fine {
                    start_x_norm + (x_norm - context.drag_start_norm_x) * 0.1
                } else {
                    x_norm
                };
                let target_y = if fine {
                    start_y_norm + (y_norm - context.drag_start_norm_y) * 0.1
                } else {
                    y_norm
                };
                let (x, y) = context.constrained(
                    denormalize_value(target_x, context.min_x, context.max_x, context.law_x),
                    denormalize_value(target_y, context.min_y, context.max_y, context.law_y),
                );
                context.x = x;
                context.y = y;
                vec![XYPadEffect::ValueChange(x, y)]
            }
        }
        // Release and cancellation close the gesture the same way and are inert
        // once it is closed, so repeated, stale, lost-capture, and teardown
        // terminals cannot duplicate the pair.
        XYPadEvent::DragEnd | XYPadEvent::DragCancel => {
            if context.drag == DragState::None {
                vec![]
            } else {
                context.drag = DragState::None;
                vec![
                    XYPadEffect::ValueCommit(context.x, context.y),
                    XYPadEffect::GestureEnd,
                ]
            }
        }
        XYPadEvent::Nudge {
            axis,
            direction,
            multiplier,
            fine,
        } => {
            if context.disabled {
                vec![]
            } else {
                let scale = if fine { 0.1 } else { 1.0 };
                let (x, y) = match axis {
                    XYPadAxis::X => (
                        context.x + direction as f64 * context.keyboard_step_x * multiplier * scale,
                        context.y,
                    ),
                    XYPadAxis::Y => (
                        context.x,
                        context.y + direction as f64 * context.keyboard_step_y * multiplier * scale,
                    ),
                };
                xy_atomic(&mut context, x, y)
            }
        }
        XYPadEvent::Bound { axis, bound } => {
            if context.disabled {
                vec![]
            } else {
                let (x, y) = match (axis, bound) {
                    (XYPadAxis::X, ValueBound::Min) => (context.min_x, context.y),
                    (XYPadAxis::X, ValueBound::Max) => (context.max_x, context.y),
                    (XYPadAxis::Y, ValueBound::Min) => (context.x, context.min_y),
                    (XYPadAxis::Y, ValueBound::Max) => (context.x, context.max_y),
                };
                xy_atomic(&mut context, x, y)
            }
        }
    };
    (context, effects)
}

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
    let note =
        i16::from(context.computer_base_note) + offset + i16::from(context.octave_shift) * 12;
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

pub fn keyboard_velocity(depth_norm: f64) -> u8 {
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
        let count = usize::from(last - first) + 1;
        if context.orientation == KeyboardOrientation::Horizontal {
            let column = ((axis * count as f64).floor() as usize).min(count - 1);
            return Some(first + column as u8);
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
    context.focused_note = Some(next as u8);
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

pub const WAVEFORM_MAX_COLUMNS: usize = 4096;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WaveformPeakPair {
    pub min: f64,
    pub max: f64,
}
#[derive(Clone, Debug, PartialEq)]
pub struct WaveformPeakLevel {
    pub samples_per_peak: usize,
    pub peaks: Vec<WaveformPeakPair>,
}
#[derive(Clone, Debug, PartialEq)]
pub struct WaveformPeakPyramid {
    pub sample_count: usize,
    pub levels: Vec<WaveformPeakLevel>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WaveformSelection {
    pub start: usize,
    pub end: usize,
}
#[derive(Clone, Debug, PartialEq)]
pub struct WaveformVisualState {
    pub sample_count: usize,
    pub visible_start: usize,
    pub visible_end: usize,
    pub columns: Vec<WaveformPeakPair>,
    pub cursor_sample: Option<usize>,
    pub selection: Option<WaveformSelection>,
    pub focus: bool,
    pub enabled: bool,
}
#[derive(Clone, Debug, PartialEq)]
pub struct WaveformContext {
    pub pyramid: WaveformPeakPyramid,
    pub visible_start: usize,
    pub visible_end: usize,
    pub column_count: usize,
    pub cursor_sample: Option<usize>,
    pub selection: Option<WaveformSelection>,
    pub selection_anchor: Option<usize>,
    pub selecting: bool,
    pub focus: bool,
    pub disabled: bool,
}

pub fn validate_peak_pyramid(pyramid: &WaveformPeakPyramid) -> bool {
    let mut previous = 0;
    pyramid.levels.iter().all(|level| {
        let valid = level.samples_per_peak > previous
            && level
                .peaks
                .iter()
                .all(|peak| peak.min.is_finite() && peak.max.is_finite() && peak.min <= peak.max);
        previous = level.samples_per_peak;
        valid
    })
}

pub fn waveform_columns(context: &WaveformContext) -> Vec<WaveformPeakPair> {
    if !validate_peak_pyramid(&context.pyramid) || context.visible_end <= context.visible_start {
        return vec![];
    }
    let span = context.visible_end - context.visible_start;
    let target = context.column_count.clamp(1, WAVEFORM_MAX_COLUMNS);
    let Some(level) = context
        .pyramid
        .levels
        .iter()
        .find(|level| span.div_ceil(level.samples_per_peak) <= target)
        .or_else(|| context.pyramid.levels.last())
    else {
        return vec![];
    };
    let first = context.visible_start / level.samples_per_peak;
    let last = context
        .visible_end
        .div_ceil(level.samples_per_peak)
        .min(level.peaks.len());
    let source = &level.peaks[first.min(last)..last];
    let count = target.min(source.len());
    (0..count)
        .map(|column| {
            let start = column * source.len() / count;
            let end = ((column + 1) * source.len()).div_ceil(count).max(start + 1);
            WaveformPeakPair {
                min: source[start..end]
                    .iter()
                    .map(|peak| peak.min)
                    .fold(f64::INFINITY, f64::min)
                    .clamp(-1.0, 1.0),
                max: source[start..end]
                    .iter()
                    .map(|peak| peak.max)
                    .fold(f64::NEG_INFINITY, f64::max)
                    .clamp(-1.0, 1.0),
            }
        })
        .collect()
}

impl WaveformContext {
    pub fn visual_state(&self) -> WaveformVisualState {
        WaveformVisualState {
            sample_count: self.pyramid.sample_count,
            visible_start: self.visible_start,
            visible_end: self.visible_end,
            columns: waveform_columns(self),
            cursor_sample: self.cursor_sample,
            selection: self.selection,
            focus: self.focus,
            enabled: !self.disabled,
        }
    }
    pub fn select_begin(mut self, sample: usize) -> Self {
        if !self.disabled {
            let sample = sample.clamp(
                self.visible_start,
                self.visible_end.saturating_sub(1).max(self.visible_start),
            );
            self.cursor_sample = Some(sample);
            self.selection = Some(WaveformSelection {
                start: sample,
                end: sample,
            });
            self.selection_anchor = Some(sample);
            self.selecting = true;
        }
        self
    }
    pub fn select_move(mut self, sample: usize) -> Self {
        if self.selecting {
            let sample = sample.clamp(
                self.visible_start,
                self.visible_end.saturating_sub(1).max(self.visible_start),
            );
            let anchor = self.selection_anchor.unwrap_or(sample);
            self.cursor_sample = Some(sample);
            self.selection = Some(WaveformSelection {
                start: anchor.min(sample),
                end: anchor.max(sample),
            });
        }
        self
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModMatrixHeader {
    pub id: String,
    pub label: String,
}
#[derive(Clone, Debug, PartialEq)]
pub struct ModMatrixCellParameters {
    pub min: f64,
    pub max: f64,
    pub step: f64,
    pub law: AudioValueLaw,
}

impl ModMatrixCellParameters {
    fn has_valid_range(&self) -> bool {
        self.min.is_finite() && self.max.is_finite() && self.min < self.max
    }

    fn can_map_amount(&self) -> bool {
        self.has_valid_range() && valid_law(continuous_law(self.law), self.min, self.max)
    }
}

impl Default for ModMatrixCellParameters {
    fn default() -> Self {
        Self {
            min: -1.0,
            max: 1.0,
            step: 0.01,
            law: AudioValueLaw::BipolarCenter { center: 0.0 },
        }
    }
}
#[derive(Clone, Debug, PartialEq)]
pub struct ModMatrixCell {
    pub source_id: String,
    pub destination_id: String,
    pub amount: f64,
    pub enabled: bool,
    pub parameters: ModMatrixCellParameters,
}

impl ModMatrixCell {
    fn slider_context(&self, disabled: bool) -> Option<crate::slider::SliderControlContext> {
        let parameters = &self.parameters;
        if !parameters.can_map_amount() {
            return None;
        }
        Some(crate::slider::SliderControlContext {
            value: self.amount,
            min: parameters.min,
            max: parameters.max,
            step: parameters.step,
            disabled,
            law: parameters.law,
            polarity: if parameters.min < 0.0 && parameters.max > 0.0 {
                crate::slider::SliderPolarity::Bipolar
            } else {
                crate::slider::SliderPolarity::Unipolar
            },
            center_value: None,
            pointer_active: false,
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ModMatrixVisualCell {
    pub cell: ModMatrixCell,
    pub amount_norm: f64,
    pub zero_norm: f64,
    pub fill_start_norm: f64,
    pub fill_span_norm: f64,
    pub focused: bool,
}
#[derive(Clone, Debug, PartialEq)]
pub struct ModMatrixVisualState {
    pub sources: Vec<ModMatrixHeader>,
    pub destinations: Vec<ModMatrixHeader>,
    pub cells: Vec<ModMatrixVisualCell>,
    pub focus: Option<(String, String)>,
    pub enabled: bool,
}
#[derive(Clone, Debug, PartialEq)]
pub struct ModMatrixContext {
    pub sources: Vec<ModMatrixHeader>,
    pub destinations: Vec<ModMatrixHeader>,
    pub cells: Vec<ModMatrixCell>,
    pub focus_row: Option<usize>,
    pub focus_column: Option<usize>,
    pub step: f64,
    pub disabled: bool,
}

impl ModMatrixContext {
    pub fn new(
        sources: Vec<ModMatrixHeader>,
        destinations: Vec<ModMatrixHeader>,
        supplied: Vec<ModMatrixCell>,
    ) -> Self {
        assert!(
            sources.iter().all(|header| !header.id.is_empty())
                && sources
                    .iter()
                    .enumerate()
                    .all(|(index, header)| sources[..index]
                        .iter()
                        .all(|prior| prior.id != header.id)),
            "mod matrix source ids must be non-empty and unique"
        );
        assert!(
            destinations.iter().all(|header| !header.id.is_empty())
                && destinations
                    .iter()
                    .enumerate()
                    .all(|(index, header)| destinations[..index]
                        .iter()
                        .all(|prior| prior.id != header.id)),
            "mod matrix destination ids must be non-empty and unique"
        );
        let cells = sources
            .iter()
            .flat_map(|source| {
                destinations.iter().map(|destination| {
                    supplied
                        .iter()
                        .rev()
                        .find(|cell| {
                            cell.source_id == source.id && cell.destination_id == destination.id
                        })
                        .cloned()
                        .unwrap_or(ModMatrixCell {
                            source_id: source.id.clone(),
                            destination_id: destination.id.clone(),
                            amount: 0.0,
                            enabled: false,
                            parameters: ModMatrixCellParameters::default(),
                        })
                })
            })
            .map(|mut cell| {
                assert!(
                    cell.parameters.has_valid_range(),
                    "mod matrix cell parameters require finite min < max"
                );
                assert!(
                    cell.parameters.step.is_finite() && cell.parameters.step >= 0.0,
                    "mod matrix cell step must be finite and non-negative"
                );
                assert!(
                    valid_law(
                        continuous_law(cell.parameters.law),
                        cell.parameters.min,
                        cell.parameters.max,
                    ),
                    "invalid mod matrix cell law"
                );
                let fallback = clamp_value(0.0, cell.parameters.min, cell.parameters.max);
                cell.amount = constrain_value(
                    if cell.amount.is_finite() {
                        cell.amount
                    } else {
                        fallback
                    },
                    cell.parameters.min,
                    cell.parameters.max,
                    cell.parameters.law,
                );
                cell
            })
            .collect();
        Self {
            sources,
            destinations,
            cells,
            focus_row: None,
            focus_column: None,
            step: 0.01,
            disabled: false,
        }
    }
    pub fn move_focus(mut self, rows: isize, columns: isize) -> Self {
        if !self.disabled && !self.sources.is_empty() && !self.destinations.is_empty() {
            self.focus_row = Some(
                self.focus_row
                    .unwrap_or(0)
                    .saturating_add_signed(rows)
                    .min(self.sources.len() - 1),
            );
            self.focus_column = Some(
                self.focus_column
                    .unwrap_or(0)
                    .saturating_add_signed(columns)
                    .min(self.destinations.len() - 1),
            );
        }
        self
    }
    fn focused_cell_index(&self) -> Option<usize> {
        let row = self.focus_row?;
        let column = self.focus_column?;
        self.sources.get(row)?;
        self.destinations.get(column)?;
        row.checked_mul(self.destinations.len())?
            .checked_add(column)
    }

    fn focused_cell_mut(&mut self) -> Option<&mut ModMatrixCell> {
        if self.disabled {
            return None;
        }
        let index = self.focused_cell_index()?;
        self.cells.get_mut(index)
    }

    pub fn toggle(mut self) -> Self {
        if let Some(cell) = self.focused_cell_mut() {
            cell.enabled = !cell.enabled;
        }
        self
    }
    pub fn nudge(mut self, direction: f64, fine: bool) -> Self {
        if let Some(cell) = self.focused_cell_mut() {
            let parameters = &cell.parameters;
            if !parameters.can_map_amount() {
                return self;
            }
            cell.amount = constrain_value(
                cell.amount + direction * parameters.step * if fine { 0.1 } else { 1.0 },
                parameters.min,
                parameters.max,
                parameters.law,
            );
        }
        self
    }
    pub fn set_normalized(mut self, norm: f64) -> Self {
        if let Some(cell) = self.focused_cell_mut() {
            let Some(slider) = cell.slider_context(false) else {
                return self;
            };
            let (next, _) = crate::slider::slider_control_transition(
                slider,
                crate::slider::SliderControlEvent::PointerBegin { value_norm: norm },
            );
            cell.amount = next.value;
        }
        self
    }
    pub fn visual_state(&self) -> ModMatrixVisualState {
        let focused = self.focused_cell_index();
        ModMatrixVisualState {
            sources: self.sources.clone(),
            destinations: self.destinations.clone(),
            cells: self
                .cells
                .iter()
                .enumerate()
                .map(|(index, cell)| {
                    let (amount_norm, zero_norm, fill_start_norm, fill_span_norm) = cell
                        .slider_context(self.disabled)
                        .map(crate::slider::slider_visual_state)
                        .map_or((0.0, 0.0, 0.0, 0.0), |slider| {
                            (
                                slider.value_norm,
                                slider.center_norm,
                                slider.fill_start_norm,
                                slider.fill_span_norm,
                            )
                        });
                    ModMatrixVisualCell {
                        cell: cell.clone(),
                        amount_norm,
                        zero_norm,
                        fill_start_norm,
                        fill_span_norm,
                        focused: focused == Some(index),
                    }
                })
                .collect(),
            focus: focused
                .and_then(|index| self.cells.get(index))
                .map(|cell| (cell.source_id.clone(), cell.destination_id.clone())),
            enabled: !self.disabled,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn phase_three_waveform_reduces_extrema_and_caps_columns() {
        let mut fine = vec![
            WaveformPeakPair {
                min: -0.2,
                max: 0.4
            };
            WAVEFORM_MAX_COLUMNS + 8
        ];
        fine[0] = WaveformPeakPair {
            min: -2.0,
            max: 1.5,
        };
        let context = WaveformContext {
            pyramid: WaveformPeakPyramid {
                sample_count: fine.len(),
                levels: vec![WaveformPeakLevel {
                    samples_per_peak: 1,
                    peaks: fine,
                }],
            },
            visible_start: 0,
            visible_end: WAVEFORM_MAX_COLUMNS + 8,
            column_count: WAVEFORM_MAX_COLUMNS + 10,
            cursor_sample: None,
            selection: None,
            selection_anchor: None,
            selecting: false,
            focus: false,
            disabled: false,
        };
        let columns = waveform_columns(&context);
        assert_eq!(columns.len(), WAVEFORM_MAX_COLUMNS);
        assert_eq!(
            columns[0],
            WaveformPeakPair {
                min: -1.0,
                max: 1.0
            }
        );
        let selected = context.select_begin(7).select_move(2);
        assert_eq!(
            selected.selection,
            Some(WaveformSelection { start: 2, end: 7 })
        );
    }

    #[test]
    fn phase_three_matrix_is_row_major_and_bipolar() {
        let headers = vec![
            ModMatrixHeader {
                id: "a".into(),
                label: "A".into(),
            },
            ModMatrixHeader {
                id: "b".into(),
                label: "B".into(),
            },
        ];
        let context = ModMatrixContext::new(headers.clone(), headers, vec![])
            .move_focus(1, 1)
            .toggle();
        assert_eq!(context.cells.len(), 4);
        assert!(context.cells[3].enabled);
        assert_eq!(context.visual_state().cells[0].amount_norm, 0.5);
    }

    #[test]
    fn matrix_uses_the_last_supplied_cell_and_ignores_stale_focus() {
        let header = ModMatrixHeader {
            id: "a".into(),
            label: "A".into(),
        };
        let first = ModMatrixCell {
            source_id: "a".into(),
            destination_id: "a".into(),
            amount: -0.5,
            enabled: false,
            parameters: ModMatrixCellParameters::default(),
        };
        let last = ModMatrixCell {
            amount: 0.5,
            enabled: true,
            ..first.clone()
        };
        let mut context = ModMatrixContext::new(
            vec![header.clone()],
            vec![header],
            vec![first, last.clone()],
        );
        assert_eq!(context.cells, [last.clone()]);
        context.focus_row = Some(usize::MAX);
        context.focus_column = Some(0);
        context = context.toggle().nudge(1.0, false).set_normalized(0.0);
        assert_eq!(context.cells, [last]);
        assert_eq!(context.visual_state().focus, None);
        context = context.move_focus(isize::MAX, 0);
        assert_eq!(context.visual_state().focus, Some(("a".into(), "a".into())));
        context.cells.clear();
        assert_eq!(context.toggle().visual_state().focus, None);
    }

    #[test]
    fn matrix_guards_amount_mapping_after_public_bounds_change() {
        let header = ModMatrixHeader {
            id: "a".into(),
            label: "A".into(),
        };
        let mut context =
            ModMatrixContext::new(vec![header.clone()], vec![header], vec![]).move_focus(0, 0);
        context.cells[0].amount = 0.25;
        for (min, max) in [
            (1.0, -1.0),
            (1.0, 1.0),
            (f64::NAN, 1.0),
            (-1.0, f64::NAN),
            (0.0, 1.0),
        ] {
            context.cells[0].parameters.min = min;
            context.cells[0].parameters.max = max;
            context = context.set_normalized(0.5).nudge(1.0, false);
            assert_eq!(context.cells[0].amount, 0.25);
            let visual = context.visual_state();
            let cell = &visual.cells[0];
            assert!(cell.focused);
            assert_eq!(
                (
                    cell.amount_norm,
                    cell.zero_norm,
                    cell.fill_start_norm,
                    cell.fill_span_norm
                ),
                (0.0, 0.0, 0.0, 0.0)
            );
        }
        context.cells[0].parameters = ModMatrixCellParameters::default();
        assert_eq!(context.set_normalized(0.5).cells[0].amount, 0.0);
    }

    #[test]
    fn phase_three_matrix_supports_per_cell_unipolar_parameters() {
        let headers = vec![ModMatrixHeader {
            id: "a".into(),
            label: "A".into(),
        }];
        let context = ModMatrixContext::new(
            headers.clone(),
            headers,
            vec![ModMatrixCell {
                source_id: "a".into(),
                destination_id: "a".into(),
                amount: 0.4,
                enabled: true,
                parameters: ModMatrixCellParameters {
                    min: 0.0,
                    max: 1.0,
                    step: 0.1,
                    law: AudioValueLaw::Linear,
                },
            }],
        )
        .move_focus(0, 0)
        .nudge(1.0, false)
        .set_normalized(0.75);
        let visual = context.visual_state();
        close(context.cells[0].amount, 0.8);
        close(visual.cells[0].amount_norm, 0.8);
        close(visual.cells[0].zero_norm, 0.0);
        close(visual.cells[0].fill_start_norm, 0.0);
        close(visual.cells[0].fill_span_norm, 0.8);
    }

    #[test]
    #[should_panic(expected = "mod matrix source ids must be non-empty and unique")]
    fn phase_three_matrix_rejects_duplicate_axis_ids() {
        let duplicates = vec![
            ModMatrixHeader {
                id: "a".into(),
                label: "A".into(),
            },
            ModMatrixHeader {
                id: "a".into(),
                label: "Again".into(),
            },
        ];
        let _ = ModMatrixContext::new(duplicates, vec![], vec![]);
    }
    fn close(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-9, "{a} != {b}");
    }
    #[test]
    fn law_golden_values_match_web() {
        close(
            normalize_value(1000.0, 20.0, 20_000.0, AudioValueLaw::Logarithmic),
            0.5663233347786729,
        );
        close(
            denormalize_value(0.5, 20.0, 20_000.0, AudioValueLaw::Logarithmic),
            632.4555320336758,
        );
        close(
            normalize_value(0.0, -1.0, 1.0, AudioValueLaw::BipolarCenter { center: 0.0 }),
            0.5,
        );
    }

    #[test]
    fn stepped_snap_preserves_grid_precision_and_rounds_ties_up() {
        assert_eq!(snap_value(0.34, 0.0, 0.1), 0.3);
        assert_eq!(snap_value(0.34, 0.025, 0.1), 0.325);
        assert_eq!(snap_value(3.4e-102, 0.0, 1e-102), 3e-102);
        assert_eq!(snap_value(-0.375, 0.0, 0.25), -0.25);
    }

    #[test]
    fn format_golden_values_match_web() {
        assert_eq!(
            format_value(-12.4, AudioValueFormat::Db { decimals: 1 }),
            "-12.4 dB"
        );
        assert_eq!(
            format_value(12_500.0, AudioValueFormat::Hz { decimals: 2 }),
            "12.5 kHz"
        );
        assert_eq!(format_value(60.0, AudioValueFormat::Note), "C4");
        assert_eq!(
            parse_value("2.5 kHz", AudioValueFormat::Hz { decimals: 2 }),
            Some(2500.0)
        );
        assert_eq!(parse_value("D♭4", AudioValueFormat::Note), Some(61.0));
    }

    #[test]
    fn formatting_rounds_exact_ties_away_from_zero() {
        let format = AudioValueFormat::Number { decimals: 1 };
        for (value, expected) in [(2.25, "2.3"), (-2.25, "-2.3"), (2.55, "2.5"), (-0.01, "-0")] {
            assert_eq!(format_value(value, format), expected);
        }
        assert_eq!(format_value(-0.0, format), "0");
        assert_eq!(format_value(1e21, format), "1e+21");
    }

    #[test]
    fn type_in_accepts_numeric_prefixes_and_finite_conversions() {
        let hz = AudioValueFormat::Hz { decimals: 1 };
        let ms = AudioValueFormat::Milliseconds { decimals: 1 };
        let note = AudioValueFormat::Note;
        for (text, format, expected) in [
            ("440Hz", hz, Some(440.0)),
            ("-6dB", AudioValueFormat::Db { decimals: 1 }, Some(-6.0)),
            ("4:1", AudioValueFormat::Ratio { decimals: 1 }, Some(4.0)),
            ("60", note, Some(60.0)),
            ("C200000000", note, Some(2_400_000_012.0)),
            ("1.5s", ms, Some(1500.0)),
            ("5 secs", ms, Some(5.0)),
            ("1,5e+2Hz", hz, Some(150.0)),
            ("1e+Hz", hz, Some(1.0)),
            ("1e308kHz", hz, None),
        ] {
            assert_eq!(parse_value(text, format), expected, "{text}");
        }
    }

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
    #[test]
    fn meter_ballistics_match_constants() {
        let mut vu = AudioMeterContext {
            mode: AudioMeterMode::Vu,
            ballistic_db: f64::NEG_INFINITY,
            ..Default::default()
        };
        vu = push_meter_frame(
            &vu,
            MeterFeedFrame {
                at_ms: 300.0,
                peak: 1.0,
                mean_square: 1.0,
                duration_ms: 300.0,
            },
        );
        close(db_to_amplitude(vu.ballistic_db), 1.0 - (-1.0_f64).exp());
        let peak = push_meter_frame(
            &AudioMeterContext::default(),
            MeterFeedFrame {
                at_ms: 16.0,
                peak: 1.0,
                mean_square: 1.0,
                duration_ms: 16.0,
            },
        );
        assert!(peak.clip);
        assert_eq!(peak.peak_hold_until_ms, Some(1516.0));
    }

    #[test]
    fn invalid_public_meter_bounds_do_not_panic() {
        let frame = MeterFeedFrame {
            at_ms: 16.0,
            peak: 1.0,
            mean_square: 1.0,
            duration_ms: 16.0,
        };
        let inverted = AudioMeterContext {
            min_db: 0.0,
            max_db: -60.0,
            ..Default::default()
        };
        assert_eq!(push_meter_frame(&inverted, frame).ballistic_db, 0.0);
        let invalid = AudioMeterContext {
            min_db: f64::NAN,
            ..Default::default()
        };
        assert!(push_meter_frame(&invalid, frame).ballistic_db.is_nan());
        let frame = GainReductionFrame {
            at_ms: 16.0,
            reduction_db: 1.0,
            duration_ms: 16.0,
        };
        let inverted = GainReductionContext {
            max_reduction_db: -1.0,
            ..Default::default()
        };
        assert_eq!(
            push_gain_reduction_frame(&inverted, frame).ballistic_db,
            0.0
        );
        let invalid = GainReductionContext {
            max_reduction_db: f64::NAN,
            ..Default::default()
        };
        assert!(push_gain_reduction_frame(&invalid, frame)
            .ballistic_db
            .is_nan());
        assert!(clamp_value(1.0, 0.0, f64::NAN).is_nan());
    }
    #[test]
    fn envelope_curve_golden_values_match_web() {
        let from = EnvelopePoint {
            id: "a".into(),
            x: 0.0,
            y: 0.0,
            curve: 0.5,
        };
        let to = EnvelopePoint {
            id: "b".into(),
            x: 1.0,
            y: 1.0,
            curve: 0.0,
        };
        close(envelope_segment_value_at(&from, &to, 0.5), 0.125);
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

    #[test]
    fn audio_switch_commits_its_state_on_release() {
        let (pressed, _) =
            audio_switch_transition(AudioSwitchContext::default(), AudioSwitchEvent::Press);
        let (released, effects) = audio_switch_transition(pressed, AudioSwitchEvent::Release);
        assert_eq!(released.state, 1);
        assert_eq!(effects.last(), Some(&AudioSwitchEffect::StateCommit(1)));
    }

    #[test]
    fn disabling_switch_mid_press_allows_terminal_cleanup() {
        for mode in [
            AudioSwitchMode::Momentary,
            AudioSwitchMode::Latch,
            AudioSwitchMode::Multi,
        ] {
            for terminal in [AudioSwitchEvent::Release, AudioSwitchEvent::Cancel] {
                let (mut pressed, _) = audio_switch_transition(
                    AudioSwitchContext {
                        mode,
                        ..Default::default()
                    },
                    AudioSwitchEvent::Press,
                );
                pressed.disabled = true;
                let (released, effects) = audio_switch_transition(pressed, terminal);
                assert!(!released.pressed);
                assert_eq!(released.state, 0);
                if mode == AudioSwitchMode::Momentary {
                    assert_eq!(
                        effects,
                        [
                            AudioSwitchEffect::StateChange(0),
                            AudioSwitchEffect::StateCommit(0)
                        ]
                    );
                } else {
                    assert!(effects.is_empty());
                }
                assert!(audio_switch_transition(released, terminal).1.is_empty());
            }
        }
    }

    #[test]
    fn envelope_mutations_normalize_non_finite_values_and_reject_invalid_ids() {
        let points = vec![
            EnvelopePoint {
                id: "b".into(),
                x: 1.2,
                y: 0.5,
                curve: 2.0,
            },
            EnvelopePoint {
                id: "a".into(),
                x: f64::NAN,
                y: f64::INFINITY,
                curve: f64::NEG_INFINITY,
            },
        ];
        let normalized = normalize_envelope_points(&points).unwrap();
        assert_eq!(
            normalized[0],
            EnvelopePoint {
                id: "a".into(),
                x: 0.0,
                y: 0.0,
                curve: 0.0
            }
        );
        assert_eq!(normalized[1].x, 1.0);
        assert_eq!(normalized[1].curve, 1.0);
        assert_eq!(remove_envelope_point(&normalized, "a").unwrap().len(), 1);
        let duplicates = [points[1].clone(), points[1].clone()];
        assert_eq!(
            normalize_envelope_points(&duplicates),
            Err(EnvelopePointError::DuplicateId("a".into()))
        );
        assert_eq!(
            remove_envelope_point(&duplicates, "a"),
            Err(EnvelopePointError::DuplicateId("a".into()))
        );
        let empty_id = EnvelopePoint {
            id: String::new(),
            ..points[0].clone()
        };
        assert_eq!(
            normalize_envelope_points(&[empty_id]),
            Err(EnvelopePointError::EmptyId)
        );
    }
}
