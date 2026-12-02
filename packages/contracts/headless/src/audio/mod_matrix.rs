//! Modulation matrix cells, editing, and visual state.

use std::{collections::HashSet, fmt};

use super::laws::{clamp_value, constrain_value, validate_law, AudioLawError, AudioValueLaw};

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
        self.has_valid_range() && validate_law(self.law, self.min, self.max).is_ok()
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

/// Invalid header IDs or cell parameters supplied when building a modulation matrix.
#[derive(Clone, Debug, PartialEq)]
pub enum ModMatrixError {
    /// A source header ID is empty or duplicated.
    SourceId(String),
    /// A destination header ID is empty or duplicated.
    DestinationId(String),
    /// A cell does not have finite, ascending bounds.
    CellRange { min: f64, max: f64 },
    /// A cell step is negative or non-finite.
    CellStep(f64),
    /// A cell law is incompatible with its bounds.
    CellLaw(AudioLawError),
}

impl fmt::Display for ModMatrixError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SourceId(id) => write!(
                f,
                "mod matrix source ids must be non-empty and unique (got {id:?})"
            ),
            Self::DestinationId(id) => write!(
                f,
                "mod matrix destination ids must be non-empty and unique (got {id:?})"
            ),
            Self::CellRange { min, max } => write!(
                f,
                "mod matrix cell parameters require finite min < max (got {min}..={max})"
            ),
            Self::CellStep(step) => write!(
                f,
                "mod matrix cell step must be finite and non-negative (got {step})"
            ),
            Self::CellLaw(error) => write!(f, "invalid mod matrix cell law: {error}"),
        }
    }
}

impl std::error::Error for ModMatrixError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::CellLaw(error) => Some(error),
            _ => None,
        }
    }
}

fn invalid_header_id(headers: &[ModMatrixHeader]) -> Option<String> {
    let mut seen = HashSet::with_capacity(headers.len());
    headers
        .iter()
        .find(|header| header.id.is_empty() || !seen.insert(header.id.as_str()))
        .map(|header| header.id.clone())
}

impl ModMatrixContext {
    /// Build a row-major modulation matrix from headers and supplied cells.
    ///
    /// # Panics
    ///
    /// Panics for invalid header IDs or cell parameters. Use [`Self::try_new`]
    /// to handle these errors.
    #[track_caller]
    pub fn new(
        sources: Vec<ModMatrixHeader>,
        destinations: Vec<ModMatrixHeader>,
        supplied: Vec<ModMatrixCell>,
    ) -> Self {
        match Self::try_new(sources, destinations, supplied) {
            Ok(context) => context,
            Err(error) => panic!("{error}"),
        }
    }

    /// Build a row-major modulation matrix with validated headers and cells.
    ///
    /// If several supplied cells target the same header pair, the last wins.
    /// Pairs with no supplied cell start disabled at zero.
    ///
    /// # Errors
    ///
    /// Returns [`ModMatrixError`] for empty or duplicate IDs on either axis,
    /// or when a selected cell has invalid bounds, step, or law.
    pub fn try_new(
        sources: Vec<ModMatrixHeader>,
        destinations: Vec<ModMatrixHeader>,
        supplied: Vec<ModMatrixCell>,
    ) -> Result<Self, ModMatrixError> {
        if let Some(id) = invalid_header_id(&sources) {
            return Err(ModMatrixError::SourceId(id));
        }
        if let Some(id) = invalid_header_id(&destinations) {
            return Err(ModMatrixError::DestinationId(id));
        }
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
                let parameters = &cell.parameters;
                if !parameters.has_valid_range() {
                    return Err(ModMatrixError::CellRange {
                        min: parameters.min,
                        max: parameters.max,
                    });
                }
                if !parameters.step.is_finite() || parameters.step < 0.0 {
                    return Err(ModMatrixError::CellStep(parameters.step));
                }
                validate_law(parameters.law, parameters.min, parameters.max)
                    .map_err(ModMatrixError::CellLaw)?;
                let fallback = clamp_value(0.0, parameters.min, parameters.max);
                cell.amount = constrain_value(
                    if cell.amount.is_finite() {
                        cell.amount
                    } else {
                        fallback
                    },
                    parameters.min,
                    parameters.max,
                    parameters.law,
                );
                Ok(cell)
            })
            .collect::<Result<_, _>>()?;
        Ok(Self {
            sources,
            destinations,
            cells,
            focus_row: None,
            focus_column: None,
            step: 0.01,
            disabled: false,
        })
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
    use super::super::assert_close;
    use super::{
        ModMatrixCell, ModMatrixCellParameters, ModMatrixContext, ModMatrixError, ModMatrixHeader,
    };
    use crate::audio::{AudioLawError, AudioValueLaw, ContinuousAudioValueLaw};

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
        assert_eq!(context.cells, std::slice::from_ref(&last));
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
        assert_close(context.cells[0].amount, 0.8);
        assert_close(visual.cells[0].amount_norm, 0.8);
        assert_close(visual.cells[0].zero_norm, 0.0);
        assert_close(visual.cells[0].fill_start_norm, 0.0);
        assert_close(visual.cells[0].fill_span_norm, 0.8);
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

    #[test]
    fn checked_matrix_identifies_the_invalid_header_axis() {
        let header = ModMatrixHeader {
            id: "lfo".into(),
            label: "LFO".into(),
        };
        assert_eq!(
            ModMatrixContext::try_new(vec![header.clone(), header], vec![], vec![]),
            Err(ModMatrixError::SourceId("lfo".into()))
        );
        let empty = ModMatrixHeader {
            id: String::new(),
            label: "Cutoff".into(),
        };
        assert_eq!(
            ModMatrixContext::try_new(vec![], vec![empty], vec![]),
            Err(ModMatrixError::DestinationId(String::new()))
        );
    }

    #[test]
    fn checked_matrix_identifies_invalid_cell_parameters() {
        let source = ModMatrixHeader {
            id: "lfo".into(),
            label: "LFO".into(),
        };
        let destination = ModMatrixHeader {
            id: "cutoff".into(),
            label: "Cutoff".into(),
        };
        let parameters = ModMatrixCellParameters::default();
        for (parameters, expected) in [
            (
                ModMatrixCellParameters {
                    min: 1.0,
                    ..parameters.clone()
                },
                ModMatrixError::CellRange { min: 1.0, max: 1.0 },
            ),
            (
                ModMatrixCellParameters {
                    step: -0.5,
                    ..parameters.clone()
                },
                ModMatrixError::CellStep(-0.5),
            ),
            (
                ModMatrixCellParameters {
                    law: AudioValueLaw::Logarithmic,
                    ..parameters
                },
                ModMatrixError::CellLaw(AudioLawError {
                    law: ContinuousAudioValueLaw::Logarithmic,
                    min: -1.0,
                    max: 1.0,
                }),
            ),
        ] {
            let cell = ModMatrixCell {
                source_id: source.id.clone(),
                destination_id: destination.id.clone(),
                amount: 0.0,
                enabled: true,
                parameters,
            };
            assert_eq!(
                ModMatrixContext::try_new(
                    vec![source.clone()],
                    vec![destination.clone()],
                    vec![cell]
                ),
                Err(expected)
            );
        }
    }
}
