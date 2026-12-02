//! Display and text entry formats for audio values.

use super::laws::round_ties_up;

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

    let decimals = u8::try_from(decimals.min(12)).expect("precision is capped at 12 digits");
    let bits = value.abs().to_bits();
    let significand = (bits & ((1 << 52) - 1)) | (1 << 52);
    // Scale the binary significand exactly so multiplication cannot turn a
    // near tie (such as 2.55 at one decimal place) into a halfway value.
    let scaled = u128::from(significand) * 5_u128.pow(u32::from(decimals));
    let exponent_bits = i32::try_from(bits >> 52).expect("the f64 exponent fits in 11 bits");
    let exponent = exponent_bits - 1075 + i32::from(decimals);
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
    let scale = 10_u128.pow(u32::from(decimals));
    let whole = rounded / scale;
    let fraction = rounded % scale;
    if fraction == 0 {
        format!("{sign}{whole}")
    } else {
        let fraction = format!("{fraction:0width$}", width = usize::from(decimals));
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
            // A finite rounded note has an integer pitch class in 0..12.
            let name = midi
                .is_finite()
                .then(|| midi.rem_euclid(12.0) as usize)
                .and_then(|pitch_class| NAMES.get(pitch_class))
                .copied()
                .unwrap_or("undefined");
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

#[cfg(test)]
mod tests {
    use super::{format_value, parse_value, AudioValueFormat};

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
    fn formatting_bounds_precision_and_wraps_negative_pitch_classes() {
        let precision = AudioValueFormat::Number {
            decimals: usize::MAX,
        };
        assert_eq!(
            format_value(0.123_456_789_012_345, precision),
            "0.123456789012"
        );
        let note = AudioValueFormat::Note;
        assert_eq!(format_value(-1.0, note), "B-2");
        assert_eq!(format_value(-0.5, note), "C-1");
        assert_eq!(format_value(f64::NAN, note), "undefinedNaN");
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
}
