use crate::{ControlDensity, ControlSize, SemanticControlSizeRole};

use crate::ToastTone;

/// Placement of the toast host on screen.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ToastHostPlacement {
    #[default]
    BottomEnd,
    BottomStart,
    TopEnd,
    TopStart,
}

/// ToastHost -- a fixed-position container that manages toast lifecycle and auto-dismiss.
#[derive(Clone, Debug, PartialEq)]
pub struct ToastHostSpec {
    pub auto_dismiss_ms: u32,
    pub sticky_tones: Vec<ToastTone>,
    pub placement: ToastHostPlacement,
    pub aria_label: String,
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
}

impl Default for ToastHostSpec {
    fn default() -> Self {
        Self::new()
    }
}

impl ToastHostSpec {
    pub fn new() -> Self {
        Self {
            auto_dismiss_ms: 6000,
            sticky_tones: vec![ToastTone::Danger],
            placement: ToastHostPlacement::default(),
            aria_label: String::from("Notifications"),
            size: None,
            size_role: SemanticControlSizeRole::Chrome,
            density: None,
        }
    }

    pub fn with_auto_dismiss_ms(mut self, ms: u32) -> Self {
        self.auto_dismiss_ms = ms;
        self
    }

    pub fn with_placement(mut self, placement: ToastHostPlacement) -> Self {
        self.placement = placement;
        self
    }

    pub fn with_aria_label(mut self, aria_label: impl Into<String>) -> Self {
        self.aria_label = aria_label.into();
        self
    }

    pub fn with_size(mut self, size: ControlSize) -> Self {
        self.size = Some(size);
        self
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    // ── Host positioning (contract §7/§8) ────────────────────────
    //
    // These are layout constants from the contract, exposed as accessors so
    // impls resolve them instead of hardcoding pixel literals.

    /// Placement inset from the viewport edge, in rem. Contract §8: `1rem`.
    pub fn inset_rem(&self) -> f32 {
        1.0
    }

    /// Host max width, in rem. Contract §7/§8 width is
    /// `min(28rem, calc(100vw - 2rem))`; this is the `28rem` cap. The
    /// `calc(100vw - 2rem)` viewport clamp is web-only (no viewport-relative
    /// unit on the Rust targets) — impls apply the cap and document the clamp.
    pub fn width_rem(&self) -> f32 {
        28.0
    }
}
