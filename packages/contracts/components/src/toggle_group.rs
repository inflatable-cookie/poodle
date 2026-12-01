use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole};
use poodle_tokens::semantic;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ToggleGroupSelectionMode {
    Single,
    Multiple,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ToggleGroupOption {
    pub value: String,
    pub label: String,
    pub is_disabled: bool,
    pub aria_label: Option<String>,
}

impl ToggleGroupOption {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            is_disabled: false,
            aria_label: None,
        }
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ToggleGroupSpec {
    pub value: Option<Vec<String>>,
    pub default_value: Option<Vec<String>>,
    pub options: Vec<ToggleGroupOption>,
    pub selection_mode: ToggleGroupSelectionMode,
    /// In single mode, selecting the active item clears the value to `None`.
    /// Contract §3/§5; mirrors Svelte `allowDeactivation` (no effect in multiple
    /// mode, where each item already toggles independently).
    pub allow_deactivation: bool,
    pub is_disabled: bool,
    pub aria_label: Option<String>,
    /// `None` inherits from the presentation context; an explicit value wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value wins.
    pub density: Option<ControlDensity>,
}

impl Default for ToggleGroupSpec {
    fn default() -> Self {
        Self {
            value: None,
            default_value: None,
            options: Vec::new(),
            selection_mode: ToggleGroupSelectionMode::Single,
            allow_deactivation: false,
            is_disabled: false,
            aria_label: None,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
        }
    }
}

impl ToggleGroupSpec {
    pub fn new(options: Vec<ToggleGroupOption>) -> Self {
        Self {
            options,
            ..Self::default()
        }
    }

    pub fn with_value(mut self, value: Vec<String>) -> Self {
        self.value = Some(value);
        self
    }
    pub fn with_default_value(mut self, value: Vec<String>) -> Self {
        self.default_value = Some(value);
        self
    }
    pub fn with_selection_mode(mut self, mode: ToggleGroupSelectionMode) -> Self {
        self.selection_mode = mode;
        self
    }
    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
    pub fn with_aria_label(mut self, label: impl Into<String>) -> Self {
        self.aria_label = Some(label.into());
        self
    }

    pub fn selected_values(&self) -> &[String] {
        self.value
            .as_deref()
            .or(self.default_value.as_deref())
            .unwrap_or(&[])
    }

    pub fn disabled_opacity_token(&self) -> &'static str {
        semantic::STATE_OPACITY_DISABLED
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
