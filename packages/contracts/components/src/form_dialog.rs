use crate::{ControlDensity, ControlSize, DialogWidth, SemanticControlSizeRole};

/// FormDialog — dialog wrapping a form with submit/cancel actions.
///
/// Composes Dialog + FormLayout. Matches
/// docs/contracts/components/form-dialog.md.

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FormDialogSpec {
    pub open: Option<bool>,
    pub title: String,
    pub subtitle: Option<String>,
    pub description: Option<String>,
    pub submit_label: String,
    pub cancel_label: String,
    pub is_submitting: bool,
    pub is_disabled: bool,
    pub error: Option<String>,
    pub success: Option<String>,
    pub aria_label: Option<String>,
    /// Custom dialog surface width. Forwarded to the composed Dialog as a
    /// `DialogWidth` preset (contract §3/§8 custom width). `None` uses the
    /// Dialog default (Md = 34rem).
    pub width: Option<DialogWidth>,
    /// Number of FormLayout columns (ignored when bare is true).
    pub columns: u32,
    /// When true, skip the FormLayout wrapper and suppress default
    /// action buttons. For custom body layouts.
    pub is_bare: bool,
    /// When true (default), render built-in Submit/Cancel row.
    pub show_default_actions: bool,
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
}

impl Default for FormDialogSpec {
    fn default() -> Self {
        Self {
            open: None,
            title: String::new(),
            subtitle: None,
            description: None,
            submit_label: String::from("Submit"),
            cancel_label: String::from("Cancel"),
            is_submitting: false,
            is_disabled: false,
            error: None,
            success: None,
            aria_label: None,
            width: None,
            columns: 6,
            is_bare: false,
            show_default_actions: true,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
        }
    }
}

impl FormDialogSpec {
    pub fn new(title: impl Into<String>) -> Self {
        Self {
            title: title.into(),
            ..Self::default()
        }
    }

    pub fn with_description(mut self, v: impl Into<String>) -> Self {
        self.description = Some(v.into());
        self
    }
    pub fn with_submit_label(mut self, v: impl Into<String>) -> Self {
        self.submit_label = v.into();
        self
    }
    pub fn with_cancel_label(mut self, v: impl Into<String>) -> Self {
        self.cancel_label = v.into();
        self
    }
    pub fn with_size(mut self, size: ControlSize) -> Self {
        self.size = Some(size);
        self
    }
    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }
}
