use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole};
use poodle_tokens::semantic;

#[derive(Debug, Clone, PartialEq)]
pub enum PageItem {
    Page(usize),
    Ellipsis,
}

/// Rendering variant for Pagination. Matches the Svelte `variant` prop:
/// - `Numbered` (default): numbered page buttons with first/last + ellipsis.
/// - `Simple`: just Prev/Next buttons, no numbered pages.
/// - `Full`: numbered pages plus a "Go to page" input field.
#[derive(Debug, Clone, Copy, Default, Eq, PartialEq)]
pub enum PaginationVariant {
    #[default]
    Numbered,
    Simple,
    Full,
}

#[derive(Debug, Clone)]
pub struct PaginationSpec {
    /// The host's active page, 1-based. Read [`Self::resolved_page`], which
    /// keeps it inside the resolved page range.
    pub current_page: usize,
    /// The host's stated page count. `None` derives it from `total_items` and
    /// the page size; read [`Self::resolved_total_pages`].
    pub total_pages: Option<usize>,
    pub sibling_count: usize,
    pub aria_label: Option<String>,
    pub variant: PaginationVariant,
    /// Whether to show the "Showing X to Y of Z" info row.
    pub show_info: bool,
    /// Optional "showing X of Y" info text rendered alongside simple
    /// and full variants. When None and show_info is true, a default
    /// is derived from total_items / page_size / current_page.
    pub info_text: Option<String>,
    /// Total item count (not pages). Used with page_size to derive the page
    /// count when `total_pages` is `None`, and for the info row
    /// "Showing X to Y of Z" text.
    pub total_items: Option<usize>,
    /// Current page size (items per page) shown alongside the info
    /// text. None suppresses the page-size selector.
    pub page_size: Option<usize>,
    /// Show a dropdown to change page size.
    pub show_limit_selector: bool,
    /// Options presented in the limit selector dropdown.
    pub limit_options: Vec<usize>,
    /// Reduced padding and gap for tight layouts.
    pub is_compact: bool,
    /// Loading state — dims the component and prevents interaction.
    pub is_loading: bool,
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
    /// Renders with container padding, a top border and a background — for a
    /// pager that sits directly on a page rather than inside a card.
    pub has_chrome: bool,
}

impl Default for PaginationSpec {
    fn default() -> Self {
        Self {
            current_page: 1,
            total_pages: None,
            sibling_count: 1,
            aria_label: None,
            variant: PaginationVariant::Numbered,
            show_info: true,
            info_text: None,
            total_items: None,
            page_size: None,
            show_limit_selector: false,
            limit_options: vec![30, 50, 100],
            is_compact: false,
            is_loading: false,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            has_chrome: false,
        }
    }
}

impl PaginationSpec {
    pub fn with_chrome(mut self, chrome: bool) -> Self {
        self.has_chrome = chrome;
        self
    }

    /// Whether to render the container treatment: padding, top border, tinted
    /// background.
    pub fn resolved_chrome(&self) -> bool {
        self.has_chrome
    }

    pub fn new() -> Self {
        Self::default()
    }

    // Builder methods

    pub fn with_current_page(mut self, page: usize) -> Self {
        self.current_page = page;
        self
    }

    pub fn with_total_pages(mut self, total: usize) -> Self {
        self.total_pages = Some(total);
        self
    }

    pub fn with_sibling_count(mut self, count: usize) -> Self {
        self.sibling_count = count;
        self
    }

    pub fn with_aria_label(mut self, label: impl Into<String>) -> Self {
        self.aria_label = Some(label.into());
        self
    }

    pub fn with_variant(mut self, variant: PaginationVariant) -> Self {
        self.variant = variant;
        self
    }

    pub fn with_info_text(mut self, info_text: impl Into<String>) -> Self {
        self.info_text = Some(info_text.into());
        self
    }

    pub fn with_page_size(mut self, page_size: usize) -> Self {
        self.page_size = Some(page_size);
        self
    }

    pub fn with_total_items(mut self, total: usize) -> Self {
        self.total_items = Some(total);
        self
    }

    pub fn with_show_info(mut self, v: bool) -> Self {
        self.show_info = v;
        self
    }

    pub fn with_show_limit_selector(mut self, v: bool) -> Self {
        self.show_limit_selector = v;
        self
    }

    pub fn with_limit_options(mut self, options: Vec<usize>) -> Self {
        self.limit_options = options;
        self
    }

    pub fn with_compact(mut self, v: bool) -> Self {
        self.is_compact = v;
        self
    }

    pub fn with_loading(mut self, v: bool) -> Self {
        self.is_loading = v;
        self
    }

    pub fn is_simple(&self) -> bool {
        matches!(self.variant, PaginationVariant::Simple)
    }

    pub fn is_full(&self) -> bool {
        matches!(self.variant, PaginationVariant::Full)
    }

