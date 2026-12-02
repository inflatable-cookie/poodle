//! Gain-reduction meter ballistics and visual state.

use super::laws::clamp_value;
use super::meter::AudioMeterVisualState;
use super::types::{AudioControlVisualState, AutomationState, DragState};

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

#[cfg(test)]
mod tests {
    use super::{push_gain_reduction_frame, GainReductionContext, GainReductionFrame};

    #[test]
    fn invalid_gain_reduction_bounds_do_not_panic() {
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
    }
}
