//! Shared component types, grouped by domain.

mod appearance;
mod date_time;
mod form;
mod layout;
mod navigation;
mod overlay;
mod presentation;
mod selection;

pub use appearance::{
    BadgeVariant, ButtonTone, ButtonVariant, RuleTone, StatusTone, SurfaceBorder, SurfaceRole,
    SurfaceTone, ToneFill,
};
pub use date_time::{
    CalendarWeekStart, DateRangeValue, DateTimeRangeValue, DateTimeValue, TimeZoneOption,
    ZonedDateTimeValue,
};
pub use form::{FormActionAlign, FormActionDangerItem, ValidationState};
pub use layout::{
    AbsoluteLength, Alignment, Dimension, Direction, Edge, Inset, InvalidAbsoluteLength,
    Orientation, Overflow, SpaceScale,
};
pub use navigation::{
    AccordionItemSpec, AccordionSelectionValue, MenuEntry, MenuItemKind, MenubarEntry,
    NavigationMenuEntry, TabActivationMode, TabDefinition, TabPin, TabStripItem, TabVariant,
};
pub use overlay::{
    DialogKind, DialogWidth, OverlayPlacement, PopoverInitialFocus, PopoverSurfaceWidth,
};
pub use poodle_headless::history_center::{
    HistoryContinuation, HistoryEntry, HistoryEntryPosition, HistoryPathPage,
};
pub use presentation::{
    resolve_semantic_control_size, AnnouncementMode, ControlDensity, ControlSize,
    InlineTypographyMode, SemanticControlSizeRole,
};
pub use selection::{CheckState, ChoiceOption, SortDirection, TriStateValue};
