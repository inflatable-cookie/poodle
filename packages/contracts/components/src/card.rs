use poodle_tokens::semantic;

use crate::types::ControlDensity;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum CardVariant {
    #[default]
    Default,
    Outlined,
    Elevated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum CardLayout {
    #[default]
    Vertical,
    Horizontal,
    Compact,
}

#[derive(Debug, Clone)]
pub struct CardSpec {
    pub variant: CardVariant,
    pub layout: CardLayout,
    /// Density override driving internal padding, gap, and footer spacing
    /// (contract §8 density table). `None` inherits from the presentation
    /// context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    pub is_interactive: bool,
    pub is_selected: bool,
    /// Enables the media slot region (overflow-clipped, inset radius — contract §2/§8).
    pub has_media: bool,
    pub aria_label: Option<String>,
}

impl Default for CardSpec {
    fn default() -> Self {
        Self {
            variant: CardVariant::default(),
            layout: CardLayout::default(),
            density: None,
            is_interactive: false,
            is_selected: false,
            has_media: false,
            aria_label: None,
        }
    }
}

impl CardSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_variant(mut self, variant: CardVariant) -> Self {
        self.variant = variant;
        self
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    pub fn with_media(mut self, has_media: bool) -> Self {
        self.has_media = has_media;
        self
    }

    pub fn interactive(mut self) -> Self {
        self.is_interactive = true;
        self
    }

    pub fn selected(mut self) -> Self {
        self.is_selected = true;
        self
    }

    pub fn with_aria_label(mut self, label: impl Into<String>) -> Self {
        self.aria_label = Some(label.into());
        self
    }

    // Token methods

    pub fn radius_token(&self) -> &'static str {
        semantic::RADIUS_SURFACE
    }

    pub fn selected_border_token(&self) -> Option<&'static str> {
        if self.is_selected {
            Some(semantic::COLOR_ACCENT_LINE)
        } else {
            None
        }
    }

    /// Contract-exact internal gap in rem, density/layout-aware. Use when no
    /// exact token exists (compact `0.625rem`, comfortable `1rem`).
    pub fn gap_rem(&self, density: ControlDensity) -> f32 {
        match self.layout {
            CardLayout::Compact => 0.5, // space.stack.sm
            _ => match density {
                ControlDensity::Compact => 0.625,
                ControlDensity::Default => 0.75, // space.stack.md
                ControlDensity::Comfortable => 1.0,
            },
        }
    }

    /// Contract-exact inline padding in rem, density/layout-aware.
    pub fn padding_x_rem(&self, density: ControlDensity) -> f32 {
        match self.layout {
            CardLayout::Compact => 0.625,
            _ => match density {
                ControlDensity::Compact => 0.75,
                ControlDensity::Default => 1.0, // space.panel.x
                ControlDensity::Comfortable => 1.0,
            },
        }
    }

    /// Contract-exact block padding in rem, density/layout-aware.
    pub fn padding_y_rem(&self, density: ControlDensity) -> f32 {
        match self.layout {
            CardLayout::Compact => 0.5,
            _ => match density {
                ControlDensity::Compact => 0.75,
                ControlDensity::Default => 1.0, // space.panel.x (square)
                ControlDensity::Comfortable => 1.0,
            },
        }
    }

    /// Contract-exact footer top-padding in rem, density-aware.
    pub fn footer_padding_top_rem(&self, density: ControlDensity) -> f32 {
        match density {
            ControlDensity::Compact => 0.625,
            ControlDensity::Default => 0.5, // space.stack.sm
            ControlDensity::Comfortable => 0.875,
        }
    }

    /// Border-width token for the root border (`0.0625rem`, contract §8).
    pub fn border_width_token(&self) -> &'static str {
        semantic::BORDER_WIDTH_DEFAULT
    }

    /// Media region inset-radius reduction in rem (`radius - 0.1875rem`, contract §8).
    pub fn media_radius_inset_rem(&self) -> f32 {
        0.1875
    }
}
