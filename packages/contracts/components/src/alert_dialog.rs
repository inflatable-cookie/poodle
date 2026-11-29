use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole};
use poodle_tokens::semantic;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum AlertDialogTone {
    #[default]
    Danger,
    Warning,
}

#[derive(Debug, Clone)]
pub struct AlertDialogSpec {
    pub open: Option<bool>,
    pub title: String,
    pub description: Option<String>,
    /// Optional highlighted detail-item label rendered ahead of the body
    /// content (contract §2/§8 `itemLabel`). Renders only when both
    /// `item_label` and `item_value` are present.
    pub item_label: Option<String>,
    /// Optional highlighted detail-item value paired with `item_label`
    /// (contract §2/§8 `itemValue`).
    pub item_value: Option<String>,
    pub tone: AlertDialogTone,
    pub confirm_label: String,
    pub cancel_label: String,
    pub aria_label: Option<String>,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    /// `None` inherits from the presentation context; an explicit value always wins.
    pub density: Option<ControlDensity>,
    /// Confirm-button copy while the action is in flight.
    pub working_label: String,
}

impl Default for AlertDialogSpec {
    fn default() -> Self {
        Self {
            open: None,
            title: String::new(),
            description: None,
            item_label: None,
            item_value: None,
            tone: AlertDialogTone::default(),
            confirm_label: "Confirm".to_string(),
            cancel_label: "Cancel".to_string(),
            aria_label: None,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
            working_label: "Working…".to_string(),
        }
    }
}

impl AlertDialogSpec {
    pub fn with_working_label(mut self, value: impl Into<String>) -> Self {
        self.working_label = value.into();
        self
    }

    pub fn new(title: impl Into<String>) -> Self {
        Self {
            title: title.into(),
            ..Default::default()
        }
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_tone(mut self, tone: AlertDialogTone) -> Self {
        self.tone = tone;
        self
    }

    pub fn with_confirm_label(mut self, label: impl Into<String>) -> Self {
        self.confirm_label = label.into();
        self
    }

    pub fn with_cancel_label(mut self, label: impl Into<String>) -> Self {
        self.cancel_label = label.into();
        self
    }

    pub fn with_open(mut self, open: bool) -> Self {
        self.open = Some(open);
        self
    }

    pub fn with_aria_label(mut self, label: impl Into<String>) -> Self {
        self.aria_label = Some(label.into());
        self
    }

    /// Highlighted detail-item row (`itemLabel`/`itemValue`) rendered ahead of
    /// the body content (contract §2/§8). Both halves are required to render.
    pub fn with_item_detail(mut self, label: impl Into<String>, value: impl Into<String>) -> Self {
        self.item_label = Some(label.into());
        self.item_value = Some(value.into());
        self
    }

    // Token methods

    pub fn backdrop_fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_OVERLAY
    }

    pub fn dialog_fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_ELEVATED
    }

    pub fn dialog_radius_token(&self) -> &'static str {
        semantic::RADIUS_SURFACE
    }

    pub fn dialog_shadow_token(&self) -> &'static str {
        semantic::ELEVATION_DIALOG
    }

    pub fn title_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    pub fn description_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    pub fn confirm_fill_token(&self) -> &'static str {
        match self.tone {
            AlertDialogTone::Danger => semantic::COLOR_STATUS_DANGER_SOLID,
            AlertDialogTone::Warning => semantic::COLOR_ACCENT_BASE,
        }
    }

    pub fn confirm_text_color_token(&self) -> &'static str {
        match self.tone {
            AlertDialogTone::Danger => semantic::COLOR_STATUS_DANGER_ON,
            AlertDialogTone::Warning => semantic::COLOR_ACCENT_ON,
        }
    }

    pub fn cancel_text_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    pub fn content_gap_token(&self) -> &'static str {
        semantic::SPACE_STACK_MD
    }

    pub fn actions_gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_SM
    }

    pub fn padding_x_token(&self) -> &'static str {
        semantic::SPACE_PANEL_X
    }

    pub fn padding_y_token(&self) -> &'static str {
        semantic::SPACE_PANEL_Y
    }

    pub fn border_token(&self) -> &'static str {
        semantic::COLOR_BORDER_SUBTLE
    }

    pub fn button_radius_token(&self) -> &'static str {
        semantic::RADIUS_CONTROL
    }

    pub fn focus_ring_color_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_FOCUS_RING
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
