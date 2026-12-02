//! Validation and form action types.

use poodle_tokens::semantic;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ValidationState {
    None,
    Invalid,
    Valid,
    Pending,
}

impl ValidationState {
    pub fn border_token(self) -> &'static str {
        match self {
            Self::None => semantic::COLOR_BORDER_DEFAULT,
            Self::Invalid => semantic::COLOR_STATUS_DANGER,
            Self::Valid => semantic::COLOR_STATUS_SUCCESS,
            Self::Pending => semantic::COLOR_ACCENT_LINE,
        }
    }

    pub fn aria_invalid(self) -> Option<&'static str> {
        match self {
            Self::Invalid => Some("true"),
            _ => None,
        }
    }

    pub fn aria_busy(self) -> Option<&'static str> {
        match self {
            Self::Pending => Some("true"),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum FormActionAlign {
    Start,
    End,
    Between,
}

/// Descriptor for a collapsed danger action shown in the FormActions overflow
/// menu on narrow containers (contract `FormActionDangerItem`, §3). Mirrors the
/// Svelte `{ label, onSelect, value?, disabled? }` shape — `onSelect` is a host
/// callback that lives in the preview/event loop, so the spec carries only the
/// descriptor data needed to render the menu item.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FormActionDangerItem {
    /// Visible menu-item label.
    pub label: String,
    /// Stable value/key for the item. `None` falls back to `index:label`,
    /// matching the Svelte default.
    pub value: Option<String>,
    /// When true the item renders disabled and is not selectable.
    pub disabled: bool,
}

impl FormActionDangerItem {
    pub fn new(label: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            value: None,
            disabled: false,
        }
    }
}
