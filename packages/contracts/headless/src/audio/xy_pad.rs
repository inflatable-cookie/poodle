//! Two-axis audio pad interaction and visual state.

use super::laws::{constrain_value, denormalize_value, normalize_value, AudioValueLaw};
use super::types::{AutomationState, DragState};
use super::value_controls::ValueBound;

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
    /// Derive visual state from the current values and interaction state.
    ///
    /// # Panics
    ///
    /// Panics if an axis law is incompatible with its ascending range.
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

/// Apply a paired-value or pointer event to the pad.
///
/// # Panics
///
/// Pointer events that map a value panic if an axis law is incompatible with
/// its ascending range.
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
