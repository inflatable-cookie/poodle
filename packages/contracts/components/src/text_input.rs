//! Text input configuration, caret state, and validation styling.
//!
//! Contract: `docs/contracts/components/text-input.md`

use poodle_tokens::semantic;

use crate::types::ValidationState;

/// Input kind for `TextInputSpec`. Covers the full standard HTML `<input type>`
/// vocabulary plus Poodle's `"multiline"` and `"slug"` modes (contract `type` prop).
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum TextInputType {
    #[default]
    Text,
    Multiline,
    Search,
    Slug,
    Password,
    Email,
    Url,
    Tel,
    Number,
    Date,
    DateTimeLocal,
    Month,
    Time,
    Week,
    Color,
    File,
    Hidden,
    Range,
    Checkbox,
    Radio,
    Button,
    Submit,
    Reset,
    Image,
}

impl TextInputType {
    /// Contract wire string for this input type.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Text => "text",
            Self::Multiline => "multiline",
            Self::Search => "search",
            Self::Slug => "slug",
            Self::Password => "password",
            Self::Email => "email",
            Self::Url => "url",
            Self::Tel => "tel",
            Self::Number => "number",
            Self::Date => "date",
            Self::DateTimeLocal => "datetime-local",
            Self::Month => "month",
            Self::Time => "time",
            Self::Week => "week",
            Self::Color => "color",
            Self::File => "file",
            Self::Hidden => "hidden",
            Self::Range => "range",
            Self::Checkbox => "checkbox",
            Self::Radio => "radio",
            Self::Button => "button",
            Self::Submit => "submit",
            Self::Reset => "reset",
            Self::Image => "image",
        }
    }
}

/// Resize handle direction for multiline `TextInputSpec`. Matches the contract
/// `resize` prop (`"vertical" | "horizontal" | "both" | "none"`).
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum TextInputResize {
    #[default]
    Vertical,
    Horizontal,
    Both,
    None,
}

