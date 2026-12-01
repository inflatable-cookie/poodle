use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole, SortDirection};
use poodle_tokens::semantic;
use std::borrow::Cow;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum OrderByTriggerVariant {
    #[default]
    Summary,
    Icon,
}

#[derive(Clone, Debug, Eq, PartialEq)]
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

    pub fn with_disabled(mut self, disabled: bool) -> Self {
        self.is_disabled = disabled;
        self
    }

    pub fn resolved_key(&self) -> &str {
        self.key.as_deref().unwrap_or(&self.value)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActiveSort {
    pub field: String,
    pub direction: SortDirection,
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

#[derive(Clone, Debug, Eq, PartialEq)]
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

    pub fn with_disabled(mut self, disabled: bool) -> Self {
        self.is_disabled = disabled;
        self
    }

    pub fn with_trigger_variant(mut self, trigger_variant: OrderByTriggerVariant) -> Self {
        self.trigger_variant = trigger_variant;
        self
    }

    pub fn with_open(mut self, is_open: bool) -> Self {
        self.is_open = is_open;
        self
    }

    /// Fields with a nonempty key, in declaration order.
    pub fn normalized_fields(&self) -> impl DoubleEndedIterator<Item = &SortField> {
        self.fields
            .iter()
            .filter(|field| !field.resolved_key().is_empty())
    }

    /// The active ordering: `value`, else the single `active_sort`. Borrows
    /// `value`; only the `active_sort` fallback allocates.
    pub fn current_value(&self) -> Cow<'_, [OrderByField]> {
        match &self.active_sort {
            Some(active) if self.value.is_empty() => Cow::Owned(vec![OrderByField::new(
                active.field.clone(),
                active.direction,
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
            .rfind(|field| field.resolved_key() == key)
            .map_or(key, |field| &field.label)
    }

    pub fn summary_text(&self) -> String {
        let value = self.current_value();
        if value.is_empty() {
            return "Sort by...".to_string();
        }

        let shown = if self.compact {
            value.len().min(2)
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

    pub fn radius_token(&self) -> &'static str {
        semantic::RADIUS_CONTROL
    }

    pub fn disabled_opacity_token(&self) -> &'static str {
        semantic::STATE_OPACITY_DISABLED
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec() -> OrderBySpec {
        OrderBySpec::new().with_fields(vec![
            SortField::new("name", "Name"),
            SortField::new("", "Blank key"),
            SortField {
                key: Some("created".into()),
                ..SortField::new("created_at", "Created")
            },
            SortField::new("size", "Size"),
        ])
    }

    #[test]
    fn the_stated_ordering_is_borrowed_and_wins_over_the_active_sort() {
        let spec = OrderBySpec {
            active_sort: Some(ActiveSort {
                field: "name".into(),
                direction: SortDirection::Asc,
            }),
            ..spec().with_value(vec![OrderByField::new("size", SortDirection::Desc)])
        };
        let current = spec.current_value();
        assert!(matches!(current, Cow::Borrowed(_)));
        assert!(std::ptr::eq(current.as_ptr(), spec.value.as_ptr()));
        assert_eq!(spec.active_count(), 1);
        assert_eq!(spec.summary_text(), "Size ↓");
    }

    #[test]
    fn the_active_sort_stands_in_for_an_empty_ordering() {
        let spec = OrderBySpec {
            active_sort: Some(ActiveSort {
                field: "name".into(),
                direction: SortDirection::Desc,
            }),
            ..spec()
        };
        assert_eq!(
            spec.current_value().as_ref(),
            [OrderByField::new("name", SortDirection::Desc)]
        );
        assert!(spec.has_value());
        assert_eq!(spec.active_count(), 1);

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
    fn summary_uses_the_last_definition_for_a_duplicate_key() {
        let spec = OrderBySpec::new()
            .with_fields(vec![
                SortField::new("name", "Name"),
                SortField::new("name", "Display name"),
            ])
            .with_value(vec![
                OrderByField::new("name", SortDirection::Asc),
                OrderByField::new("unknown", SortDirection::Desc),
            ]);
        assert_eq!(spec.summary_text(), "Display name ↑, unknown ↓");
    }

    #[test]
    fn a_compact_summary_counts_the_hidden_clauses() {
        let mut spec = spec().with_value(vec![
            OrderByField::new("name", SortDirection::Asc),
            OrderByField::new("created", SortDirection::Desc),
            OrderByField::new("size", SortDirection::Asc),
        ]);
        assert_eq!(spec.summary_text(), "Name ↑, Created ↓, Size ↑");
        spec = OrderBySpec {
            compact: true,
            ..spec
        };
        assert_eq!(spec.summary_text(), "Name ↑, Created ↓ +1");
    }
}
