//! Inert model connection examples shared by tests and native specimens.

use super::catalogue::ModelCatalogueItem;
use super::picker::ModelConnectionOption;
use super::status::{ModelConnectionAvailability, ModelConnectionBadge, ModelConnectionBadgeTone};

/// The picker fixtures the web specimens use, restated for the Rust targets.
/// Inert placeholder routes: no provider registry, no probe, no credential.
pub fn model_connection_picker_fixtures() -> Vec<ModelConnectionOption> {
    vec![
        ModelConnectionOption::new("openai-responses", "OpenAI", "Hosted")
            .with_route_label("Responses API")
            .with_description("Hosted Responses route for chat and tools.")
            .with_keywords(["openai", "responses", "api"])
            .with_requires_configuration(true),
        ModelConnectionOption::new("openai-completions", "OpenAI", "Hosted")
            .with_route_label("Chat Completions")
            .with_description("Legacy chat-completions route.")
            .with_keywords(["openai", "completions"])
            .with_requires_configuration(true),
        ModelConnectionOption::new("anthropic-messages", "Anthropic", "Hosted")
            .with_route_label("Messages API")
            .with_description("Hosted Messages route.")
            .with_keywords(["anthropic", "messages"])
            .with_requires_configuration(true),
        ModelConnectionOption::new("codex-app", "Codex", "Installed")
            .with_route_label("App install")
            .with_description("Installed local harness.")
            .with_keywords(["codex", "local", "harness"])
            .with_availability(ModelConnectionAvailability::Checking, "Checking install")
            .with_disabled(true),
        ModelConnectionOption::new("ollama-local", "Ollama", "Local runtime")
            .with_route_label("Local runtime")
            .with_description("Local OpenAI-compatible endpoint.")
            .with_keywords(["ollama", "local", "endpoint"])
            .with_requires_configuration(true),
        ModelConnectionOption::new("lmstudio-local", "LM Studio", "Local runtime")
            .with_route_label("Local endpoint")
            .with_description("Local OpenAI-compatible server.")
            .with_keywords(["lmstudio", "local"])
            .with_availability(
                ModelConnectionAvailability::Unavailable,
                "Runtime not detected",
            )
            .with_disabled(true)
            .with_requires_configuration(true),
        ModelConnectionOption::new("vendor-legacy", "Legacy Vendor", "Hosted")
            .with_route_label("SDK v1")
            .with_description("Unsupported on this machine.")
            .with_keywords(["legacy"])
            .with_availability(
                ModelConnectionAvailability::Unsupported,
                "Unsupported on this platform",
            )
            .with_disabled(true)
            .with_requires_configuration(true),
    ]
}

/// The catalogue fixtures the web specimens use, restated for the Rust
/// targets. Two rows deliberately share a label: identity is the opaque id.
pub fn model_catalogue_fixtures() -> Vec<ModelCatalogueItem> {
    vec![
        ModelCatalogueItem::new("model-alpha", "Frontier Alpha")
            .with_provider_label("OpenAI")
            .with_badge(
                ModelConnectionBadge::new("Default").with_tone(ModelConnectionBadgeTone::Info),
            ),
        ModelCatalogueItem::new("model-beta", "Frontier Beta").with_provider_label("OpenAI"),
        ModelCatalogueItem::new("model-gamma", "Gateway Gamma")
            .with_provider_label("Anthropic")
            .with_description("Mixed gateway entry.")
            .with_badge(ModelConnectionBadge::new("Gateway")),
        ModelCatalogueItem::new("model-dup-a", "Shared Label").with_provider_label("OpenAI"),
        ModelCatalogueItem::new("model-dup-b", "Shared Label")
            .with_provider_label("Anthropic")
            .with_visible(false),
        ModelCatalogueItem::new("model-hidden", "Archive Delta")
            .with_description("Recoverable hidden model.")
            .with_visible(false),
    ]
}
