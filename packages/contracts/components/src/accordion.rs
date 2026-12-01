use poodle_tokens::semantic;

use crate::types::{
    AccordionItemSpec, AccordionSelectionValue, ControlDensity, ControlSize,
    SemanticControlSizeRole,
};

/// Whether one panel opens at a time or several.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum AccordionSelectionMode {
    #[default]
    Single,
    Multiple,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AccordionSpec {
    pub items: Vec<AccordionItemSpec>,
    pub value: Option<AccordionSelectionValue>,
    pub default_value: Option<AccordionSelectionValue>,
    pub is_collapsible: bool,
    pub aria_label: Option<String>,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    /// Whether one panel opens at a time or several (contract §3).
    pub selection_mode: AccordionSelectionMode,
}

impl Default for AccordionSpec {
    fn default() -> Self {
        Self {
            items: Vec::new(),
            value: None,
            default_value: None,
            is_collapsible: true,
            aria_label: None,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            selection_mode: AccordionSelectionMode::Single,
        }
    }
}

impl AccordionSpec {
    pub fn with_selection_mode(mut self, value: AccordionSelectionMode) -> Self {
        self.selection_mode = value;
        self
    }

    pub fn new(items: Vec<AccordionItemSpec>) -> Self {
        Self {
            items,
            ..Self::default()
        }
    }

    pub fn with_value(mut self, value: AccordionSelectionValue) -> Self {
        self.value = Some(value);
        self
    }

    pub fn with_collapsible(mut self, is_collapsible: bool) -> Self {
        self.is_collapsible = is_collapsible;
        self
    }

    pub fn current_value(&self) -> Option<&AccordionSelectionValue> {
        self.value.as_ref().or(self.default_value.as_ref())
    }

    /// Root gap between items (contract §8 Root `gap` = `space.stack.md`).
    pub fn root_gap_token(&self) -> &'static str {
        semantic::SPACE_STACK_MD
    }

    /// Summary gap, title ↔ description (contract §8 Summary `gap` = `space.inline.sm`).
    pub fn summary_gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_SM
    }

    /// Trigger grid gap, summary ↔ indicator (contract §8 Trigger `gap` = `space.inline.md`).
    pub fn trigger_grid_gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_MD
    }

    /// Item internal gap, trigger ↔ panel (contract §8 Item `gap`, `0.625rem`).
    pub fn item_internal_gap_rem(&self) -> f32 {
        0.625
    }

    /// Item block (vertical) padding (contract §8 Item `padding` block = `0.625rem`).
    pub fn block_padding_rem(&self) -> f32 {
        0.625
    }

    /// Item inline (horizontal) padding for the resolved density
    /// (contract §8 Item `padding` inline = `space-panel-x`, density-overridden:
    /// compact `0.5rem`, default/comfortable `1rem`).
    pub fn inline_padding_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.5,
            ControlDensity::Default => 1.0,
            ControlDensity::Comfortable => 1.0,
        }
    }

    /// Item background source tokens + mix ratio
    /// (contract §8 Item `background` = `color-mix(elevated 40%, panel)`).
    pub fn item_bg_elevated_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_ELEVATED
    }

    pub fn item_bg_panel_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_PANEL
    }

    pub fn item_bg_elevated_ratio(&self) -> f32 {
        0.40
    }

    /// Item border alpha fraction (contract §8 Item `border` = `border-subtle 36%`).
    pub fn border_subtle_alpha(&self) -> f32 {
        0.36
    }

    pub fn focus_ring_color_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_FOCUS_RING
    }

    pub fn disabled_opacity_token(&self) -> &'static str {
        semantic::STATE_OPACITY_DISABLED
    }

    pub fn with_size(mut self, size: ControlSize) -> Self {
        self.size = Some(size);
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

    fn items() -> Vec<AccordionItemSpec> {
        vec![
            AccordionItemSpec::new("first", "First"),
            AccordionItemSpec::new("second", "Second"),
        ]
    }

    #[test]
    fn controlled_value_wins_over_default_value() {
        let spec = AccordionSpec {
            default_value: Some(AccordionSelectionValue::Single(Some("first".into()))),
            ..AccordionSpec::new(items())
        }
        .with_value(AccordionSelectionValue::Single(Some("second".into())));
        assert_eq!(
            spec.current_value(),
            Some(&AccordionSelectionValue::Single(Some("second".into())))
        );
    }
}
