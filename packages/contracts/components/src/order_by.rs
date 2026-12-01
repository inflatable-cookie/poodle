use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole};
use poodle_tokens::semantic;
use std::borrow::Cow;

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub enum SortDirection {
    #[default]
    Asc,
    Desc,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum OrderByTriggerVariant {
    #[default]
    Summary,
    Icon,
}

#[derive(Clone, Debug)]
pub struct SortField {
    pub value: String,
    pub key: Option<String>,
    pub label: String,
    pub is_disabled: bool,
    pub default_direction: SortDirection,
}

impl SortField {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            key: None,
            label: label.into(),
            is_disabled: false,
            default_direction: SortDirection::Asc,
        }
    }

    pub fn with_key(mut self, key: impl Into<String>) -> Self {
        self.key = Some(key.into());
        self
    }

    pub fn with_disabled(mut self, disabled: bool) -> Self {
        self.is_disabled = disabled;
        self
    }

    pub fn with_default_direction(mut self, default_direction: SortDirection) -> Self {
        self.default_direction = default_direction;
        self
    }

    pub fn resolved_key(&self) -> &str {
        self.key.as_deref().unwrap_or(&self.value)
    }
}

#[derive(Clone, Debug)]
pub struct ActiveSort {
    pub field: String,
    pub direction: SortDirection,
}

impl ActiveSort {
    pub fn new(field: impl Into<String>, direction: SortDirection) -> Self {
        Self {
            field: field.into(),
            direction,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderByField {
    pub key: String,
    pub direction: SortDirection,
}

impl OrderByField {
    pub fn new(key: impl Into<String>, direction: SortDirection) -> Self {
        Self {
            key: key.into(),
            direction,
        }
    }
}

#[derive(Clone)]
pub struct OrderBySpec {
    pub fields: Vec<SortField>,
    pub value: Vec<OrderByField>,
    pub active_sort: Option<ActiveSort>,
    pub aria_label: String,
    pub is_disabled: bool,
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
    pub max_fields: Option<usize>,
    pub compact: bool,
    pub trigger_variant: OrderByTriggerVariant,
    pub show_clear_button: bool,
    pub is_open: bool,
    /// Refuses outside-interact dismissal when false. Matches Svelte
    /// `dismissOnOutsideInteract` (default `true`).
    pub dismiss_on_outside_interact: bool,
}

impl Default for OrderBySpec {
    fn default() -> Self {
        Self::new()
    }
}

impl OrderBySpec {
    pub fn new() -> Self {
        Self {
            fields: Vec::new(),
            value: Vec::new(),
            active_sort: None,
            aria_label: "Sort by".to_string(),
            is_disabled: false,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            max_fields: None,
            compact: false,
            trigger_variant: OrderByTriggerVariant::Summary,
            show_clear_button: true,
            is_open: false,
            dismiss_on_outside_interact: true,
        }
    }

    pub fn with_fields(mut self, fields: Vec<SortField>) -> Self {
        self.fields = fields;
        self
    }

    pub fn with_value(mut self, value: Vec<OrderByField>) -> Self {
        self.value = value;
        self
    }

    pub fn with_active_sort(mut self, active_sort: ActiveSort) -> Self {
        self.active_sort = Some(active_sort);
        self
    }

    pub fn with_aria_label(mut self, label: impl Into<String>) -> Self {
        self.aria_label = label.into();
        self
    }

    pub fn with_disabled(mut self, disabled: bool) -> Self {
        self.is_disabled = disabled;
        self
    }

    pub fn with_max_fields(mut self, max_fields: usize) -> Self {
        self.max_fields = Some(max_fields);
        self
    }

    pub fn with_compact(mut self, compact: bool) -> Self {
        self.compact = compact;
        self
    }

    pub fn with_trigger_variant(mut self, trigger_variant: OrderByTriggerVariant) -> Self {
        self.trigger_variant = trigger_variant;
        self
    }

    pub fn with_show_clear_button(mut self, show_clear_button: bool) -> Self {
        self.show_clear_button = show_clear_button;
        self
    }

    pub fn with_open(mut self, is_open: bool) -> Self {
        self.is_open = is_open;
        self
    }

    pub fn with_dismiss_on_outside_interact(mut self, dismiss_on_outside_interact: bool) -> Self {
        self.dismiss_on_outside_interact = dismiss_on_outside_interact;
        self
    }

    /// Fields with a non-blank key, in declaration order.
    pub fn normalized_fields(&self) -> impl Iterator<Item = &SortField> {
        self.fields
            .iter()
            .filter(|field| !field.resolved_key().trim().is_empty())
    }

    /// The active ordering: `value`, else the single `active_sort`. Borrows
    /// `value`; only the `active_sort` fallback allocates.
    pub fn current_value(&self) -> Cow<'_, [OrderByField]> {
        match &self.active_sort {
            Some(active) if self.value.is_empty() => Cow::Owned(vec![OrderByField::new(
                active.field.clone(),
                active.direction.clone(),
            )]),
            _ => Cow::Borrowed(&self.value),
        }
    }

    pub fn has_value(&self) -> bool {
        self.active_count() > 0
    }

    pub fn active_count(&self) -> usize {
        if self.value.is_empty() {
            usize::from(self.active_sort.is_some())
        } else {
            self.value.len()
        }
    }

    /// Normalized fields that are not part of the active ordering.
    pub fn available_fields(&self) -> Vec<&SortField> {
        let active = self.current_value();
        self.normalized_fields()
            .filter(|field| !active.iter().any(|item| item.key == field.resolved_key()))
            .collect()
    }

    /// The label of the field with `key`, or the key itself when none matches.
    pub fn active_label<'a>(&'a self, key: &'a str) -> &'a str {
        self.normalized_fields()
            .find(|field| field.resolved_key() == key)
            .map_or(key, |field| &field.label)
    }

    pub fn active_direction(&self, key: &str) -> Option<SortDirection> {
        self.current_value()
            .iter()
            .find(|item| item.key == key)
            .map(|item| item.direction.clone())
    }

    pub fn summary_text(&self) -> String {
        let value = self.current_value();
        if value.is_empty() {
            return "Sort by...".to_string();
        }

        let shown = if self.compact && value.len() > 2 {
            2
        } else {
            value.len()
        };
        let head = value
            .iter()
            .take(shown)
            .map(|item| {
                format!(
                    "{} {}",
                    self.active_label(&item.key),
                    match item.direction {
                        SortDirection::Asc => "↑",
                        SortDirection::Desc => "↓",
                    }
                )
            })
            .collect::<Vec<_>>()
            .join(", ");

        match value.len() - shown {
            0 => head,
            hidden => format!("{head} +{hidden}"),
        }
    }

    pub fn label_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    /// Muted color for the summary placeholder text (empty state) and the
    /// drag handle glyph. Matches the web fallback `--poodle-color-text-secondary`.
    pub fn muted_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    /// Border color for an active sort item row (`border-subtle`).
    pub fn item_border_token(&self) -> &'static str {
        semantic::COLOR_BORDER_SUBTLE
    }

    /// Surface radius for the dropdown surface.
    pub fn surface_radius_token(&self) -> &'static str {
        semantic::RADIUS_SURFACE
    }