/// Virtual keyboard hint for `TextInputSpec`. Matches the contract `inputMode`
/// prop (`"none" | "search" | "text" | "tel" | "url" | "email" | "numeric" | "decimal"`).
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TextInputMode {
    None,
    Search,
    Text,
    Tel,
    Url,
    Email,
    Numeric,
    Decimal,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TextInputSpec {
    pub value: Option<String>,
    pub default_value: String,
    pub placeholder: Option<String>,
    pub is_disabled: bool,
    pub is_read_only: bool,
    pub is_required: bool,
    pub validation_state: crate::types::ValidationState,
    pub shows_validation_status: bool,
    pub aria_label: Option<String>,
    pub prefix: Option<String>,
    pub suffix: Option<String>,
    pub max_length: Option<usize>,
    pub show_char_count: bool,
    pub size: Option<crate::types::ControlSize>,
    pub size_role: crate::types::SemanticControlSizeRole,
    pub density: Option<crate::types::ControlDensity>,
    pub input_type: TextInputType,
    pub rows: Option<u16>,
    pub resize: TextInputResize,
    pub source: Option<String>,
    pub show_clear_button: bool,
    pub leading_icon: Option<String>,
    pub trailing_icon: Option<String>,
    pub id: Option<String>,
    pub selection_start: usize,
    pub selection_end: usize,
    pub is_focused: bool,
    pub name: Option<String>,
    pub autocomplete: Option<String>,
    pub pattern: Option<String>,
    pub input_mode: Option<TextInputMode>,
    pub debounce_ms: u32,
    pub description_id: Option<String>,
    pub error_message_id: Option<String>,
}

impl Default for TextInputSpec {
    fn default() -> Self {
        Self {
            value: None,
            default_value: "".to_owned(),
            placeholder: None,
            is_disabled: false,
            is_read_only: false,
            is_required: false,
            validation_state: crate::types::ValidationState::None,
            shows_validation_status: true,
            aria_label: None,
            prefix: None,
            suffix: None,
            max_length: None,
            show_char_count: false,
            size: None,
            size_role: crate::types::SemanticControlSizeRole::Control,
            density: None,
            input_type: TextInputType::Text,
            rows: None,
            resize: TextInputResize::Vertical,
            source: None,
            show_clear_button: true,
            leading_icon: None,
            trailing_icon: None,
            id: None,
            selection_start: 0,
            selection_end: 0,
            is_focused: false,
            name: None,
            autocomplete: None,
            pattern: None,
            input_mode: None,
            debounce_ms: 0,
            description_id: None,
            error_message_id: None,
        }
    }
}

impl TextInputSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_value(mut self, value: impl Into<String>) -> Self {
        self.value = Some(value.into());
        self
    }
    pub fn with_default_value(mut self, value: impl Into<String>) -> Self {
        self.default_value = value.into();
        self
    }
    pub fn with_placeholder(mut self, value: impl Into<String>) -> Self {
        self.placeholder = Some(value.into());
        self
    }
    pub fn with_disabled(mut self, value: bool) -> Self {
        self.is_disabled = value;
        self
    }
    pub fn with_read_only(mut self, value: bool) -> Self {
        self.is_read_only = value;
        self
    }
    pub fn with_validation_state(mut self, value: crate::types::ValidationState) -> Self {
        self.validation_state = value;
        self
    }
    pub fn with_aria_label(mut self, value: impl Into<String>) -> Self {
        self.aria_label = Some(value.into());
        self
    }
    pub fn with_prefix(mut self, value: impl Into<String>) -> Self {
        self.prefix = Some(value.into());
        self
    }
    pub fn with_suffix(mut self, value: impl Into<String>) -> Self {
        self.suffix = Some(value.into());
        self
    }
    pub fn with_max_length(mut self, value: usize) -> Self {
        self.max_length = Some(value);
        self
    }
    pub fn with_show_char_count(mut self, value: bool) -> Self {
        self.show_char_count = value;
        self
    }
    pub fn with_size(mut self, value: crate::types::ControlSize) -> Self {
        self.size = Some(value);
        self
    }
    pub fn with_size_role(mut self, value: crate::types::SemanticControlSizeRole) -> Self {
        self.size_role = value;
        self
    }
    pub fn with_density(mut self, value: crate::types::ControlDensity) -> Self {
        self.density = Some(value);
        self
    }
    pub fn with_type(mut self, value: TextInputType) -> Self {
        self.input_type = value;
        self
    }
    pub fn with_rows(mut self, value: u16) -> Self {
        self.rows = Some(value);
        self
    }
    pub fn with_show_clear_button(mut self, value: bool) -> Self {
        self.show_clear_button = value;
        self
    }
    pub fn with_leading_icon(mut self, value: impl Into<String>) -> Self {
        self.leading_icon = Some(value.into());
        self
    }
    pub fn with_id(mut self, value: impl Into<String>) -> Self {
        self.id = Some(value.into());
        self
    }
    pub fn with_is_focused(mut self, value: bool) -> Self {
        self.is_focused = value;
        self
    }
    pub fn with_description_id(mut self, value: impl Into<String>) -> Self {
        self.description_id = Some(value.into());
        self
    }
}

impl TextInputSpec {
    /// Place the caret, or select a range when the two differ.
    pub fn with_selection(mut self, start: usize, end: usize) -> Self {
        self.selection_start = start;
        self.selection_end = end;
        self
    }

    /// The selection as an ordered `(start, end)` pair, clamped to the value.
    pub fn selection_range(&self) -> (usize, usize) {
        let len = self.current_value().chars().count();
        let a = self.selection_start.min(len);
        let b = self.selection_end.min(len);
        (a.min(b), a.max(b))
    }

    pub fn current_value(&self) -> &str {
        self.value.as_deref().unwrap_or(self.default_value.as_str())
    }

    pub fn described_by(&self) -> Option<String> {
        let ids = [
            self.description_id.clone(),
            match self.validation_state {
                ValidationState::Invalid => self.error_message_id.clone(),
                ValidationState::None | ValidationState::Valid | ValidationState::Pending => None,
            },
        ]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>();

        if ids.is_empty() {
            None
        } else {
            Some(ids.join(" "))
        }
    }

