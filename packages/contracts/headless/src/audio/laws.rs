//! Scalar value laws, snapping, and normalization.

use std::fmt;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum ContinuousAudioValueLaw {
    #[default]
    Linear,
    Logarithmic,
    Exponential {
        exponent: f64,
    },
    BipolarCenter {
        center: f64,
    },
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum AudioValueLaw {
    #[default]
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

/// A continuous law that cannot map values over the supplied range.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AudioLawError {
    pub law: ContinuousAudioValueLaw,
    pub min: f64,
    pub max: f64,
}

impl fmt::Display for AudioLawError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "{:?} cannot map the audio range {}..={}",
            self.law, self.min, self.max
        )
    }
}

impl std::error::Error for AudioLawError {}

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

pub(super) fn round_ties_up(value: f64) -> f64 {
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

pub(super) fn continuous_law(law: AudioValueLaw) -> ContinuousAudioValueLaw {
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

pub(super) fn validate_law(
    law: AudioValueLaw,
    min: f64,
    max: f64,
) -> Result<ContinuousAudioValueLaw, AudioLawError> {
    let law = continuous_law(law);
    let valid = match law {
        ContinuousAudioValueLaw::Logarithmic => min > 0.0 && max > min,
        ContinuousAudioValueLaw::Exponential { exponent } => exponent.is_finite() && exponent > 0.0,
        ContinuousAudioValueLaw::BipolarCenter { center } => center > min && center < max,
        _ => true,
    };
    if valid {
        Ok(law)
    } else {
        Err(AudioLawError { law, min, max })
    }
}

/// Map a plain value into the normalized range.
///
/// # Panics
///
/// Panics if the law is incompatible with an ascending range. Use
/// [`try_normalize_value`] to handle this error.
#[track_caller]
pub fn normalize_value(value: f64, min: f64, max: f64, law: AudioValueLaw) -> f64 {
    try_normalize_value(value, min, max, law).expect("invalid audio value law")
}

/// Map a plain value into the normalized range, checking the law.
///
/// NaN bounds return NaN. Equal or reversed bounds return zero.
///
/// # Errors
///
/// Returns [`AudioLawError`] for an ascending range with a non-positive
/// logarithmic minimum, an exponential exponent that is non-positive or
/// non-finite, or a bipolar center outside the open interval.
pub fn try_normalize_value(
    value: f64,
    min: f64,
    max: f64,
    law: AudioValueLaw,
) -> Result<f64, AudioLawError> {
    if min.is_nan() || max.is_nan() {
        return Ok(f64::NAN);
    }
    if max <= min {
        return Ok(0.0);
    }
    let base = validate_law(law, min, max)?;
    let plain = constrain_value(value, min, max, law);
    let normalized = match base {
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
    };
    Ok(normalized)
}

/// Map a normalized position into the plain value range.
///
/// # Panics
///
/// Panics if the law is incompatible with an ascending range. Use
/// [`try_denormalize_value`] to handle this error.
#[track_caller]
pub fn denormalize_value(norm: f64, min: f64, max: f64, law: AudioValueLaw) -> f64 {
    try_denormalize_value(norm, min, max, law).expect("invalid audio value law")
}

/// Map a normalized position into the plain value range, checking the law.
///
/// NaN bounds return NaN. Equal or reversed bounds return the minimum.
///
/// # Errors
///
/// Returns [`AudioLawError`] under the same conditions as [`try_normalize_value`].
pub fn try_denormalize_value(
    norm: f64,
    min: f64,
    max: f64,
    law: AudioValueLaw,
) -> Result<f64, AudioLawError> {
    if min.is_nan() || max.is_nan() {
        return Ok(f64::NAN);
    }
    if max <= min {
        return Ok(min);
    }
    let base = validate_law(law, min, max)?;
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
    Ok(constrain_value(value, min, max, law))
}

#[cfg(test)]
mod tests {
    use super::super::assert_close;
    use super::{
        clamp_value, denormalize_value, normalize_value, snap_value, try_denormalize_value,
        try_normalize_value, AudioLawError, AudioValueLaw, ContinuousAudioValueLaw,
    };

    #[test]
    fn law_golden_values_match_web() {
        assert_close(
            normalize_value(1000.0, 20.0, 20_000.0, AudioValueLaw::Logarithmic),
            0.5663233347786729,
        );
        assert_close(
            denormalize_value(0.5, 20.0, 20_000.0, AudioValueLaw::Logarithmic),
            632.4555320336758,
        );
        assert_close(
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
    fn checked_mapping_reports_invalid_laws_in_both_directions() {
        for (law, base) in [
            (
                AudioValueLaw::Logarithmic,
                ContinuousAudioValueLaw::Logarithmic,
            ),
            (
                AudioValueLaw::Stepped {
                    step: 0.25,
                    law: ContinuousAudioValueLaw::Exponential { exponent: 0.0 },
                },
                ContinuousAudioValueLaw::Exponential { exponent: 0.0 },
            ),
            (
                AudioValueLaw::BipolarCenter { center: 1.0 },
                ContinuousAudioValueLaw::BipolarCenter { center: 1.0 },
            ),
        ] {
            let error = AudioLawError {
                law: base,
                min: 0.0,
                max: 1.0,
            };
            assert_eq!(try_normalize_value(0.5, 0.0, 1.0, law), Err(error));
            assert_eq!(try_denormalize_value(0.5, 0.0, 1.0, law), Err(error));
        }
    }

    #[test]
    fn checked_mapping_preserves_degenerate_range_behavior() {
        let law = AudioValueLaw::Logarithmic;
        assert!(clamp_value(1.0, 0.0, f64::NAN).is_nan());
        assert_eq!(try_normalize_value(0.5, 0.0, 0.0, law), Ok(0.0));
        assert_eq!(try_denormalize_value(0.5, 0.0, -1.0, law), Ok(0.0));
        assert!(try_normalize_value(0.5, f64::NAN, 1.0, law)
            .unwrap()
            .is_nan());
    }
}
