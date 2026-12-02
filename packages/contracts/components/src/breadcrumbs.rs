use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole};
use poodle_tokens::semantic;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BreadcrumbItem {
    pub value: String,
    pub label: String,
    pub href: Option<String>,
    pub is_current: bool,
    /// Named icon rendered before the visible label, inside the same navigation
    /// target. Named icons are the portable cross-runtime contract.
    pub icon: Option<String>,
    /// Hide the visible label while keeping [`Self::label`] as the item's
    /// accessible name. Only ever valid together with [`Self::icon`]; construct
    /// it atomically with [`BreadcrumbItem::with_icon_only`].
    pub icon_only: bool,
}

impl BreadcrumbItem {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            href: None,
            is_current: false,
            icon: None,
            icon_only: false,
        }
    }

    pub fn with_is_current(mut self, is_current: bool) -> Self {
        self.is_current = is_current;
        self
    }

    /// An icon before the visible label. The label still renders.
    pub fn with_icon(mut self, icon: impl Into<String>) -> Self {
        self.icon = Some(icon.into());
        self
    }

    /// A visually icon-only crumb that keeps its label as the accessible name.
    ///
    /// The icon and the flag are set together, so normal construction cannot
    /// produce the `icon_only` + no-icon state. A renderer handed that state
    /// directly must fall back to the label rather than paint a blank crumb.
    pub fn with_icon_only(mut self, icon: impl Into<String>) -> Self {
        self.icon = Some(icon.into());
        self.icon_only = true;
        self
    }

    /// Whether the visible label renders. False only for a well-formed
    /// icon-only crumb; a malformed `icon_only` item with no icon still shows
    /// its label.
    pub fn shows_label(&self) -> bool {
        !self.icon_only || self.icon.is_none()
    }
}

/// Sentinel value carried by the synthesized ellipsis crumb that replaces the
/// collapsed middle items when `max_visible_items` truncates the trail. Matches
/// the Svelte `value: "__ellipsis__"` marker — the crumb is non-interactive.
pub const ELLIPSIS_VALUE: &str = "__ellipsis__";

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BreadcrumbsSpec {
    pub items: Vec<BreadcrumbItem>,
    pub aria_label: String,
    pub max_visible_items: Option<usize>,
    /// When true (default), the last visible item is treated as the current
    /// page (`aria-current="page"`) even without `is_current`. Set false to opt
    /// out. Mirrors the Svelte `forceLastItemCurrent` prop.
    pub force_last_item_current: bool,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
}

impl BreadcrumbsSpec {
    pub fn new(items: Vec<BreadcrumbItem>) -> Self {
        Self {
            items,
            aria_label: "Breadcrumb".to_string(),
            max_visible_items: None,
            force_last_item_current: true,
            size: None,
            size_role: SemanticControlSizeRole::Chrome,
            density: None,
        }
    }

    pub fn with_max_visible_items(mut self, max: usize) -> Self {
        self.max_visible_items = Some(max);
        self
    }

    /// Collapse a trail that exceeds `max_visible_items`.
    ///
    /// Keep the first item and append an ellipsis. Limits of two or more also
    /// retain the last `max_visible_items - 1` items after the ellipsis.
    pub fn visible_items(&self) -> Vec<BreadcrumbItem> {
        match self.max_visible_items {
            Some(max) if self.items.len() > max => {
                let tail_count = max.saturating_sub(1);
                let mut visible = Vec::with_capacity(tail_count + 2);
                visible.push(self.items[0].clone());
                visible.push(BreadcrumbItem {
                    value: ELLIPSIS_VALUE.to_string(),
                    label: "\u{2026}".to_string(),
                    href: None,
                    is_current: false,
                    // The synthetic ellipsis never inherits icon presentation
                    // from the authored items it replaces.
                    icon: None,
                    icon_only: false,
                });
                visible.extend(self.items[self.items.len() - tail_count..].iter().cloned());
                visible
            }
            _ => self.items.clone(),
        }
    }

    /// Whether the visible item at `index` (within `visible_items()`) should
    /// render as the current page. True when the item is explicitly current, or
    /// it is the last visible item and `force_last_item_current` is set. The
    /// ellipsis sentinel is never current.
    pub fn is_current_at(&self, item: &BreadcrumbItem, index: usize, visible_len: usize) -> bool {
        if item.value == ELLIPSIS_VALUE {
            return false;
        }
        item.is_current
            || (self.force_last_item_current && visible_len.checked_sub(1) == Some(index))
    }

    /// Spacing between an item's icon and its label, inside the crumb. Tighter
    /// than the crumb/separator gap so glyph and text read as one target.
    pub fn icon_gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_XS
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn with_icon_keeps_the_label_visible() {
        let item = BreadcrumbItem::new("home", "Home").with_icon("home");
        assert_eq!(item.icon.as_deref(), Some("home"));
        assert!(!item.icon_only);
        assert!(item.shows_label());
    }

    #[test]
    fn with_icon_only_sets_icon_and_flag_together() {
        let item = BreadcrumbItem::new("home", "Home").with_icon_only("home");
        assert_eq!(item.icon.as_deref(), Some("home"));
        assert!(item.icon_only);
        assert!(!item.shows_label());
    }

    #[test]
    fn a_malformed_icon_only_item_still_shows_its_label() {
        let mut item = BreadcrumbItem::new("home", "Home");
        item.icon_only = true;
        assert!(item.shows_label());
    }

    #[test]
    fn limits_below_two_keep_the_first_crumb_and_an_inert_ellipsis() {
        for max in [0, 1] {
            let spec = BreadcrumbsSpec::new(vec![
                BreadcrumbItem::new("home", "Home"),
                BreadcrumbItem::new("current", "Current"),
            ])
            .with_max_visible_items(max);
            let visible = spec.visible_items();
            assert_eq!(visible.len(), 2);
            assert_eq!(visible[0].value, "home");
            assert_eq!(visible[1].value, ELLIPSIS_VALUE);
            assert!(!spec.is_current_at(&visible[1], 1, visible.len()));
        }
        assert!(BreadcrumbsSpec::new(vec![])
            .with_max_visible_items(0)
            .visible_items()
            .is_empty());
    }

    #[test]
    fn limit_of_one_keeps_a_single_current_crumb() {
        let current = BreadcrumbItem::new("current", "Current");
        let spec = BreadcrumbsSpec::new(vec![current.clone()]).with_max_visible_items(1);

        let visible = spec.visible_items();
        assert_eq!(visible, [current]);
        assert!(spec.is_current_at(&visible[0], 0, visible.len()));
    }

    #[test]
    fn the_synthetic_ellipsis_never_inherits_icon_presentation() {
        let spec = BreadcrumbsSpec::new(vec![
            BreadcrumbItem::new("home", "Home").with_icon_only("home"),
            BreadcrumbItem::new("workspace", "Workspace").with_icon("folder"),
            BreadcrumbItem::new("projects", "Projects").with_icon("folder"),
            BreadcrumbItem::new("poodle", "Poodle").with_icon("package"),
        ])
        .with_max_visible_items(3);

        let visible = spec.visible_items();
        let ellipsis = visible
            .iter()
            .find(|item| item.value == ELLIPSIS_VALUE)
            .expect("truncation synthesizes an ellipsis crumb");

        assert!(ellipsis.icon.is_none());
        assert!(!ellipsis.icon_only);
        // Retained authored items keep theirs.
        assert_eq!(visible[0].icon.as_deref(), Some("home"));
        assert!(visible[0].icon_only);
        assert_eq!(visible[3].icon.as_deref(), Some("package"));
    }
}
