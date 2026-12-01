use crate::{AbsoluteLength, ButtonVariant, ControlSize};

#[derive(Clone, Debug)]
pub struct DebugDialogSpec {
    pub value: Option<String>,
    pub title: String,
    pub trigger_label: String,
    pub max_height: AbsoluteLength,
    pub trigger_variant: ButtonVariant,
    pub trigger_size: Option<ControlSize>,
    pub show_close_button: bool,
    pub close_label: String,
}

impl Default for DebugDialogSpec {
    fn default() -> Self {
        Self {
            value: None,
            title: String::from("Debug data"),
            trigger_label: String::from("View debug data"),
            max_height: AbsoluteLength::rem(32),
            trigger_variant: ButtonVariant::Ghost,
            trigger_size: Some(ControlSize::Sm),
            show_close_button: true,
            close_label: String::from("Close debug dialog"),
        }
    }
}

impl DebugDialogSpec {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_value(mut self, value: impl Into<String>) -> Self {
        self.value = Some(value.into());
        self
    }

    pub fn with_title(mut self, title: impl Into<String>) -> Self {
        self.title = title.into();
        self
    }

    pub fn with_trigger_label(mut self, trigger_label: impl Into<String>) -> Self {
        self.trigger_label = trigger_label.into();
        self
    }

    pub fn with_trigger_variant(mut self, trigger_variant: ButtonVariant) -> Self {
        self.trigger_variant = trigger_variant;
        self
    }

    pub fn with_trigger_size(mut self, trigger_size: Option<ControlSize>) -> Self {
        self.trigger_size = trigger_size;
        self
    }

    pub fn with_max_height(mut self, max_height: AbsoluteLength) -> Self {
        self.max_height = max_height;
        self
    }

    pub fn with_show_close_button(mut self, show_close_button: bool) -> Self {
        self.show_close_button = show_close_button;
        self
    }

    pub fn with_close_label(mut self, close_label: impl Into<String>) -> Self {
        self.close_label = close_label.into();
        self
    }

    pub fn has_value(&self) -> bool {
        self.value.is_some()
    }

    /// Resolve the absolute native height cap in pixels.
    pub fn max_height_px(&self) -> f64 {
        f64::from(self.max_height.as_px())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_absolute_height_caps() {
        assert_eq!(DebugDialogSpec::new().max_height_px(), 512.0);
        assert_eq!(
            DebugDialogSpec::new()
                .with_max_height(AbsoluteLength::rem(24))
                .max_height_px(),
            384.0
        );
        assert_eq!(
            DebugDialogSpec::new()
                .with_max_height(AbsoluteLength::px(400))
                .max_height_px(),
            400.0
        );
    }
}