    pub fn field_fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_SURFACE
    }

    pub fn field_border_token(&self) -> &'static str {
        semantic::COLOR_BORDER_DEFAULT
    }

    pub fn field_text_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    pub fn field_hover_fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_ELEVATED
    }

    pub fn active_fill_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_BASE
    }

    pub fn active_border_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_LINE
    }

    pub fn active_text_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_TEXT
    }

    pub fn radius_token(&self) -> &'static str {
        semantic::RADIUS_CONTROL
    }

    pub fn disabled_opacity_token(&self) -> &'static str {
        semantic::STATE_OPACITY_DISABLED
    }

    pub fn focus_ring_color_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_FOCUS_RING
    }

    pub fn gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_SM
    }

    pub fn reset_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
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

    fn spec() -> OrderBySpec {
        OrderBySpec::new().with_fields(vec![
            SortField::new("name", "Name"),
            SortField::new("  ", "Blank key"),
            SortField::new("created_at", "Created").with_key("created"),
            SortField::new("size", "Size"),
        ])
    }

    #[test]
    fn the_stated_ordering_is_borrowed_and_wins_over_the_active_sort() {
        let spec = spec()
            .with_value(vec![OrderByField::new("size", SortDirection::Desc)])
            .with_active_sort(ActiveSort::new("name", SortDirection::Asc));
        let current = spec.current_value();
        assert!(matches!(current, Cow::Borrowed(_)));
        assert!(std::ptr::eq(current.as_ptr(), spec.value.as_ptr()));
        assert_eq!(spec.active_count(), 1);
        assert_eq!(spec.summary_text(), "Size ↓");
    }

    #[test]
    fn the_active_sort_stands_in_for_an_empty_ordering() {
        let spec = spec().with_active_sort(ActiveSort::new("name", SortDirection::Desc));
        assert_eq!(
            spec.current_value().as_ref(),
            [OrderByField::new("name", SortDirection::Desc)]
        );
        assert!(spec.has_value());
        assert_eq!(spec.active_count(), 1);
        assert_eq!(spec.active_direction("name"), Some(SortDirection::Desc));

        let empty = OrderBySpec::new();
        assert!(!empty.has_value());
        assert!(empty.current_value().is_empty());
        assert_eq!(empty.summary_text(), "Sort by...");
    }

    #[test]
    fn available_fields_borrow_what_is_neither_blank_nor_sorted() {
        let spec = spec().with_value(vec![OrderByField::new("created", SortDirection::Asc)]);
        let available = spec.available_fields();
        let keys: Vec<&str> = available.iter().map(|field| field.resolved_key()).collect();
        assert_eq!(keys, ["name", "size"]);
        assert!(std::ptr::eq(available[0], &spec.fields[0]));
        assert_eq!(spec.active_label("created"), "Created");
        assert_eq!(spec.active_label("unknown"), "unknown");
    }

    #[test]
    fn a_compact_summary_counts_the_hidden_clauses() {
        let mut spec = spec().with_value(vec![
            OrderByField::new("name", SortDirection::Asc),
            OrderByField::new("created", SortDirection::Desc),
            OrderByField::new("size", SortDirection::Asc),
        ]);
        assert_eq!(spec.summary_text(), "Name ↑, Created ↓, Size ↑");
        spec = spec.with_compact(true);
        assert_eq!(spec.summary_text(), "Name ↑, Created ↓ +1");
    }
}