    /// Resolved items-per-page, defaulting to 20 (matches Svelte `effectiveLimit`).
    pub fn effective_limit(&self) -> usize {
        self.page_size.unwrap_or(20).max(1)
    }

    /// Page count, never below 1: the stated `total_pages`, else
    /// `total_items` divided by the page size, else 1. Mirrors Svelte
    /// `safeTotalPages`.
    pub fn resolved_total_pages(&self) -> usize {
        self.total_pages
            .or_else(|| {
                self.total_items
                    .map(|total| total.div_ceil(self.effective_limit()))
            })
            .unwrap_or(1)
            .max(1)
    }

    /// Active page, kept within `1..=resolved_total_pages()`. Mirrors Svelte
    /// `safeCurrentPage`.
    pub fn resolved_page(&self) -> usize {
        self.current_page.clamp(1, self.resolved_total_pages())
    }

    /// First item index shown on the current page (1-based). 0 when total is
    /// 0, and never past a known total.
    pub fn showing_from(&self) -> usize {
        let first = (self.resolved_page() - 1)
            .saturating_mul(self.effective_limit())
            .saturating_add(1);
        match self.total_items {
            Some(total) => first.min(total),
            None => first,
        }
    }

    /// Last item index shown on the current page. Clamped to total when known.
    pub fn showing_to(&self) -> usize {
        let raw = self.resolved_page().saturating_mul(self.effective_limit());
        match self.total_items {
            Some(total) => raw.min(total),
            None => raw,
        }
    }

    /// Info-row text — "Showing X to Y of Z". `None` when the total is unknown
    /// or 0 (the info row is hidden), matching the Svelte info block. An
    /// explicit `info_text` override takes precedence.
    pub fn info_string(&self) -> Option<String> {
        if let Some(text) = &self.info_text {
            return Some(text.clone());
        }
        let total = self.total_items.filter(|&total| total > 0)?;
        Some(format!(
            "Showing {} to {} of {total}",
            self.showing_from(),
            self.showing_to(),
        ))
    }

    /// Simple-variant center summary — item range "X–Y of Z" (or "X–Y" when
    /// total is unknown). Matches Svelte simple summary.
    pub fn simple_summary(&self) -> String {
        match self.total_items {
            Some(total) => format!("{}–{} of {}", self.showing_from(), self.showing_to(), total),
            None => format!("{}–{}", self.showing_from(), self.showing_to()),
        }
    }

    /// Full-variant center summary — "Page X of Y". Matches Svelte full summary.
    pub fn full_summary(&self) -> String {
        format!(
            "Page {} of {}",
            self.resolved_page(),
            self.resolved_total_pages()
        )
    }

    // Token methods

