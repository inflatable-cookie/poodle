use poodle_tokens::semantic;

use crate::types::OverlayPlacement;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HoverCardSpec {
    /// Controlled open state (`Some(true)` / `Some(false)`). When `None`,
    /// [`Self::current_open`] falls back to uncontrolled `default_open`.
    pub open: Option<bool>,
    /// When true, the card starts open. Honoured when `open` is `None`.
    pub default_open: bool,
    pub placement: OverlayPlacement,
    /// Hover-in delay in milliseconds before the card appears.
    /// Matches Svelte/contract `openDelayMs` (default 180).
    pub open_delay_ms: u32,
    /// Hover-out delay in milliseconds before the card dismisses.
    /// Matches Svelte/contract `closeDelayMs` (default 120).
    pub close_delay_ms: u32,
    /// Accessible name (contract §7). `None` falls back to the visible label.
    pub aria_label: Option<String>,
}

impl Default for HoverCardSpec {
    fn default() -> Self {
        // Contract/Svelte defaults: placement="top", openDelayMs=180,
        // closeDelayMs=120 (HoverCard.svelte:26-27, contract §3).
        Self {
            open: None,
            default_open: false,
            placement: OverlayPlacement::Top,
            open_delay_ms: 180,
            close_delay_ms: 120,
            aria_label: None,
        }
    }
}

impl HoverCardSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_open(mut self, is_open: bool) -> Self {
        self.open = Some(is_open);
        self
    }

    pub fn with_placement(mut self, placement: OverlayPlacement) -> Self {
        self.placement = placement;
        self
    }

    /// Resolved effective open state: controlled `open` wins (including an
    /// explicit `Some(false)` close), otherwise falls back to uncontrolled
    /// `default_open`.
    pub fn current_open(&self) -> bool {
        self.open.unwrap_or(self.default_open)
    }

    pub fn fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_ELEVATED
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn controlled_open_overrides_default_open() {
        assert!(!HoverCardSpec::new().current_open());
        assert!(HoverCardSpec {
            default_open: true,
            ..HoverCardSpec::new()
        }
        .current_open());
        assert!(!HoverCardSpec {
            default_open: true,
            ..HoverCardSpec::new()
        }
        .with_open(false)
        .current_open());
        assert!(HoverCardSpec {
            default_open: false,
            ..HoverCardSpec::new()
        }
        .with_open(true)
        .current_open());
    }
}
