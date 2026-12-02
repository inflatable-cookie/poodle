//! Visual state shared by scalar audio controls.

use super::laws::{
    continuous_law, try_normalize_value, AudioLawError, AudioValueLaw, ContinuousAudioValueLaw,
};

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
    /// Derive the initial visual state from a plain value.
    ///
    /// # Panics
    ///
    /// Panics if the law is incompatible with an ascending range. Use
    /// [`Self::try_from_value`] to handle this error.
    #[track_caller]
    pub fn from_value(value: f64, min: f64, max: f64, law: AudioValueLaw, enabled: bool) -> Self {
        Self::try_from_value(value, min, max, law, enabled).expect("invalid audio value law")
    }

    /// Derive the initial visual state from a plain value, checking the law.
    ///
    /// # Errors
    ///
    /// Returns [`AudioLawError`] if the law is incompatible with an ascending range.
    pub fn try_from_value(
        value: f64,
        min: f64,
        max: f64,
        law: AudioValueLaw,
        enabled: bool,
    ) -> Result<Self, AudioLawError> {
        Ok(Self {
            value_norm: try_normalize_value(value, min, max, law)?,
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
        })
    }
}
