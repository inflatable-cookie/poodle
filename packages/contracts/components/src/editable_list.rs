use crate::{ControlDensity, ControlSize, SemanticControlSizeRole};
use poodle_tokens::semantic;

/// One editable row. `label` is optional so a host can key rows it renders
/// entirely through its own item slot.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct EditableListItem {
    pub id: String,
    pub label: Option<String>,
}

impl EditableListItem {
    pub fn new(id: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: None,
        }
    }

    pub fn with_label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }
}

/// EditableList -- an add/remove/reorder list with inline text entry.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EditableListSpec {
    pub add_label: String,
    pub placeholder: String,
    pub max_items: Option<usize>,
    /// When true, show add-item input and remove buttons.
    pub is_editable: bool,
    /// Show remove buttons without enabling add input. Finer-grained
    /// than `is_editable` — allows deletion without insertion.
    pub is_removable: bool,
    pub is_disabled: bool,
    pub aria_label: String,
    pub is_reorderable: bool,
    /// When true, the list advertises unsaved changes via a visible
    /// dirty indicator (typically a dot beside the add row). The
    /// caller owns the dirty flag; this only drives the rendering.
    pub is_dirty: bool,
    /// Submitting / in-flight flag. When true, the add row is
    /// disabled and a "Saving…" status may surface next to the
    /// counter. Matches Svelte `submitting` prop.
    pub is_submitting: bool,
    /// Error banner rendered below the list. Typically the server
    /// error returned when the last commit failed.
    pub error_message: Option<String>,
    /// Informational banner rendered below the list (success /
    /// guidance copy).
    pub info_message: Option<String>,
    /// Show large-list guidance when item count exceeds threshold.
    pub long_list_threshold: Option<usize>,
    /// Custom large-list guidance copy; defaults to generated text
    /// when None.
    pub long_list_warning_text: Option<String>,
    /// Page size for host-managed windowing. The native renderer paints the rows it receives.
    pub window_size: Option<usize>,
    /// Submit button label when workflow chrome is shown.
    pub submit_label: String,
    /// Cancel button label when workflow chrome is shown.
    pub cancel_label: String,
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
    /// Ordered rows rendered by the component.
    pub items: Vec<EditableListItem>,
    /// The host renders the grip inside its own item slot, so the component
    /// drops its padding and omits the standalone handle.
    pub has_embedded_handle: bool,
    /// Gate for the workflow header; chrome shows only when this is true and a
    /// submit or cancel handler exists.
    pub shows_workflow_chrome: bool,
}

impl Default for EditableListSpec {
    fn default() -> Self {
        Self::new()
    }
}

impl EditableListSpec {
    pub fn with_items(mut self, items: Vec<EditableListItem>) -> Self {
        self.items = items;
        self
    }

    pub fn new() -> Self {
        Self {
            add_label: String::from("Add item"),
            placeholder: String::from("New item"),
            max_items: None,
            is_editable: false,
            is_removable: false,
            is_disabled: false,
            aria_label: String::from("List"),
            is_reorderable: true,
            is_dirty: false,
            is_submitting: false,
            error_message: None,
            info_message: None,
            long_list_threshold: Some(50),
            long_list_warning_text: None,
            window_size: None,
            submit_label: String::from("Save Order"),
            cancel_label: String::from("Cancel"),
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            items: Vec::new(),
            has_embedded_handle: false,
            shows_workflow_chrome: true,
        }
    }

    pub fn error_color_token(&self) -> &'static str {
        semantic::COLOR_STATUS_DANGER
    }

    /// Info banner text color. Contract §8 Info table: `text-primary`.
    pub fn info_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    /// The add action requires an editable, available list below its item cap.
    pub fn can_add(&self) -> bool {
        self.is_editable
            && !self.is_disabled
            && !self.is_submitting
            && self.max_items.is_none_or(|max| self.items.len() < max)
    }

    pub fn remove_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    pub fn counter_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }
}

#[cfg(test)]
mod item_tests {
    use super::*;

    #[test]
    fn add_availability_follows_the_actual_rows_and_workflow_state() {
        let spec = EditableListSpec {
            is_editable: true,
            max_items: Some(1),
            ..EditableListSpec::new()
        };
        assert!(spec.can_add());
        let submitting = EditableListSpec {
            is_submitting: true,
            ..spec.clone()
        };
        assert!(!submitting.can_add());
        assert!(!spec
            .clone()
            .with_items(vec![EditableListItem::new("a")])
            .can_add());
    }
}
