//! Audio-level meter ballistics and visual state.

use super::laws::clamp_value;
use super::types::{AudioControlVisualState, AutomationState, DragState};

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

#[cfg(test)]
mod tests {
    use super::super::assert_close;
    use super::{
        db_to_amplitude, push_meter_frame, AudioMeterContext, AudioMeterMode, MeterFeedFrame,
    };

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
        assert_close(db_to_amplitude(vu.ballistic_db), 1.0 - (-1.0_f64).exp());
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
    }
}
