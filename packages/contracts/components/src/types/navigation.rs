//! Menu, accordion, and tab declarations.

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TabVariant {
    /// Flat tabs with a bottom border on the list and a pill-shaped
    /// accent-tinted selection on the tab itself. The default. Renamed from
    /// the former `Underline`/`text` member; the former `Card` member is
    /// deleted — its decorations moved to `activeEdge` / `activeFill`.
    /// Matches Svelte `data-variant="card"`.
    Card,
    Pill,
    /// Full-width tabs with vertical separators, no radius, no outer chrome.
    /// Selected item receives an accent-tinted surface fill; the former
    /// `strip` variant's look is `Block` + `activeEdge::Underline`.
    /// Matches Svelte `data-variant="block"`.
    Block,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TabActivationMode {
    Automatic,
    Manual,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MenuItemKind {
    Action,
    Checkbox,
    Radio,
    Separator,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MenuEntry {
    pub value: String,
    pub label: String,
    pub is_disabled: bool,
    pub is_checked: bool,
    pub shortcut_label: Option<String>,
    pub kind: MenuItemKind,
    /// When true the entry renders in a destructive tone
    /// (status.danger foreground). Used for items like Delete, Remove.
    pub is_destructive: bool,
}

impl MenuEntry {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            is_disabled: false,
            is_checked: false,
            shortcut_label: None,
            kind: MenuItemKind::Action,
            is_destructive: false,
        }
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn with_checked(mut self, is_checked: bool) -> Self {
        self.is_checked = is_checked;
        self
    }

    pub fn with_shortcut_label(mut self, shortcut_label: impl Into<String>) -> Self {
        self.shortcut_label = Some(shortcut_label.into());
        self
    }

    pub fn with_kind(mut self, kind: MenuItemKind) -> Self {
        self.kind = kind;
        self
    }

    pub fn with_destructive(mut self, is_destructive: bool) -> Self {
        self.is_destructive = is_destructive;
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AccordionItemSpec {
    pub value: String,
    pub label: String,
    pub description: Option<String>,
    pub is_disabled: bool,
}

impl AccordionItemSpec {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            description: None,
            is_disabled: false,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AccordionSelectionValue {
    /// Single-mode open value. The inner `None` is an explicit collapsed result.
    Single(Option<String>),
    /// Multiple-mode ordered open set, including empty.
    Multiple(Vec<String>),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavigationMenuEntry {
    pub value: String,
    pub label: String,
    pub is_disabled: bool,
    /// Optional leading icon name (contract §3 `icon`). When set, the trigger
    /// renders the icon ahead of the label, separated by the trigger gap token.
    pub icon: Option<String>,
    pub description: Option<String>,
}

impl NavigationMenuEntry {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            is_disabled: false,
            icon: None,
            description: None,
        }
    }

    /// Set the optional leading icon (contract §3 `icon`).
    pub fn with_icon(mut self, icon: impl Into<String>) -> Self {
        self.icon = Some(icon.into());
        self
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MenubarEntry {
    pub value: String,
    pub label: String,
    pub is_disabled: bool,
    pub items: Vec<MenuEntry>,
}

impl MenubarEntry {
    pub fn new(value: impl Into<String>, label: impl Into<String>, items: Vec<MenuEntry>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            is_disabled: false,
            items,
        }
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TabPin {
    Start,
    End,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TabDefinition {
    pub value: String,
    pub label: String,
    pub is_disabled: bool,
    pub is_closable: bool,
    /// Optional leading icon name (Lucide icon identifier). When set,
    /// the tab renders the icon before the label.
    pub icon: Option<String>,
    /// Optional count shown as a badge next to the label, e.g. "12".
    pub count: Option<u32>,
    /// Fixes the item in the leading (`Start`) or trailing (`End`) partition.
    /// Pinned items are not reorder sources or targets and unpinned items
    /// cannot cross them. Matches web `TabItem.pinned`.
    pub pinned: Option<TabPin>,
}

impl TabDefinition {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            is_disabled: false,
            is_closable: false,
            icon: None,
            count: None,
            pinned: None,
        }
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn with_closable(mut self, is_closable: bool) -> Self {
        self.is_closable = is_closable;
        self
    }

    pub fn with_icon(mut self, icon: impl Into<String>) -> Self {
        self.icon = Some(icon.into());
        self
    }

    pub fn with_count(mut self, count: u32) -> Self {
        self.count = Some(count);
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TabStripItem {
    pub value: String,
    pub label: String,
    pub is_disabled: bool,
    pub is_closable: bool,
}

impl TabStripItem {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            is_disabled: false,
            is_closable: false,
        }
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn with_closable(mut self, is_closable: bool) -> Self {
        self.is_closable = is_closable;
        self
    }
}
