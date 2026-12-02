//! Catalogue items, visibility, and keyboard reordering.

use super::status::{ModelConnectionBadge, ModelConnectionStateCopy};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelCatalogueState {
    #[default]
    Ready,
    Loading,
    Unavailable,
    Empty,
    Error,
    SessionNegotiated,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ModelCatalogueItem {
    pub id: String,
    pub label: String,
    pub provider_label: Option<String>,
    pub description: Option<String>,
    pub badges: Vec<ModelConnectionBadge>,
    pub visible: bool,
    pub is_disabled: bool,
}

impl ModelCatalogueItem {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            provider_label: None,
            description: None,
            badges: Vec::new(),
            visible: true,
            is_disabled: false,
        }
    }

    pub fn with_provider_label(mut self, provider_label: impl Into<String>) -> Self {
        self.provider_label = Some(provider_label.into());
        self
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_badge(mut self, badge: ModelConnectionBadge) -> Self {
        self.badges.push(badge);
        self
    }

    pub fn with_visible(mut self, visible: bool) -> Self {
        self.visible = visible;
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }
}

/// The complete visibility request payload: an exact id and the requested
/// state. Nothing else crosses the boundary, and nothing is applied locally.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ModelCatalogueVisibilityChange {
    pub id: String,
    pub visible: bool,
}

pub fn shown_model_catalogue_items(items: &[ModelCatalogueItem]) -> Vec<ModelCatalogueItem> {
    items.iter().filter(|item| item.visible).cloned().collect()
}

pub fn hidden_model_catalogue_items(items: &[ModelCatalogueItem]) -> Vec<ModelCatalogueItem> {
    items.iter().filter(|item| !item.visible).cloned().collect()
}

/// Complete shown-id order after moving one shown index to another, or `None`
/// when the move is a no-op or out of range. The payload is always the whole
/// order — a delta would make the host reconstruct state Poodle already has.
pub fn request_model_catalogue_order(
    shown_ids: &[String],
    from_index: usize,
    to_index: usize,
) -> Option<Vec<String>> {
    if from_index >= shown_ids.len() || to_index >= shown_ids.len() || from_index == to_index {
        return None;
    }

    let mut next = shown_ids.to_vec();
    let moved = next.remove(from_index);
    next.insert(to_index, moved);
    Some(next)
}

pub fn request_model_catalogue_visibility(
    id: &str,
    action: ModelCatalogueVisibilityAction,
) -> ModelCatalogueVisibilityChange {
    ModelCatalogueVisibilityChange {
        id: id.to_string(),
        visible: action == ModelCatalogueVisibilityAction::Restore,
    }
}

/// Where focus goes after a shown model is hidden: the next shown model, else
/// the previous one, else the hidden-section disclosure.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ModelCatalogueFocusAfterHide {
    Shown { id: String },
    HiddenSection,
}

pub fn model_catalogue_focus_after_hide(
    shown_ids: &[String],
    hidden_id: &str,
) -> ModelCatalogueFocusAfterHide {
    let Some(index) = shown_ids.iter().position(|id| id == hidden_id) else {
        return ModelCatalogueFocusAfterHide::HiddenSection;
    };
    let next = shown_ids
        .get(index + 1)
        .or_else(|| index.checked_sub(1).and_then(|prev| shown_ids.get(prev)));
    match next {
        Some(id) => ModelCatalogueFocusAfterHide::Shown { id: id.clone() },
        None => ModelCatalogueFocusAfterHide::HiddenSection,
    }
}

pub fn model_catalogue_reorder_announcement(label: &str, position: usize, total: usize) -> String {
    format!("Moved {label} to position {position} of {total}.")
}

/// The edit requested for an item's visibility in the catalogue.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ModelCatalogueVisibilityAction {
    Hide,
    Restore,
}

pub fn model_catalogue_visibility_announcement(
    label: &str,
    action: ModelCatalogueVisibilityAction,
) -> String {
    match action {
        ModelCatalogueVisibilityAction::Hide => format!("Hid {label}."),
        ModelCatalogueVisibilityAction::Restore => format!("Restored {label}."),
    }
}

/// Accessible-reorder keydown resolution. Mirror of core `listReorderKeyIntent`
/// (`packages/core/src/edit.ts`), which the ModelCatalogueEditor contract names
/// as a machinery dependency.
///
/// The Rust core has no shared `edit` module yet, so the mirror lives with its
/// only Rust consumer rather than inventing a home for one caller. Move it out
/// when a second Rust component needs it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ModelCatalogueKeyIntent {
    Grab,
    Drop,
    CancelGrab,
    Move { from: usize, to: usize },
    Boundary,
}

pub fn model_catalogue_reorder_key_intent(
    key: &str,
    index: usize,
    grabbed_index: Option<usize>,
    item_count: usize,
) -> Option<ModelCatalogueKeyIntent> {
    if key == " " || key == "Enter" {
        return Some(if grabbed_index == Some(index) {
            ModelCatalogueKeyIntent::Drop
        } else {
            ModelCatalogueKeyIntent::Grab
        });
    }

    if key == "Escape" {
        return grabbed_index.map(|_| ModelCatalogueKeyIntent::CancelGrab);
    }

    if key != "ArrowUp" && key != "ArrowDown" {
        return None;
    }

    let active_index = grabbed_index.unwrap_or(index);
    let target_index = if key == "ArrowUp" {
        match active_index.checked_sub(1) {
            Some(target) => target,
            None => return Some(ModelCatalogueKeyIntent::Boundary),
        }
    } else {
        active_index + 1
    };

    if target_index >= item_count {
        return Some(ModelCatalogueKeyIntent::Boundary);
    }

    Some(ModelCatalogueKeyIntent::Move {
        from: active_index,
        to: target_index,
    })
}

/// Grab announcement copy, shared by the keyboard intent and the handle's
/// pointer activation so both routes say the same thing.
pub fn model_catalogue_grab_announcement(label: &str) -> String {
    format!("Grabbed {label}. Use arrow keys to move, Escape to cancel.")
}

pub const MODEL_CATALOGUE_DROP_ANNOUNCEMENT: &str = "Dropped item.";
pub const MODEL_CATALOGUE_CANCEL_GRAB_ANNOUNCEMENT: &str = "Cancelled keyboard move.";
pub const MODEL_CATALOGUE_BOUNDARY_ANNOUNCEMENT: &str = "Reached list boundary.";

pub fn model_catalogue_state_copy(state: ModelCatalogueState) -> ModelConnectionStateCopy {
    let copy = |title: &str, message: &str| ModelConnectionStateCopy {
        title: title.to_string(),
        message: message.to_string(),
    };

    match state {
        ModelCatalogueState::Loading => {
            copy("Loading models", "Waiting for the connection catalogue.")
        }
        ModelCatalogueState::Unavailable => copy(
            "Models unavailable",
            "This connection does not expose a model catalogue.",
        ),
        ModelCatalogueState::Empty => copy(
            "No models",
            "The catalogue returned successfully with no entries.",
        ),
        ModelCatalogueState::Error => copy(
            "Could not load models",
            "The catalogue request failed. Try again from the host.",
        ),
        ModelCatalogueState::SessionNegotiated => copy(
            "Models after session",
            "Models for this connection are negotiated after a session starts.",
        ),
        ModelCatalogueState::Ready => copy("Models", ""),
    }
}
