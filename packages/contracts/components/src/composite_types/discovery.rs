//! Discovery and command action declarations.

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DiscoveryState {
    Ready,
    Loading,
    Error,
    Empty,
    NoResults,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CommandActionItem {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub group: Option<String>,
    pub shortcut: Option<String>,
    pub keywords: Vec<String>,
    pub badge: Option<String>,
    pub is_disabled: bool,
}

impl CommandActionItem {
    pub fn new(id: impl Into<String>, title: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            description: None,
            group: None,
            shortcut: None,
            keywords: Vec::new(),
            badge: None,
            is_disabled: false,
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_group(mut self, group: impl Into<String>) -> Self {
        self.group = Some(group.into());
        self
    }

    pub fn with_shortcut(mut self, shortcut: impl Into<String>) -> Self {
        self.shortcut = Some(shortcut.into());
        self
    }

    pub fn with_keywords(mut self, keywords: Vec<String>) -> Self {
        self.keywords = keywords;
        self
    }

    pub fn with_badge(mut self, badge: impl Into<String>) -> Self {
        self.badge = Some(badge.into());
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActionDiscoverySection {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub actions: Vec<CommandActionItem>,
}

impl ActionDiscoverySection {
    pub fn new(
        id: impl Into<String>,
        title: impl Into<String>,
        actions: Vec<CommandActionItem>,
    ) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            description: None,
            actions,
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }
}
