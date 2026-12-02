//! Model-connection display types and pure helpers. Mirror of core
//! `model-connection.ts`.
//!
//! Poodle receives presentation records with opaque ids and safe labels. No
//! type here carries a credential, credential reference, raw probe output,
//! filesystem evidence, executable handle, target, or account identifier —
//! the same rule the TypeScript owner states, restated where the Rust targets
//! read it.
//!
//! Contracts: `docs/contracts/components/model-connection-picker.md`,
//! `model-connection-setup.md`, `model-connection-card.md`,
//! `model-catalogue-editor.md`.
//!
//! The vectors below are owner-local: each Rust case names the same inputs and
//! observable outputs as the matching case in
//! `packages/core/test/model-connection.test.ts`. Duplicated explicit cases
//! are the point — there is no shared corpus, schema, or comparator.

mod catalogue;
mod picker;
mod setup;
mod status;

pub use catalogue::{
    hidden_model_catalogue_items, model_catalogue_focus_after_hide,
    model_catalogue_grab_announcement, model_catalogue_reorder_announcement,
    model_catalogue_reorder_key_intent, model_catalogue_state_copy,
    model_catalogue_visibility_announcement, request_model_catalogue_order,
    request_model_catalogue_visibility, shown_model_catalogue_items, ModelCatalogueFocusAfterHide,
    ModelCatalogueItem, ModelCatalogueKeyIntent, ModelCatalogueState,
    ModelCatalogueVisibilityAction, ModelCatalogueVisibilityChange,
    MODEL_CATALOGUE_BOUNDARY_ANNOUNCEMENT, MODEL_CATALOGUE_CANCEL_GRAB_ANNOUNCEMENT,
    MODEL_CATALOGUE_DROP_ANNOUNCEMENT,
};
pub use picker::{
    filter_model_connection_options, group_model_connection_options,
    model_connection_option_selectable, model_connection_picker_result_announcement,
    model_connection_picker_state_copy, resolve_model_connection_picker_shell_state,
    ModelConnectionOption, ModelConnectionOptionGroup, ModelConnectionPickerShellState,
    ModelConnectionPickerState,
};
pub use setup::{
    model_connection_selected_summary, model_connection_setup_can_continue,
    model_connection_setup_can_submit, model_connection_setup_selected_option,
    model_connection_setup_transition, ModelConnectionSelectedSummary, ModelConnectionSetupContext,
    ModelConnectionSetupEffect, ModelConnectionSetupEvent, ModelConnectionSetupResult,
    ModelConnectionSetupStage,
};
pub use status::{
    model_connection_availability_label, model_connection_availability_tone,
    model_connection_card_status_label, model_connection_readiness_tone,
    ModelConnectionAvailability, ModelConnectionBadge, ModelConnectionBadgeTone,
    ModelConnectionReadiness, ModelConnectionStateCopy, ModelConnectionStatusTone,
};

#[cfg(any(test, feature = "fixtures"))]
mod fixtures;
#[cfg(any(test, feature = "fixtures"))]
pub use fixtures::{model_catalogue_fixtures, model_connection_picker_fixtures};

#[cfg(test)]
mod tests;
