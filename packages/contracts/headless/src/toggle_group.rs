//! ToggleGroup machine (also Accordion via `allow_deactivation`).
//! Mirror of core `toggle-group.ts`.

use crate::single_select::SelectOption;

/// The selection, whose shape is also the group's selection mode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToggleGroupValue {
    Single(Option<String>),
    Multiple(Vec<String>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SelectionMode {
    Single,
    Multiple,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToggleGroupContext {
    pub value: ToggleGroupValue,
    pub options: Vec<SelectOption>,
    pub allow_deactivation: bool,
    pub disabled: bool,
}

impl ToggleGroupContext {
    pub fn selection_mode(&self) -> SelectionMode {
        match self.value {
            ToggleGroupValue::Single(_) => SelectionMode::Single,
            ToggleGroupValue::Multiple(_) => SelectionMode::Multiple,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToggleGroupEvent {
    Toggle {
        value: String,
    },
    /// Replace the selection. A value of the other mode's shape is ignored.
    SetValue {
        value: ToggleGroupValue,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToggleGroupEffect {
    EmitValueChange { value: ToggleGroupValue },
}

pub fn toggle_group_transition(
    context: ToggleGroupContext,
    event: ToggleGroupEvent,
) -> (ToggleGroupContext, Vec<ToggleGroupEffect>) {
    match event {
        ToggleGroupEvent::Toggle { value } => {
            let option = context
                .options
                .iter()
                .find(|candidate| candidate.value == value);

            let Some(option) = option else {
                return (context, vec![]);
            };

            if context.disabled || option.disabled {
                return (context, vec![]);
            }

            let next_value = match &context.value {
                ToggleGroupValue::Multiple(current) => {
                    let mut next = current.clone();

                    if let Some(position) = next.iter().position(|item| *item == value) {
                        next.remove(position);
                    } else {
                        next.push(value);
                    }

                    ToggleGroupValue::Multiple(next)
                }
                ToggleGroupValue::Single(current)
                    if context.allow_deactivation && current.as_deref() == Some(value.as_str()) =>
                {
                    ToggleGroupValue::Single(None)
                }
                ToggleGroupValue::Single(_) => ToggleGroupValue::Single(Some(value)),
            };

            let effects = vec![ToggleGroupEffect::EmitValueChange {
                value: next_value.clone(),
            }];

            (
                ToggleGroupContext {
                    value: next_value,
                    ..context
                },
                effects,
            )
        }
        ToggleGroupEvent::SetValue { value } => {
            if std::mem::discriminant(&value) != std::mem::discriminant(&context.value) {
                return (context, vec![]);
            }
            (ToggleGroupContext { value, ..context }, vec![])
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_value_cannot_change_the_selection_mode() {
        let context = ToggleGroupContext {
            value: ToggleGroupValue::Multiple(vec!["a".to_string()]),
            options: Vec::new(),
            allow_deactivation: false,
            disabled: false,
        };

        let (next, effects) = toggle_group_transition(
            context.clone(),
            ToggleGroupEvent::SetValue {
                value: ToggleGroupValue::Single(None),
            },
        );

        assert_eq!(next, context);
        assert_eq!(next.selection_mode(), SelectionMode::Multiple);
        assert!(effects.is_empty());
    }
}
