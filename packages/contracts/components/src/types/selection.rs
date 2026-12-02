//! Choices, selection states, and sort direction.

/// Direction of a sort clause.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum SortDirection {
    #[default]
    Asc,
    Desc,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CheckState {
    Unchecked,
    Checked,
    Mixed,
}

/// The ternary value of a `TriStateSwitch`, in fixed display order.
///
/// The contract (`tri-state-switch.md`) names the three positions
/// `excluded | default | included`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TriStateValue {
    Excluded,
    Default,
    Included,
}

impl TriStateValue {
    /// Fixed segment index (excluded 0, default 1, included 2).
    pub fn index(self) -> usize {
        match self {
            Self::Excluded => 0,
            Self::Default => 1,
            Self::Included => 2,
        }
    }

    /// Contract string form for runtime identity and callbacks.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Excluded => "excluded",
            Self::Default => "default",
            Self::Included => "included",
        }
    }

    /// Fixed option order for native roving focus.
    pub const ALL: [Self; 3] = [Self::Excluded, Self::Default, Self::Included];
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChoiceOption {
    pub value: String,
    pub label: String,
    pub description: Option<String>,
    pub aria_label: Option<String>,
    pub is_disabled: bool,
    /// Optional group/section key. Options sharing the same `group` string are
    /// rendered under a shared section header in the dropdown. `None` means the
    /// option belongs to no explicit group (rendered at the top level).
    /// Group headers appear in the order the first option of each group is
    /// encountered in the `options` slice.
    pub group: Option<String>,
}

impl ChoiceOption {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            description: None,
            aria_label: None,
            is_disabled: false,
            group: None,
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    /// Assign this option to a named group/section.
    pub fn with_group(mut self, group: impl Into<String>) -> Self {
        self.group = Some(group.into());
        self
    }
}
