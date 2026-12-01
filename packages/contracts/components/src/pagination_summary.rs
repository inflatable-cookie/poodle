use poodle_tokens::semantic;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaginationSummarySpec {
    /// The host's active page, 1-based. Read [`Self::resolved_page`].
    pub page: usize,
    pub page_size: usize,
    pub total_items: usize,
    /// The host's page count. Required, because the host's pager is the
    /// authority on it; read [`Self::resolved_total_pages`].
    pub total_pages: usize,
}

impl PaginationSummarySpec {
    pub fn new(page: usize, page_size: usize, total_items: usize, total_pages: usize) -> Self {
        Self {
            page,
            page_size,
            total_items,
            total_pages,
        }
    }

    /// Page count, never below 1.
    pub fn resolved_total_pages(&self) -> usize {
        self.total_pages.max(1)
    }

    /// Active page, kept within `1..=resolved_total_pages()`.
    pub fn resolved_page(&self) -> usize {
        self.page.clamp(1, self.resolved_total_pages())
    }

    /// First item index on the page (1-based). 0 when there are no items.
    pub fn start_index(&self) -> usize {
        if self.total_items == 0 {
            0
        } else {
            (self.resolved_page() - 1)
                .saturating_mul(self.page_size.max(1))
                .saturating_add(1)
                .min(self.total_items)
        }
    }

    /// Last item index on the page, never past `total_items`.
    pub fn end_index(&self) -> usize {
        self.resolved_page()
            .saturating_mul(self.page_size.max(1))
            .min(self.total_items)
    }

    /// Visible copy — "Showing 26-50 of 67".
    pub fn summary_text(&self) -> String {
        format!(
            "Showing {}-{} of {}",
            self.start_index(),
            self.end_index(),
            self.total_items,
        )
    }

    /// Accessible name, which says more than the visible copy: it adds the page
    /// count, so a screen-reader user hears where the range sits in the whole.
    /// This is the only thing `total_pages` is for.
    pub fn accessible_label(&self) -> String {
        format!(
            "{} across {} pages",
            self.summary_text(),
            self.resolved_total_pages()
        )
    }

    pub fn summary_gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_SM
    }
}

#[cfg(test)]
mod label_tests {
    use super::*;

    /// Both strings are transcribed from the Svelte component; the visible copy
    /// and the accessible name deliberately differ.
    #[test]
    fn matches_the_svelte_strings() {
        let spec = PaginationSummarySpec::new(2, 25, 67, 3);
        assert_eq!(spec.summary_text(), "Showing 26-50 of 67");
        assert_eq!(
            spec.accessible_label(),
            "Showing 26-50 of 67 across 3 pages"
        );
    }

    /// An empty result set reads "0-0 of 0", not "1-0".
    #[test]
    fn an_empty_set_starts_at_zero() {
        let spec = PaginationSummarySpec::new(1, 25, 0, 0);
        assert_eq!(spec.summary_text(), "Showing 0-0 of 0");
        assert_eq!(spec.accessible_label(), "Showing 0-0 of 0 across 1 pages");
    }

    #[test]
    fn a_page_outside_the_range_is_clamped() {
        let past = PaginationSummarySpec::new(10, 10, 25, 3);
        assert_eq!(past.summary_text(), "Showing 21-25 of 25");
        let zero = PaginationSummarySpec::new(0, 10, 25, 3);
        assert_eq!(zero.summary_text(), "Showing 1-10 of 25");
    }

    #[test]
    fn huge_pages_and_zero_page_sizes_do_not_overflow() {
        let huge = PaginationSummarySpec::new(usize::MAX, usize::MAX, usize::MAX, usize::MAX);
        assert_eq!(huge.start_index(), usize::MAX);
        assert_eq!(huge.end_index(), usize::MAX);
        let zero_size = PaginationSummarySpec::new(2, 0, 5, 5);
        assert_eq!(zero_size.summary_text(), "Showing 2-2 of 5");
    }

    /// A stated page count larger than the items allow never prints a range
    /// that starts past the end.
    #[test]
    fn the_range_never_starts_past_the_total() {
        let spec = PaginationSummarySpec::new(10, 10, 25, 10);
        assert_eq!(spec.summary_text(), "Showing 25-25 of 25");
    }
}
