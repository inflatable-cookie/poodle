//! Shared composite declarations, grouped by domain.

mod discovery;
mod form;
mod media;
mod picker;
mod shell;
mod table;

pub use discovery::{ActionDiscoverySection, CommandActionItem, DiscoveryState};
pub use form::{
    FormActionLayout, FormFieldState, FormSectionSpec, FormStatusSummary, RemediationAction,
    ValidationSummaryEntry,
};
pub use media::{AspectRatio, MediaKind, MediaState, ParsedEmbed};
pub use picker::{BrowseState, PickerItemSpec, PickerVariant, SelectionMode, SelectionSummaryItem};
pub use shell::{EmptyStateVariant, PanelTabItem, ScrollOwner, SplitToggleVisibility};
pub use table::{TableColumnSpec, TableFilter, TablePagination, TableRowSpec};