    pub fn control_height_token(&self) -> &'static str {
        semantic::SIZE_CONTROL_HEIGHT
    }

    pub fn fill_token(&self) -> &'static str {
        semantic::COLOR_BACKGROUND_SURFACE
    }

    pub fn border_token(&self) -> &'static str {
        self.validation_state.border_token()
    }

    pub fn radius_token(&self) -> &'static str {
        semantic::RADIUS_CONTROL
    }

    pub fn horizontal_padding_token(&self) -> &'static str {
        semantic::SPACE_CONTROL_X
    }

    pub fn text_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_PRIMARY
    }

    pub fn placeholder_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    pub fn focus_ring_color_token(&self) -> &'static str {
        semantic::COLOR_ACCENT_FOCUS_RING
    }

    pub fn focus_ring_width_token(&self) -> &'static str {
        semantic::BORDER_WIDTH_FOCUS
    }

    pub fn disabled_opacity_token(&self) -> &'static str {
        semantic::STATE_OPACITY_DISABLED
    }

    pub fn inline_gap_token(&self) -> &'static str {
        semantic::SPACE_INLINE_SM
    }

    pub fn icon_color_token(&self) -> &'static str {
        semantic::COLOR_ICON_MUTED
    }

    pub fn affix_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_SECONDARY
    }

    pub fn affix_separator_color_token(&self) -> &'static str {
        semantic::COLOR_BORDER_SUBTLE
    }

    pub fn body_line_height_token(&self) -> &'static str {
        semantic::TYPOGRAPHY_BODY_LINE_HEIGHT
    }

    /// Char-count color. Contract §8: the most-muted text role,
    /// `color.text.tertiary`.
    pub fn char_count_color_token(&self) -> &'static str {
        semantic::COLOR_TEXT_TERTIARY
    }

    pub fn char_count_over_color_token(&self) -> &'static str {
        semantic::COLOR_STATUS_DANGER
    }

    /// Char-count font size. Contract §8 char-count uses `typography-code-xs`
    /// (`0.6875rem`); `typography.caption.size` resolves to the same `0.6875rem`
    /// primitive (`font.size.xs`), so it is the token-resolved match for the
    /// counter size without a per-component literal.
    pub fn char_count_font_size_token(&self) -> &'static str {
        semantic::TYPOGRAPHY_CAPTION_SIZE
    }

    /// Validation indicator color for the current validation state. Mirrors the
    /// §8 "Validation Indicator state colors" table: pending→accent-text,
    /// valid→status-success, invalid→status-danger, none→icon-muted.
    pub fn validation_indicator_color_token(&self) -> &'static str {
        match self.validation_state {
            ValidationState::Pending => semantic::COLOR_ACCENT_TEXT,
            ValidationState::Valid => semantic::COLOR_STATUS_SUCCESS,
            ValidationState::Invalid => semantic::COLOR_STATUS_DANGER,
            ValidationState::None => semantic::COLOR_ICON_MUTED,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_input_types_match_contract_values() {
        let spec = TextInputSpec::new();
        assert_eq!(spec.input_type, TextInputType::Text);
        assert_eq!(spec.input_type.as_str(), "text");
        assert_eq!(spec.resize, TextInputResize::Vertical);
        assert_eq!(spec.input_mode, None);

        let configured = TextInputSpec {
            resize: TextInputResize::None,
            input_mode: Some(TextInputMode::Decimal),
            ..TextInputSpec::new().with_type(TextInputType::Multiline)
        };
        assert_eq!(configured.input_type.as_str(), "multiline");
        assert_eq!(configured.resize, TextInputResize::None);
        assert_eq!(configured.input_mode, Some(TextInputMode::Decimal));

        assert_eq!(TextInputType::Date.as_str(), "date");
        assert_eq!(TextInputType::Time.as_str(), "time");
        assert_eq!(TextInputType::DateTimeLocal.as_str(), "datetime-local");
        assert_eq!(TextInputType::Month.as_str(), "month");
        assert_eq!(TextInputType::Week.as_str(), "week");
    }
}
