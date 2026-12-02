//! Renderer-neutral native specs for the audio component family.

pub use poodle_headless::audio::KeyboardKeyLayout;
use poodle_headless::audio::{
    AudioControlVisualState, AudioLawError, AudioMeterVisualState, AudioSwitchMode,
    AudioSwitchVisualState, AudioValueFormat, AudioValueLaw, EnvelopeVisualState,
    GainReductionVisualState, KeyboardVisualState, KnobDragMode, ModMatrixVisualState,
    WaveformVisualState, XYPadVisualState,
};

use crate::types::{ControlDensity, ControlSize, Orientation, SemanticControlSizeRole};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AudioMeterStyle {
    Bar,
    #[default]
    Segments,
}

#[derive(Clone, Debug, PartialEq)]
pub struct KnobSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: AudioControlVisualState,
    pub min: f64,
    pub max: f64,
    pub law: AudioValueLaw,
    pub default_value: f64,
    pub keyboard_step: f64,
    pub format: AudioValueFormat,
    pub drag_mode: KnobDragMode,
    pub drag_sensitivity: f64,
    pub entry_open: bool,
    pub entry_draft: String,
    pub drag_start_value: f64,
    pub drag_start_position: f64,
    pub pointer_position: f64,
    pub value_text: String,
    pub aria_label: String,
}
impl KnobSpec {
    /// Build a knob spec from a value, bounds, and value law.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with an ascending range. Use
    /// [`Self::try_new`] to handle this error.
    #[track_caller]
    pub fn new(value: f64, min: f64, max: f64, law: AudioValueLaw) -> Self {
        Self::try_new(value, min, max, law).expect("invalid audio value law")
    }

