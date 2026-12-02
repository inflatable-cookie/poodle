//! Waveform peak validation, column reduction, and selection.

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

#[cfg(test)]
mod tests {
    use super::{
        waveform_columns, WaveformContext, WaveformPeakLevel, WaveformPeakPair,
        WaveformPeakPyramid, WaveformSelection, WAVEFORM_MAX_COLUMNS,
    };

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
}
