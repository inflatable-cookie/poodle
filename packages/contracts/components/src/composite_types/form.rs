//! Fields, sections, status, and validation for composite forms.

use crate::{ButtonVariant, FormActionAlign, StatusTone, ValidationState};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FormFieldState {
    pub id: String,
    pub label: String,
    pub validation_state: ValidationState,
    pub message: Option<String>,
    pub is_required: bool,
    pub is_disabled: bool,
}

impl FormFieldState {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            validation_state: ValidationState::None,
            message: None,
            is_required: false,
            is_disabled: false,
        }
    }

    pub fn with_validation_state(mut self, validation_state: ValidationState) -> Self {
        self.validation_state = validation_state;
        self
    }

    pub fn with_message(mut self, message: impl Into<String>) -> Self {
        self.message = Some(message.into());
        self
    }

    pub fn with_required(mut self, is_required: bool) -> Self {
        self.is_required = is_required;
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn is_blocking(&self) -> bool {
        self.validation_state == ValidationState::Invalid
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FormSectionSpec {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub field_ids: Vec<String>,
}

impl FormSectionSpec {
    pub fn new(id: impl Into<String>, title: impl Into<String>, field_ids: Vec<String>) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            description: None,
            field_ids,
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ValidationSummaryEntry {
    pub field_id: String,
    pub label: String,
    pub message: String,
    pub validation_state: ValidationState,
}

impl ValidationSummaryEntry {
    pub fn new(
        field_id: impl Into<String>,
        label: impl Into<String>,
        message: impl Into<String>,
        validation_state: ValidationState,
    ) -> Self {
        Self {
            field_id: field_id.into(),
            label: label.into(),
            message: message.into(),
            validation_state,
        }
    }

    pub fn is_blocking(&self) -> bool {
        self.validation_state == ValidationState::Invalid
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RemediationAction {
    pub id: String,
    pub label: String,
    pub variant: ButtonVariant,
    pub is_disabled: bool,
}

impl RemediationAction {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            variant: ButtonVariant::Secondary,
            is_disabled: false,
        }
    }

    pub fn with_variant(mut self, variant: ButtonVariant) -> Self {
        self.variant = variant;
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FormStatusSummary {
    pub tone: StatusTone,
    pub message: String,
}

impl FormStatusSummary {
    pub fn new(tone: StatusTone, message: impl Into<String>) -> Self {
        Self {
            tone,
            message: message.into(),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FormActionLayout {
    pub align: FormActionAlign,
    pub action_count: usize,
}

impl FormActionLayout {
    pub fn new(align: FormActionAlign, action_count: usize) -> Self {
        Self {
            align,
            action_count,
        }
    }
}
