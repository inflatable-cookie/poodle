//! Shared badges and labels for availability and readiness.

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionBadgeTone {
    #[default]
    Neutral,
    Info,
    Success,
    Warning,
    Danger,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ModelConnectionBadge {
    pub label: String,
    pub tone: ModelConnectionBadgeTone,
}

impl ModelConnectionBadge {
    pub fn new(label: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            tone: ModelConnectionBadgeTone::Neutral,
        }
    }

    pub fn with_tone(mut self, tone: ModelConnectionBadgeTone) -> Self {
        self.tone = tone;
        self
    }
}

/// Host-supplied classification. Poodle groups and disables by it; it never
/// probes, detects, or derives it.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionAvailability {
    #[default]
    Available,
    Checking,
    Unavailable,
    Unsupported,
}

/// Display posture of one configured connection. Poodle never derives it.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionReadiness {
    Ready,
    Checking,
    Attention,
    Unavailable,
    #[default]
    Unknown,
    Error,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionStatusTone {
    #[default]
    Neutral,
    Success,
    Warning,
    Danger,
    Info,
}

/// Title plus supporting message for a non-ready posture. `message` is empty
/// for the ready posture, exactly as the web owner returns it.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ModelConnectionStateCopy {
    pub title: String,
    pub message: String,
}

pub fn model_connection_availability_tone(
    availability: ModelConnectionAvailability,
) -> ModelConnectionStatusTone {
    match availability {
        ModelConnectionAvailability::Available => ModelConnectionStatusTone::Success,
        ModelConnectionAvailability::Checking => ModelConnectionStatusTone::Info,
        ModelConnectionAvailability::Unavailable => ModelConnectionStatusTone::Warning,
        ModelConnectionAvailability::Unsupported => ModelConnectionStatusTone::Neutral,
    }
}

/// The compact label the picker shows. The host's own `availability_label`
/// stays the full reason and reaches assistive technology unchanged.
pub fn model_connection_availability_label(
    availability: ModelConnectionAvailability,
) -> &'static str {
    match availability {
        ModelConnectionAvailability::Available => "Available",
        ModelConnectionAvailability::Checking => "Checking",
        ModelConnectionAvailability::Unavailable => "Unavailable",
        ModelConnectionAvailability::Unsupported => "Unsupported",
    }
}

pub fn model_connection_readiness_tone(
    readiness: ModelConnectionReadiness,
) -> ModelConnectionStatusTone {
    match readiness {
        ModelConnectionReadiness::Ready => ModelConnectionStatusTone::Success,
        ModelConnectionReadiness::Checking => ModelConnectionStatusTone::Info,
        ModelConnectionReadiness::Attention => ModelConnectionStatusTone::Warning,
        ModelConnectionReadiness::Unavailable => ModelConnectionStatusTone::Warning,
        ModelConnectionReadiness::Unknown => ModelConnectionStatusTone::Neutral,
        ModelConnectionReadiness::Error => ModelConnectionStatusTone::Danger,
    }
}

/// The card's contextual status label: a ready connection shows its supplied
/// access summary, every other readiness shows its readiness label.
pub fn model_connection_card_status_label<'a>(
    readiness: ModelConnectionReadiness,
    access_summary: Option<&'a str>,
    readiness_label: &'a str,
) -> &'a str {
    match (readiness, access_summary) {
        (ModelConnectionReadiness::Ready, Some(summary)) if !summary.is_empty() => summary,
        _ => readiness_label,
    }
}
