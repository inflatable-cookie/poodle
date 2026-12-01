//! Renderer-agnostic semantic event types for Poodle.
//!
//! These events describe component interactions in terms of user intent rather
//! than low-level input. Rendering adapters map from their native event systems:
//!
//! - **GPUI**: Mouse/keyboard event subscriptions → semantic events

/// A semantic event emitted by a Poodle component.
///
/// Each variant describes a meaningful interaction that both rendering targets
/// can produce from their native event systems.
#[derive(Debug, Clone, PartialEq)]
pub enum SemanticEvent {
    /// A component was activated (button click, enter key, tap).
    ///
    /// Emitted by: Button, IconButton, MenuItem, Link
    /// - GPUI: `on_click` handler
    Activated,

    /// A component's value changed.
    ///
    /// Emitted by: TextInput, Slider, Select, Checkbox, Switch,
    /// DatePicker, TimePicker, ColorPicker, etc.
    /// - GPUI: `on_change` handler
    ValueChanged { value: EventValue },

    /// Focus moved to or from a component.
    ///
    /// Emitted by: Any focusable component
    /// - GPUI: `on_focus` / `on_blur` handlers
    FocusChanged { gained: bool },

    /// An overlay or disclosure component opened or closed.
    ///
    /// Emitted by: Dialog, Drawer, Popover, Accordion, Collapsible, Menu, Select
    /// - GPUI: State change handlers
    OpenChanged { open: bool },

    /// A selection changed in a single-or-multi-select context.
    ///
    /// Emitted by: Select, RadioGroup, SegmentedControl, Tabs, TabStrip
    /// - GPUI: Selection change handlers
    SelectionChanged { value: EventValue },

    /// A form was submitted.
    ///
    /// Emitted by: FormShell, TextInput (with submit action)
    /// - GPUI: Form submit handler / enter key
    Submitted,

    /// A pending action was cancelled.
    ///
    /// Emitted by: Dialog (dismiss), FormShell (cancel), TextInput (escape)
    /// - GPUI: Escape key / cancel handler
    Cancelled,

    /// Pointer entered or left a component's bounds.
    ///
    /// Emitted by: Any hoverable component (Button, Tooltip trigger, etc.)
    /// - GPUI: `on_mouse_enter` / `on_mouse_leave`
    Hovered { entered: bool },

    /// A drag operation started, moved, or ended.
    ///
    /// Emitted by: Slider (thumb), EditableList (reorderable), SplitView (divider)
    /// - GPUI: Drag event handlers
    DragChanged {
        phase: DragPhase,
        position: Option<(f32, f32)>,
    },

    /// A keyboard key was pressed in a component context.
    ///
    /// Emitted by: Any component with keyboard shortcuts
    /// - GPUI: `on_key_down` handlers
    KeyPressed {
        key: String,
        modifiers: EventModifiers,
    },

    /// Directional navigation (keyboard arrows).
    ///
    /// Emitted by: Focus system, list navigation, grid navigation
    /// - GPUI: Arrow key handlers
    Navigate { direction: NavigateDirection },

    /// Scroll position changed.
    ///
    /// Emitted by: ScrollShell, DataTable
    /// - GPUI: Scroll event handlers
    ScrollChanged { offset_x: f32, offset_y: f32 },
}

/// The payload of a value-change or selection-change event.
#[derive(Debug, Clone, PartialEq)]
pub enum EventValue {
    /// A string value (text input, select option ID, date string).
    Text(String),
    /// A numeric value (slider position, rating).
    Number(f64),
    /// A boolean value (checkbox, switch).
    Bool(bool),
    /// Multiple selected values (multi-select, checkbox group).
    Multiple(Vec<String>),
}

/// Phase of a drag interaction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum DragPhase {
    Started,
    Moved,
    Ended,
}

/// Modifier key state for keyboard events.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct EventModifiers {
    pub shift: bool,
    pub ctrl: bool,
    pub alt: bool,
    pub meta: bool,
}

/// Direction for spatial navigation (keyboard arrows, gamepad d-pad).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum NavigateDirection {
    Up,
    Down,
    Left,
    Right,
}

/// Describes which semantic events a component category emits.
///
/// Used by the adapter trait to know which events to wire up.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ComponentEventProfile {
    /// Buttons, links, menu items: Activated, Hovered, FocusChanged
    Action,
    /// Text inputs, selects, sliders: ValueChanged, FocusChanged, Submitted
    ValueEntry,
    /// Checkboxes, switches, radios: ValueChanged, FocusChanged
    Toggle,
    /// Dialogs, drawers, popovers: OpenChanged, Cancelled
    Overlay,
    /// Tabs, segmented controls: SelectionChanged, FocusChanged
    Selection,
    /// Accordions, collapsibles: OpenChanged, FocusChanged
    Disclosure,
    /// Drag handles, split views: DragChanged
    Draggable,
    /// Scroll containers: ScrollChanged
    Scrollable,
    /// Forms: Submitted, Cancelled
    Form,
}
