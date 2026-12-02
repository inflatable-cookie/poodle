use crate::types::ControlDensity;
use poodle_tokens::semantic;

/// Layout direction for the label-value pair.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DetailItemLayout {
    /// Label and value side by side (default).
    #[default]
    Inline,
    /// Label above value.
    Stacked,
}

/// Visual presentation mode.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DetailItemPresentation {
    /// Plain label-value pair with no container chrome.
    Simple,
    /// Elevated card-like styling with background and padding.
    #[default]
    Surface,
}

/// Column span in a parent grid.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DetailItemSpan {
    /// Spans all columns via `grid-column: 1 / -1`.
    Full,
    /// Spans half the available columns.
    Half,
    /// Spans one column.
    One,
    /// Spans two columns.
    Two,
    /// Spans three columns.
    Three,
    /// Spans four columns.
    Four,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DetailItemSpec {
    pub label: String,
    pub description: Option<String>,
    pub value: Option<String>,
    /// Display text when value is null and no slot content is provided.
    pub empty_text: String,
    pub truncate_value: bool,
    pub aria_label: Option<String>,
    pub layout: DetailItemLayout,
    /// Visual presentation: Surface (default) or Simple (no chrome).
    pub presentation: DetailItemPresentation,
    /// Optional column span in a parent grid.
    pub span: Option<DetailItemSpan>,
    /// Density override for layout spacing (gaps, surface padding). Omitted
    /// (`None`) inherits from the presentation context; an explicit value
    /// always wins.
    pub density: Option<ControlDensity>,
}

impl DetailItemSpec {
    pub fn new(label: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            description: None,
            value: None,
            // Contract §3: em-dash placeholder (matches Svelte `emptyText = "—"`).
            empty_text: String::from("—"),
            truncate_value: false,
            aria_label: None,
            layout: DetailItemLayout::default(),
            presentation: DetailItemPresentation::default(),
            span: None,
            density: None,
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_value(mut self, value: impl Into<String>) -> Self {
        self.value = Some(value.into());
        self
    }

    pub fn with_truncate_value(mut self, truncate: bool) -> Self {
        self.truncate_value = truncate;
        self
    }

    pub fn with_layout(mut self, layout: DetailItemLayout) -> Self {
        self.layout = layout;
        self
    }

    pub fn with_presentation(mut self, presentation: DetailItemPresentation) -> Self {
        self.presentation = presentation;
        self
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    // ── Density-driven spacing (contract §7/§8, rem) ──────────────
    // These are component-specific literals mirroring the Svelte
    // `[data-density]` custom-property tables. Vertical surface padding is
    // density-meaningful here (a surface card's internal padding), matching the
    // Svelte `--surface-padding-y` table.

    /// Root row-gap in rem for the resolved density. Contract §7: compact
    /// 0.1875, default 0.25, comfortable 0.3125.
    pub fn row_gap_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.1875,
            ControlDensity::Default => 0.25,
            ControlDensity::Comfortable => 0.3125,
        }
    }

    /// Inline column-gap / surface gap in rem for the resolved density.
    /// Contract §7: compact `space.inline.sm` (0.5), default
    /// `space.inline.md` (0.75), comfortable 0.875.
    pub fn inline_gap_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.5,
            ControlDensity::Default => 0.75,
            ControlDensity::Comfortable => 0.875,
        }
    }

    /// Surface+stacked gap in rem for the resolved density. Contract §8:
    /// compact 0.125, default 0.1875, comfortable 0.25.
    pub fn surface_stacked_gap_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.125,
            ControlDensity::Default => 0.1875,
            ControlDensity::Comfortable => 0.25,
        }
    }

    /// Surface horizontal padding in rem for the resolved density. Contract
    /// §7: compact 0.75, default `space.panel.x` (1.0), comfortable 1.0.
    pub fn surface_padding_x_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.75,
            ControlDensity::Default => 1.0,
            ControlDensity::Comfortable => 1.0,
        }
    }

    /// Surface vertical padding in rem for the resolved density. Contract §7:
    /// compact 0.5, default 0.625, comfortable 0.75.
    pub fn surface_padding_y_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.5,
            ControlDensity::Default => 0.625,
            ControlDensity::Comfortable => 0.75,
        }
    }

    pub fn label_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    pub fn value_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    pub fn description_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    /// Surface+stacked label color (contract §8: label shifts to tertiary).
    pub fn stacked_label_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_TERTIARY
    }

    pub fn label_size_token(&self) -> &'static str {
        semantic::TYPOGRAPHY_LABEL_SIZE
    }

    pub fn value_size_token(&self) -> &'static str {
        semantic::TYPOGRAPHY_BODY_SIZE
    }

    pub fn label_line_height_token(&self) -> &'static str {
        semantic::TYPOGRAPHY_LABEL_LINE_HEIGHT
    }

    pub fn value_line_height_token(&self) -> &'static str {
        semantic::TYPOGRAPHY_BODY_LINE_HEIGHT
    }

    pub fn radius_token(&self) -> &'static str {
        semantic::RADIUS_SURFACE
    }

    pub fn background_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_SURFACE
    }
}
