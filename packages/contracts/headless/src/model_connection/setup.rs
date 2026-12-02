//! Controlled transitions for choosing and configuring a connection.

use super::picker::{model_connection_option_selectable, ModelConnectionOption};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionSetupStage {
    #[default]
    Choose,
    Configure,
}

/// The controlled inputs a setup transition reads. The host owns every field
/// and replaces them after acting on the emitted effects.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ModelConnectionSetupContext {
    pub stage: ModelConnectionSetupStage,
    pub value: Option<String>,
    pub query: String,
    pub options: Vec<ModelConnectionOption>,
    pub can_submit: bool,
    pub is_pending: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ModelConnectionSetupEvent {
    Select { id: String },
    SetValue { id: Option<String> },
    SetQuery { query: String },
    SetStage { stage: ModelConnectionSetupStage },
    Continue,
    Back,
    Submit,
    Cancel,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ModelConnectionSetupEffect {
    EmitValueChange { id: String },
    EmitQueryChange { query: String },
    EmitStageChange { stage: ModelConnectionSetupStage },
    EmitSubmit { id: String },
    EmitCancel,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ModelConnectionSetupResult {
    pub context: ModelConnectionSetupContext,
    pub effects: Vec<ModelConnectionSetupEffect>,
}

fn find_option<'a>(
    options: &'a [ModelConnectionOption],
    id: Option<&str>,
) -> Option<&'a ModelConnectionOption> {
    let id = id?;
    options.iter().find(|option| option.id == id)
}

/// The option the current selection names, if the host still supplies it.
pub fn model_connection_setup_selected_option(
    context: &ModelConnectionSetupContext,
) -> Option<&ModelConnectionOption> {
    find_option(&context.options, context.value.as_deref())
}

pub fn model_connection_setup_can_continue(context: &ModelConnectionSetupContext) -> bool {
    if context.is_pending || context.value.is_none() {
        return false;
    }
    find_option(&context.options, context.value.as_deref())
        .is_some_and(model_connection_option_selectable)
}

pub fn model_connection_setup_can_submit(context: &ModelConnectionSetupContext) -> bool {
    if context.is_pending || !context.can_submit {
        return false;
    }
    let Some(option) = find_option(&context.options, context.value.as_deref()) else {
        return false;
    };
    if context.stage == ModelConnectionSetupStage::Choose {
        return !option.requires_configuration && model_connection_option_selectable(option);
    }
    true
}

pub fn model_connection_setup_transition(
    context: ModelConnectionSetupContext,
    event: ModelConnectionSetupEvent,
) -> ModelConnectionSetupResult {
    let stay = |context: ModelConnectionSetupContext| ModelConnectionSetupResult {
        context,
        effects: Vec::new(),
    };

    match event {
        // Programmatic replacement is not a workflow event: it stays open
        // while pending, exactly like the web owner.
        ModelConnectionSetupEvent::SetValue { id } => stay(ModelConnectionSetupContext {
            value: id,
            ..context
        }),

        ModelConnectionSetupEvent::SetStage { stage } => {
            stay(ModelConnectionSetupContext { stage, ..context })
        }

        ModelConnectionSetupEvent::SetQuery { query } => {
            if context.is_pending {
                return stay(context);
            }
            ModelConnectionSetupResult {
                effects: vec![ModelConnectionSetupEffect::EmitQueryChange {
                    query: query.clone(),
                }],
                context: ModelConnectionSetupContext { query, ..context },
            }
        }

        ModelConnectionSetupEvent::Select { id } => {
            if context.is_pending {
                return stay(context);
            }
            match find_option(&context.options, Some(id.as_str())) {
                Some(option) if model_connection_option_selectable(option) => {}
                _ => return stay(context),
            }
            if context.value.as_deref() == Some(id.as_str()) {
                return stay(context);
            }
            ModelConnectionSetupResult {
                effects: vec![ModelConnectionSetupEffect::EmitValueChange { id: id.clone() }],
                context: ModelConnectionSetupContext {
                    value: Some(id),
                    ..context
                },
            }
        }

        ModelConnectionSetupEvent::Continue => {
            if !model_connection_setup_can_continue(&context) {
                return stay(context);
            }
            ModelConnectionSetupResult {
                context: ModelConnectionSetupContext {
                    stage: ModelConnectionSetupStage::Configure,
                    ..context
                },
                effects: vec![ModelConnectionSetupEffect::EmitStageChange {
                    stage: ModelConnectionSetupStage::Configure,
                }],
            }
        }

        ModelConnectionSetupEvent::Back => {
            if context.is_pending || context.stage != ModelConnectionSetupStage::Configure {
                return stay(context);
            }
            ModelConnectionSetupResult {
                context: ModelConnectionSetupContext {
                    stage: ModelConnectionSetupStage::Choose,
                    ..context
                },
                effects: vec![ModelConnectionSetupEffect::EmitStageChange {
                    stage: ModelConnectionSetupStage::Choose,
                }],
            }
        }

        ModelConnectionSetupEvent::Submit => {
            if !model_connection_setup_can_submit(&context) {
                return stay(context);
            }
            let Some(id) = context.value.clone() else {
                return stay(context);
            };
            ModelConnectionSetupResult {
                context,
                effects: vec![ModelConnectionSetupEffect::EmitSubmit { id }],
            }
        }

        ModelConnectionSetupEvent::Cancel => {
            if context.is_pending {
                return stay(context);
            }
            ModelConnectionSetupResult {
                context,
                effects: vec![ModelConnectionSetupEffect::EmitCancel],
            }
        }
    }
}

/// The safe summary the configure stage shows for the selected route. It
/// repeats supplied labels; it resolves nothing.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ModelConnectionSelectedSummary {
    pub id: String,
    pub title: String,
    pub provider_label: String,
    pub route_label: Option<String>,
}

pub fn model_connection_selected_summary(
    option: Option<&ModelConnectionOption>,
) -> Option<ModelConnectionSelectedSummary> {
    option.map(|option| ModelConnectionSelectedSummary {
        id: option.id.clone(),
        title: option.provider_label.clone(),
        provider_label: option.provider_label.clone(),
        route_label: option.route_label.clone(),
    })
}
