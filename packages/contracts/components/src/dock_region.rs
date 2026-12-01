use poodle_tokens::semantic;

use crate::composite_types::{DockEdge, PanelTabItem};
use crate::{ControlDensity, ControlSize, SemanticControlSizeRole};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DockTabsPlacement {
    Edge,
    Top,
}

/// Sizing mode — `Flexible` for tabbed/collapsible docks, `Static` for fixed
/// stacked panels. Mirrors Svelte `sizing` prop.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DockSizing {
    Flexible,
    Static,
}

/// Collapsed-state chrome posture. `IconStrip` renders narrow icon-only tabs;
/// `Hidden` renders only the CollapseToggle. Mirrors Svelte `collapsedPosture`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DockCollapsedPosture {
    IconStrip,
    Hidden,
}

/// Region visual emphasis. Mirrors Svelte `emphasis` prop and the
/// `data-emphasis` attribute (`standard` / `quiet` / `strong`).
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DockEmphasis {
    Standard,
    Quiet,
    Strong,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DockRegionSpec {
    pub edge: DockEdge,
    pub sizing: DockSizing,
    pub is_collapsed: bool,
    /// When true, renders the CollapseToggle; when false, no collapse affordance.
    pub is_collapsible: bool,
    /// When true the strip renders its own CollapseToggle. Hosts with
    /// divider-level collapse controls set false to avoid a redundant
    /// affordance. Collapse state rendering is unaffected.
    pub show_collapse_toggle: bool,
    /// When false the strip omits panel tabs; the collapse toggle (when
    /// enabled) and the active-panel body are unchanged. Hosts that render
    /// tabs elsewhere (e.g. a titlebar) set false. Keyboard tab switching is
    /// unavailable because there are no tabs.
    pub show_tabs: bool,
    pub collapsed_posture: DockCollapsedPosture,
    pub emphasis: DockEmphasis,
    pub tabs_placement: DockTabsPlacement,
    /// When true the region advertises a cross-region drop target (drag-over
    /// affordance). Render-only proxy for Svelte's `canAcceptPanel` callback,
    /// whose validation logic lives in the host event loop.
    pub can_accept_panel: bool,
    pub items: Vec<PanelTabItem>,
    pub value: Option<String>,
    pub aria_label: Option<String>,
    /// Exact drop-zone identity for the same-zone drop guard; when None the
    /// edge is the zone. Hosts mapping several regions onto one edge set a
    /// per-region id here.
    pub drag_zone_id: Option<String>,
    /// Omitted (`None`) inherits from the presentation context; an explicit
    /// value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// Omitted (`None`) inherits from the presentation context; an explicit
    /// value always wins.
    pub density: Option<ControlDensity>,
}

impl DockRegionSpec {
    pub fn new(edge: DockEdge, items: Vec<PanelTabItem>) -> Self {
        Self {
            edge,
            sizing: DockSizing::Flexible,
            is_collapsed: false,
            is_collapsible: false,
            show_collapse_toggle: true,
            show_tabs: true,
            collapsed_posture: DockCollapsedPosture::IconStrip,
            emphasis: DockEmphasis::Standard,
            tabs_placement: DockTabsPlacement::Edge,
            can_accept_panel: false,
            items,
            value: None,
            aria_label: None,
            drag_zone_id: None,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
        }
    }

    pub fn with_sizing(mut self, sizing: DockSizing) -> Self {
        self.sizing = sizing;
        self
    }

    pub fn with_collapsed_posture(mut self, collapsed_posture: DockCollapsedPosture) -> Self {
        self.collapsed_posture = collapsed_posture;
        self
    }

    pub fn with_emphasis(mut self, emphasis: DockEmphasis) -> Self {
        self.emphasis = emphasis;
        self
    }

    pub fn with_can_accept_panel(mut self, can_accept_panel: bool) -> Self {
        self.can_accept_panel = can_accept_panel;
        self
    }

    pub fn with_collapsed(mut self, is_collapsed: bool) -> Self {
        self.is_collapsed = is_collapsed;
        self
    }

    pub fn with_collapsible(mut self, is_collapsible: bool) -> Self {
        self.is_collapsible = is_collapsible;
        self
    }

    pub fn with_show_collapse_toggle(mut self, show_collapse_toggle: bool) -> Self {
        self.show_collapse_toggle = show_collapse_toggle;
        self
    }

    /// Whether the strip renders its own CollapseToggle.
    pub fn shows_collapse_toggle(&self) -> bool {
        self.is_collapsible && self.show_collapse_toggle
    }

    pub fn with_show_tabs(mut self, show_tabs: bool) -> Self {
        self.show_tabs = show_tabs;
        self
    }

    pub fn with_tabs_placement(mut self, tabs_placement: DockTabsPlacement) -> Self {
        self.tabs_placement = tabs_placement;
        self
    }

    pub fn with_value(mut self, value: impl Into<String>) -> Self {
        self.value = Some(value.into());
        self
    }

    pub fn with_aria_label(mut self, aria_label: impl Into<String>) -> Self {
        self.aria_label = Some(aria_label.into());
        self
    }

    pub fn current_value(&self) -> Option<&str> {
        self.value
            .as_deref()
            .filter(|value| self.items.iter().any(|item| item.value == *value))
            .or_else(|| self.items.first().map(|item| item.value.as_str()))
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }

    pub fn strip_fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_SURFACE
    }

    pub fn with_size(mut self, size: ControlSize) -> Self {
        self.size = Some(size);
        self
    }

    pub fn with_size_role(mut self, size_role: SemanticControlSizeRole) -> Self {
        self.size_role = size_role;
        self
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    pub fn with_drag_zone_id(mut self, drag_zone_id: impl Into<String>) -> Self {
        self.drag_zone_id = Some(drag_zone_id.into());
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn current_value_falls_back_to_first_item_on_stale_id() {
        let items = vec![
            PanelTabItem::new("explorer", "Explorer"),
            PanelTabItem::new("search", "Search"),
        ];
        assert_eq!(
            DockRegionSpec::new(DockEdge::Left, items.clone()).current_value(),
            Some("explorer")
        );
        assert_eq!(
            DockRegionSpec::new(DockEdge::Left, items.clone())
                .with_value("search")
                .current_value(),
            Some("search")
        );
        assert_eq!(
            DockRegionSpec::new(DockEdge::Left, items)
                .with_value("removed-tab")
                .current_value(),
            Some("explorer")
        );
        assert_eq!(
            DockRegionSpec::new(DockEdge::Left, vec![])
                .with_value("removed-tab")
                .current_value(),
            None
        );
    }

    #[test]
    fn shows_collapse_toggle_requires_both_collapsible_and_toggle_flag() {
        let base = DockRegionSpec::new(DockEdge::Left, vec![]);
        assert!(!base.shows_collapse_toggle());
        assert!(base.clone().with_collapsible(true).shows_collapse_toggle());
        assert!(!base
            .with_collapsible(true)
            .with_show_collapse_toggle(false)
            .shows_collapse_toggle());
    }
}
