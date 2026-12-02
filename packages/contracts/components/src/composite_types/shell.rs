//! Shell layout controls, panel tabs, and empty states.

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum EmptyStateVariant {
    #[default]
    Neutral,
    Search,
    FirstRun,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ScrollOwner {
    Shell,
    Content,
}

/// When a `SplitView` shows its collapse-toggle pill.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum SplitToggleVisibility {
    /// The pill is always on screen.
    #[default]
    Always,
    /// The pill is revealed only while the pointer is on the seam. A collapsed
    /// pane's expand toggle stays visible either way — hiding the only way
    /// back would strand the pane.
    Hover,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PanelTabItem {
    pub value: String,
    pub label: String,
    pub icon: Option<String>,
    pub is_closable: bool,
}

impl PanelTabItem {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            icon: None,
            is_closable: false,
        }
    }

    pub fn with_icon(mut self, icon: impl Into<String>) -> Self {
        self.icon = Some(icon.into());
        self
    }

    pub fn with_closable(mut self, is_closable: bool) -> Self {
        self.is_closable = is_closable;
        self
    }
}
