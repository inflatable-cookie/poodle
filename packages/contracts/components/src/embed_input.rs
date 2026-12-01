use crate::types::{ControlDensity, ControlSize, SemanticControlSizeRole};

use crate::composite_types::ParsedEmbed;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EmbedInputSpec {
    /// id attribute for the nested TextInput. Contract default `"embed-input"`.
    pub id: String,
    pub value: String,
    pub parsed: Option<ParsedEmbed>,
    pub placeholder: Option<String>,
    pub parse_debounce_ms: u32,
    pub providers: Vec<String>,
    pub is_disabled: bool,
    pub error: Option<String>,
    /// Presentation axes (contract §3): size is intrinsic, density is sibling
    /// spacing, size_role resolves size from the inherited presentation.
    pub size: Option<ControlSize>,
    pub size_role: SemanticControlSizeRole,
    pub density: Option<ControlDensity>,
}

impl Default for EmbedInputSpec {
    fn default() -> Self {
        Self::new()
    }
}

impl EmbedInputSpec {
    pub fn with_size(mut self, size: ControlSize) -> Self {
        self.size = Some(size);
        self
    }

    pub fn with_density(mut self, density: ControlDensity) -> Self {
        self.density = Some(density);
        self
    }

    pub fn new() -> Self {
        Self {
            id: String::from("embed-input"),
            value: String::new(),
            parsed: None,
            placeholder: None,
            parse_debounce_ms: 300,
            providers: Vec::new(),
            is_disabled: false,
            error: None,
            size: None,
            size_role: SemanticControlSizeRole::Control,
            density: None,
        }
    }

    pub fn with_value(mut self, value: impl Into<String>) -> Self {
        self.value = value.into();
        self
    }

    pub fn with_placeholder(mut self, placeholder: impl Into<String>) -> Self {
        self.placeholder = Some(placeholder.into());
        self
    }

    pub fn with_parsed(mut self, parsed: ParsedEmbed) -> Self {
        self.parsed = Some(parsed);
        self
    }

    pub fn with_providers(mut self, providers: Vec<String>) -> Self {
        self.providers = providers;
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn with_error(mut self, error: impl Into<String>) -> Self {
        self.error = Some(error.into());
        self
    }

    pub fn resolved_parse_state(&self) -> (Option<ParsedEmbed>, Option<String>) {
        if self.parsed.is_some() || self.error.is_some() {
            return (self.parsed.clone(), self.error.clone());
        }

        // Empty stays a successful idle field (Svelte `parseEmbed` / `resolveEmbedParseState`).
        if self.value.trim().is_empty() {
            return (None, None);
        }

        let parsed = ParsedEmbed::detect(&self.value);
        let Some(parsed) = parsed else {
            return (None, Some(String::from("Could not parse embed source")));
        };

        if !self.providers.is_empty()
            && !self
                .providers
                .iter()
                .any(|provider| provider == &parsed.provider)
        {
            return (
                None,
                Some(format!("Provider \"{}\" is not allowed", parsed.provider)),
            );
        }

        (Some(parsed), None)
    }

    pub fn with_detected_parse(mut self) -> Self {
        let (parsed, error) = self.resolved_parse_state();
        self.parsed = parsed;
        self.error = error;
        self
    }
}
