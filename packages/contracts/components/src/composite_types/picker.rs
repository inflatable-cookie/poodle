//! Picker options, modes, and selection summaries.

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BrowseState {
    Ready,
    Empty,
    Loading,
    Error,
    NoResults,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PickerVariant {
    Inline,
    Popover,
    Modal,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SelectionMode {
    Single,
    Multiple,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PickerItemSpec {
    pub id: String,
    pub label: String,
    pub description: Option<String>,
    pub meta: Option<String>,
}

impl PickerItemSpec {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            description: None,
            meta: None,
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_meta(mut self, meta: impl Into<String>) -> Self {
        self.meta = Some(meta.into());
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SelectionSummaryItem {
    pub id: String,
    pub label: String,
    pub meta: Option<String>,
}

impl SelectionSummaryItem {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            meta: None,
        }
    }

    pub fn with_meta(mut self, meta: impl Into<String>) -> Self {
        self.meta = Some(meta.into());
        self
    }
}