    pub fn button_fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_SURFACE
    }

    pub fn button_border_token(&self) -> &'static str {
        semantic::COLOR_BORDER_DEFAULT
    }

    pub fn button_text_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    pub fn current_fill_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_BASE
    }

    pub fn current_border_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_LINE
    }

    pub fn hover_fill_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_BASE
    }

    pub fn radius_token(&self) -> &'static str {
        semantic::RADIUS_CONTROL
    }

    pub fn ellipsis_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    pub fn disabled_opacity_token(&self) -> &'static str {
        semantic::STATE_OPACITY_DISABLED
    }

    pub fn focus_ring_color_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_FOCUS_RING
    }

    // State helpers

    pub fn is_first_page(&self) -> bool {
        self.resolved_page() == 1
    }

    pub fn is_last_page(&self) -> bool {
        self.resolved_page() == self.resolved_total_pages()
    }

    /// Compute the visible page items: first, last, siblings around current,
    /// and ellipsis markers for gaps. Delegates to the poodle-headless
    /// window math (conformance-tested against the TS core).
    pub fn visible_pages(&self) -> Vec<PageItem> {
        let total_pages = self.resolved_total_pages();
        if total_pages == 1 {
            return vec![PageItem::Page(1)];
        }

        poodle_headless::pagination::build_visible_pages(
            self.resolved_page(),
            total_pages,
            self.sibling_count,
        )
        .into_iter()
        .map(|item| match item {
            poodle_headless::pagination::VisiblePage::Page(page) => PageItem::Page(page),
            poodle_headless::pagination::VisiblePage::Ellipsis => PageItem::Ellipsis,
        })
        .collect()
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
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ellipsis_truncates_middle_of_range() {
        // siblingCount=1, current=5 of 20 → 1 … 4 5 6 … 20
        let spec = PaginationSpec::new()
            .with_current_page(5)
            .with_total_pages(20)
            .with_sibling_count(1);
        let items = spec.visible_pages();
        assert_eq!(
            items,
            vec![
                PageItem::Page(1),
                PageItem::Ellipsis,
                PageItem::Page(4),
                PageItem::Page(5),
                PageItem::Page(6),
                PageItem::Ellipsis,
                PageItem::Page(20),
            ]
        );
    }

    #[test]
    fn simple_summary_is_item_range() {
        // page=3, limit=25, total=248 → showing 51..75
        let spec = PaginationSpec::new()
            .with_current_page(3)
            .with_total_pages(10)
            .with_page_size(25)
            .with_total_items(248);
        assert_eq!(spec.showing_from(), 51);
        assert_eq!(spec.showing_to(), 75);
        assert_eq!(spec.simple_summary(), "51–75 of 248");
        assert_eq!(
            spec.info_string().as_deref(),
            Some("Showing 51 to 75 of 248")
        );
    }

    #[test]
    fn full_summary_is_page_of_total() {
        let spec = PaginationSpec::new()
            .with_current_page(1)
            .with_total_pages(7);
        assert_eq!(spec.full_summary(), "Page 1 of 7");
    }

    #[test]
    fn info_hidden_when_total_zero() {
        let spec = PaginationSpec::new()
            .with_current_page(1)
            .with_total_pages(1)
            .with_total_items(0);
        assert_eq!(spec.info_string(), None);
        assert_eq!(spec.showing_from(), 0);
    }

    #[test]
    fn info_hidden_without_a_total() {
        let spec = PaginationSpec::new()
            .with_current_page(2)
            .with_total_pages(5);
        assert_eq!(spec.info_string(), None);
    }

    #[test]
    fn an_info_override_shows_without_a_total() {
        let spec = PaginationSpec::new().with_info_text("31–40 shown");
        assert_eq!(spec.info_string().as_deref(), Some("31–40 shown"));
    }

    #[test]
    fn a_page_past_the_end_resolves_to_the_last_page() {
        let spec = PaginationSpec::new()
            .with_current_page(10)
            .with_total_pages(3)
            .with_page_size(10)
            .with_total_items(25);
        assert_eq!(spec.resolved_page(), 3);
        assert_eq!(
            spec.info_string().as_deref(),
            Some("Showing 21 to 25 of 25")
        );
        assert_eq!(spec.full_summary(), "Page 3 of 3");
        assert!(spec.is_last_page());
        assert!(!spec.is_first_page());
    }

    #[test]
    fn page_zero_resolves_to_the_first_page() {
        let spec = PaginationSpec::new()
            .with_current_page(0)
            .with_total_pages(0);
        assert_eq!(spec.resolved_page(), 1);
        assert_eq!(spec.resolved_total_pages(), 1);
        assert!(spec.is_first_page());
        assert!(spec.is_last_page());
        assert_eq!(spec.visible_pages(), vec![PageItem::Page(1)]);
    }

    #[test]
    fn total_pages_derive_from_items_unless_stated() {
        let derived = PaginationSpec::new()
            .with_total_items(248)
            .with_page_size(25);
        assert_eq!(derived.resolved_total_pages(), 10);
        // The default page size is 20, as in Svelte.
        assert_eq!(
            PaginationSpec::new()
                .with_total_items(41)
                .resolved_total_pages(),
            3
        );
        assert_eq!(
            derived.clone().with_total_pages(4).resolved_total_pages(),
            4
        );
        assert_eq!(
            PaginationSpec::new()
                .with_total_items(0)
                .resolved_total_pages(),
            1
        );
    }

    /// A stated page count larger than the items allow never prints a range
    /// that starts past the end.
    #[test]
    fn the_range_never_starts_past_the_total() {
        let spec = PaginationSpec::new()
            .with_current_page(10)
            .with_total_pages(10)
            .with_page_size(10)
            .with_total_items(25);
        assert_eq!(
            spec.info_string().as_deref(),
            Some("Showing 25 to 25 of 25")
        );
    }

    #[test]
    fn item_range_saturates_on_huge_pages() {
        let spec = PaginationSpec::new()
            .with_current_page(usize::MAX)
            .with_total_pages(usize::MAX)
            .with_page_size(usize::MAX);
        assert_eq!(spec.showing_from(), usize::MAX);
        assert_eq!(spec.showing_to(), usize::MAX);
    }

    #[test]
    fn showing_to_clamps_to_total_on_last_page() {
        // total=248, limit=25, page=10 → last item is 248 not 250
        let spec = PaginationSpec::new()
            .with_current_page(10)
            .with_total_pages(10)
            .with_page_size(25)
            .with_total_items(248);
        assert_eq!(spec.showing_to(), 248);
    }
}

#[cfg(test)]
mod chrome_tests {
    use super::*;

    /// Both natives keyed the container treatment off `standalone` alone, which
    /// defaults to "not standalone" and so drew chrome by default — the
    /// opposite of the contract and of Svelte.
    #[test]
    fn chrome_is_off_by_default() {
        assert!(!PaginationSpec::new().resolved_chrome());
    }

    #[test]
    fn chrome_turns_the_treatment_on() {
        assert!(PaginationSpec::new().with_chrome(true).resolved_chrome());
    }
}