    /// Build a knob spec and check that its value law fits the range.
    ///
    /// # Errors
    ///
    /// Returns [`AudioLawError`] if the law is incompatible with an ascending range.
    pub fn try_new(
        value: f64,
        min: f64,
        max: f64,
        law: AudioValueLaw,
    ) -> Result<Self, AudioLawError> {
        Ok(Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state: AudioControlVisualState::try_from_value(value, min, max, law, true)?,
            min,
            max,
            law,
            default_value: 0.0,
            keyboard_step: 0.01,
            format: AudioValueFormat::Number { decimals: 2 },
            drag_mode: KnobDragMode::Vertical,
            drag_sensitivity: 160.0,
            entry_open: false,
            entry_draft: String::new(),
            drag_start_value: value,
            drag_start_position: 0.0,
            pointer_position: 0.0,
            value_text: value.to_string(),
            aria_label: "Knob value".into(),
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct FaderSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: AudioControlVisualState,
    pub min: f64,
    pub max: f64,
    pub law: AudioValueLaw,
    pub orientation: Orientation,
    /// Plain detent values. The renderer normalizes them for drawing.
    pub detents: Vec<f64>,
    pub detent_snap: f64,
    pub default_value: f64,
    pub keyboard_step: f64,
    pub format: AudioValueFormat,
    pub entry_open: bool,
    pub entry_draft: String,
    pub drag_start_value: f64,
    pub drag_start_position: f64,
    pub value_text: String,
    pub aria_label: String,
}
impl FaderSpec {
    /// Build a fader spec from a value, bounds, and value law.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with an ascending range. Use
    /// [`Self::try_new`] to handle this error.
    #[track_caller]
    pub fn new(value: f64, min: f64, max: f64, law: AudioValueLaw) -> Self {
        Self::try_new(value, min, max, law).expect("invalid audio value law")
    }

    /// Build a fader spec and check that its value law fits the range.
    ///
    /// # Errors
    ///
    /// Returns [`AudioLawError`] if the law is incompatible with an ascending range.
    pub fn try_new(
        value: f64,
        min: f64,
        max: f64,
        law: AudioValueLaw,
    ) -> Result<Self, AudioLawError> {
        Ok(Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state: AudioControlVisualState::try_from_value(value, min, max, law, true)?,
            min,
            max,
            law,
            orientation: Orientation::Vertical,
            detents: vec![],
            detent_snap: 0.015,
            default_value: 0.0,
            keyboard_step: 0.01,
            format: AudioValueFormat::Number { decimals: 2 },
            entry_open: false,
            entry_draft: String::new(),
            drag_start_value: value,
            drag_start_position: 0.0,
            value_text: value.to_string(),
            aria_label: "Fader value".into(),
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioMeterSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub channels: Vec<AudioMeterVisualState>,
    pub style: AudioMeterStyle,
    pub orientation: Orientation,
    pub segments: usize,
    pub min_db: f64,
    pub max_db: f64,
    pub value_text: String,
    pub aria_label: String,
}
impl AudioMeterSpec {
    pub fn new(channel: AudioMeterVisualState) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            channels: vec![channel],
            style: AudioMeterStyle::Segments,
            orientation: Orientation::Vertical,
            segments: 20,
            min_db: -60.0,
            max_db: 0.0,
            value_text: "-60 dB".into(),
            aria_label: "Audio level".into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ValueReadoutSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: AudioControlVisualState,
    pub text: String,
    pub aria_label: Option<String>,
}
impl ValueReadoutSpec {
    pub fn new(visual_state: AudioControlVisualState, text: impl Into<String>) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            text: text.into(),
            aria_label: None,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct DragNumberFieldSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: AudioControlVisualState,
    pub min: f64,
    pub max: f64,
    pub step: f64,
    /// Plain units per pixel for the pointer drag.
    pub drag_sensitivity: f64,
    pub default_value: f64,
    pub format: AudioValueFormat,
    pub entry_open: bool,
    pub entry_draft: String,
    pub drag_start_value: f64,
    pub drag_start_position: f64,
    pub text: String,
    pub aria_label: String,
}
impl DragNumberFieldSpec {
    pub fn new(value: f64, min: f64, max: f64, step: f64, text: impl Into<String>) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state: AudioControlVisualState::from_value(
                value,
                min,
                max,
                AudioValueLaw::Stepped {
                    step,
                    law: poodle_headless::audio::ContinuousAudioValueLaw::Linear,
                },
                true,
            ),
            min,
            max,
            step,
            drag_sensitivity: 0.1,
            default_value: value,
            format: AudioValueFormat::Number { decimals: 2 },
            entry_open: false,
            entry_draft: String::new(),
            drag_start_value: value,
            drag_start_position: 0.0,
            text: text.into(),
            aria_label: "Value".into(),
        }
    }

    /// The value law the machine runs: the visible `step` snapped linearly.
    pub fn law(&self) -> AudioValueLaw {
        AudioValueLaw::Stepped {
            step: self.step,
            law: poodle_headless::audio::ContinuousAudioValueLaw::Linear,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct EnvelopeEditorSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: EnvelopeVisualState,
    pub aria_label: String,
}
impl EnvelopeEditorSpec {
    pub fn new(visual_state: EnvelopeVisualState) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            aria_label: "Envelope".into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct XYPadSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: XYPadVisualState,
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
    pub format_x: AudioValueFormat,
    pub format_y: AudioValueFormat,
    pub drag_start_x: f64,
    pub drag_start_y: f64,
    pub drag_start_norm_x: f64,
    pub drag_start_norm_y: f64,
    pub aria_label: String,
    pub x_label: String,
    pub y_label: String,
    pub x_value_text: String,
    pub y_value_text: String,
}
impl XYPadSpec {
    pub fn new(visual_state: XYPadVisualState) -> Self {
        let x = visual_state.raw_x.to_string();
        let y = visual_state.raw_y.to_string();
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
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
            format_x: AudioValueFormat::Number { decimals: 2 },
            format_y: AudioValueFormat::Number { decimals: 2 },
            drag_start_x: 0.0,
            drag_start_y: 0.0,
            drag_start_norm_x: 0.0,
            drag_start_norm_y: 0.0,
            aria_label: "XY position".into(),
            x_label: "X".into(),
            y_label: "Y".into(),
            x_value_text: x,
            y_value_text: y,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioSwitchSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: AudioSwitchVisualState,
    pub mode: AudioSwitchMode,
    pub aria_label: String,
}
impl AudioSwitchSpec {
    pub fn new(visual_state: AudioSwitchVisualState, mode: AudioSwitchMode) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            mode,
            aria_label: "Audio switch".into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct GainReductionMeterSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: GainReductionVisualState,
    pub style: AudioMeterStyle,
    pub orientation: Orientation,
    pub segments: usize,
    pub max_reduction_db: f64,
    pub value_text: String,
    pub aria_label: String,
}
impl GainReductionMeterSpec {
    pub fn new(visual_state: GainReductionVisualState, max_reduction_db: f64) -> Self {
        let value_text = format!("{} dB reduction", visual_state.reduction_db);
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            style: AudioMeterStyle::Segments,
            orientation: Orientation::Vertical,
            segments: 20,
            max_reduction_db,
            value_text,
            aria_label: "Gain reduction".into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct KeyboardSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: KeyboardVisualState,
    pub aria_label: String,
}
impl KeyboardSpec {
    pub fn new(visual_state: KeyboardVisualState) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            aria_label: "Keyboard".into(),
        }
    }

    pub fn with_row_height_px(mut self, row_height_px: f64) -> Self {
        self.visual_state.row_height_px =
            poodle_headless::audio::normalize_keyboard_row_height_px(row_height_px);
        let key_layout = self.visual_state.key_layout;
        self.visual_state = poodle_headless::audio::keyboard_visual_state_with_layout(
            self.visual_state,
            key_layout,
        );
        self
    }

    pub fn with_scroll_offset_px(mut self, scroll_offset_px: f64) -> Self {
        self.visual_state.scroll_offset_px =
            poodle_headless::audio::normalize_keyboard_scroll_offset_px(scroll_offset_px);
        let key_layout = self.visual_state.key_layout;
        self.visual_state = poodle_headless::audio::keyboard_visual_state_with_layout(
            self.visual_state,
            key_layout,
        );
        self
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct WaveformDisplaySpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: WaveformVisualState,
    pub aria_label: String,
}
impl WaveformDisplaySpec {
    pub fn new(visual_state: WaveformVisualState) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            aria_label: "Waveform".into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ModMatrixGridSpec {
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub visual_state: ModMatrixVisualState,
    pub aria_label: String,
}
impl ModMatrixGridSpec {
    pub fn new(visual_state: ModMatrixVisualState) -> Self {
        Self {
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            visual_state,
            aria_label: "Modulation matrix".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use poodle_headless::audio::{
        keyboard_visual_state, AudioLawError, AudioValueLaw, ContinuousAudioValueLaw,
        GainReductionContext, KeyboardContext, KeyboardOrientation, XYPadContext,
    };

    use super::{
        DragNumberFieldSpec, FaderSpec, GainReductionMeterSpec, KeyboardKeyLayout, KeyboardSpec,
        KnobSpec, XYPadSpec,
    };

    #[test]
    fn scalar_spec_constructors_propagate_invalid_law_errors() {
        let error = AudioLawError {
            law: ContinuousAudioValueLaw::Logarithmic,
            min: 0.0,
            max: 100.0,
        };
        let law = AudioValueLaw::Logarithmic;
        assert_eq!(KnobSpec::try_new(10.0, 0.0, 100.0, law), Err(error));
        assert_eq!(FaderSpec::try_new(10.0, 0.0, 100.0, law), Err(error));
    }

    #[test]
    fn scalar_specs_seed_visual_state_with_the_supplied_value_law() {
        let law = AudioValueLaw::BipolarCenter { center: 1.0 };
        let knob = KnobSpec::try_new(1.0, -3.0, 9.0, law).unwrap();
        assert_eq!(knob.visual_state.value_norm, 0.5);
        assert_eq!(knob.visual_state.bipolar_center, Some(1.0));
        assert_eq!(knob.drag_start_value, 1.0);

        let fader = FaderSpec::try_new(5.0, -3.0, 9.0, law).unwrap();
        assert_eq!(fader.visual_state.value_norm, 0.75);
        assert_eq!(fader.visual_state.raw_value, 5.0);
        assert_eq!(fader.drag_start_value, 5.0);
    }

    #[test]
    fn drag_number_spec_uses_the_host_step_for_visuals_and_interaction() {
        let mut spec = DragNumberFieldSpec::new(0.36, 0.0, 1.0, 0.25, "36%");
        assert_eq!(spec.visual_state.value_norm, 0.25);
        assert_eq!(spec.visual_state.raw_value, 0.36);
        assert_eq!(spec.text, "36%");
        spec.step = 0.5;
        assert_eq!(
            spec.law(),
            AudioValueLaw::Stepped {
                step: 0.5,
                law: ContinuousAudioValueLaw::Linear
            }
        );
    }

    #[test]
    fn keyboard_builders_reposition_rows_and_preserve_focused_notes() {
        let state = keyboard_visual_state(&KeyboardContext {
            first_note: 60,
            last_note: 61,
            orientation: KeyboardOrientation::Vertical,
            key_layout: KeyboardKeyLayout::EqualRows,
            focused_note: Some(61),
            ..KeyboardContext::default()
        });
        let spec = KeyboardSpec::new(state)
            .with_row_height_px(24.0)
            .with_scroll_offset_px(6.0);
        let [lower, upper] = spec.visual_state.keys.as_slice() else {
            panic!("expected two keyboard rows");
        };
        assert_eq!(lower.start_px, Some(18.0));
        assert_eq!(upper.start_px, Some(-6.0));
        assert_eq!(upper.length_px, Some(24.0));
        assert!(upper.focused);

        let spec = spec.with_row_height_px(0.0).with_scroll_offset_px(f64::NAN);
        assert_eq!(spec.visual_state.keys[0].start_px, Some(1.0));
        assert_eq!(spec.visual_state.keys[1].start_px, Some(0.0));
    }

    #[test]
    fn xy_and_gain_reduction_specs_use_plain_values_for_readouts() {
        let pad = XYPadSpec::new(
            XYPadContext {
                x: -2.0,
                y: 0.5,
                ..XYPadContext::default()
            }
            .visual_state(),
        );
        assert_eq!(pad.x_value_text, "-2");
        assert_eq!(pad.y_value_text, "0.5");

        let meter = GainReductionMeterSpec::new(
            GainReductionContext {
                reduction_db: 3.5,
                ..GainReductionContext::default()
            }
            .visual_state(),
            12.0,
        );
        assert_eq!(meter.value_text, "3.5 dB reduction");
    }
}
