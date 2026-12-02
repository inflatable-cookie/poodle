//! Overlay placement, focus, and surface sizing.

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OverlayPlacement {
    Top,
    TopStart,
    TopEnd,
    Right,
    RightStart,
    RightEnd,
    Bottom,
    BottomStart,
    BottomEnd,
    Left,
    LeftStart,
    LeftEnd,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PopoverInitialFocus {
    FirstFocusable,
    Content,
    None,
}

/// Surface width strategy for Popover (contract §3 `surfaceWidth`).
///
/// `Content` (default) sizes the surface to its content within the
/// min/max-width constraints; `Trigger` makes the surface match the
/// trigger width (`width: 100%` / `min-width: 100%`).
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum PopoverSurfaceWidth {
    #[default]
    Content,
    Trigger,
}

impl PopoverSurfaceWidth {
    pub fn is_trigger(self) -> bool {
        matches!(self, Self::Trigger)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DialogKind {
    Dialog,
    AlertDialog,
}

/// Width preset for the Dialog surface. Each preset maps to a
/// `min(<rem>, 100%)` rule in the Svelte implementation:
/// Sm = 24rem, Md = 34rem (default), Lg = 48rem, Xl = 64rem, Full = 100%.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DialogWidth {
    Sm,
    Md,
    Lg,
    Xl,
    Full,
}
