//! Picker options, filtering, grouping, and browse states.

use super::status::{ModelConnectionAvailability, ModelConnectionStateCopy};

/// Catalogue posture supplied by the host.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionPickerState {
    #[default]
    Ready,
    Loading,
    Error,
    Empty,
    NoResults,
}

/// PickerShell browse-state spelling for `NoResults`. Kept distinct from
/// [`ModelConnectionPickerState`] because the resolution collapses supplied
/// posture, source count, match count, and query into one shell state.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ModelConnectionPickerShellState {
    #[default]
    Ready,
    Loading,
    Error,
    Empty,
    NoResults,
}

/// One exact connection route. `id` is opaque: it is the only thing a
/// selection ever emits.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ModelConnectionOption {
    pub id: String,
    pub provider_label: String,
    pub route_label: Option<String>,
    pub description: Option<String>,
    pub group: String,
    pub keywords: Vec<String>,
    pub availability: ModelConnectionAvailability,
    pub availability_label: String,
    pub is_disabled: bool,
    pub requires_configuration: bool,
}

impl ModelConnectionOption {
    pub fn new(
        id: impl Into<String>,
        provider_label: impl Into<String>,
        group: impl Into<String>,
    ) -> Self {
        Self {
            id: id.into(),
            provider_label: provider_label.into(),
            route_label: None,
            description: None,
            group: group.into(),
            keywords: Vec::new(),
            availability: ModelConnectionAvailability::Available,
            availability_label: "Available".to_string(),
            is_disabled: false,
            requires_configuration: false,
        }
    }

    pub fn with_route_label(mut self, route_label: impl Into<String>) -> Self {
        self.route_label = Some(route_label.into());
        self
    }

    pub fn with_description(mut self, description: impl Into<String>) -> Self {
        self.description = Some(description.into());
        self
    }

    pub fn with_keywords<I, S>(mut self, keywords: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.keywords = keywords.into_iter().map(Into::into).collect();
        self
    }

    pub fn with_availability(
        mut self,
        availability: ModelConnectionAvailability,
        availability_label: impl Into<String>,
    ) -> Self {
        self.availability = availability;
        self.availability_label = availability_label.into();
        self
    }

    pub fn with_disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn with_requires_configuration(mut self, requires_configuration: bool) -> Self {
        self.requires_configuration = requires_configuration;
        self
    }
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ModelConnectionOptionGroup {
    pub group: String,
    pub options: Vec<ModelConnectionOption>,
}

fn case_fold(value: &str) -> String {
    value.to_lowercase()
}

fn option_matches_query(option: &ModelConnectionOption, folded_query: &str) -> bool {
    if folded_query.is_empty() {
        return true;
    }

    if case_fold(&option.provider_label).contains(folded_query)
        || case_fold(option.route_label.as_deref().unwrap_or("")).contains(folded_query)
        || case_fold(option.description.as_deref().unwrap_or("")).contains(folded_query)
        || case_fold(&option.group).contains(folded_query)
    {
        return true;
    }

    option
        .keywords
        .iter()
        .any(|keyword| case_fold(keyword).contains(folded_query))
}

/// Case-folded filter across provider, route, description, group, and
/// keywords. Retains host source order — ranking belongs to the host.
pub fn filter_model_connection_options(
    options: &[ModelConnectionOption],
    query: &str,
) -> Vec<ModelConnectionOption> {
    let folded = case_fold(query.trim());
    if folded.is_empty() {
        return options.to_vec();
    }
    options
        .iter()
        .filter(|option| option_matches_query(option, &folded))
        .cloned()
        .collect()
}

/// Group filtered options while retaining first-seen group order and source
/// order within each group.
pub fn group_model_connection_options(
    options: &[ModelConnectionOption],
) -> Vec<ModelConnectionOptionGroup> {
    let mut groups: Vec<ModelConnectionOptionGroup> = Vec::new();

    for option in options {
        match groups.iter_mut().find(|entry| entry.group == option.group) {
            Some(entry) => entry.options.push(option.clone()),
            None => groups.push(ModelConnectionOptionGroup {
                group: option.group.clone(),
                options: vec![option.clone()],
            }),
        }
    }

    groups
}

pub fn model_connection_option_selectable(option: &ModelConnectionOption) -> bool {
    !option.is_disabled && option.availability == ModelConnectionAvailability::Available
}

pub fn resolve_model_connection_picker_shell_state(
    state: ModelConnectionPickerState,
    source_count: usize,
    match_count: usize,
    query: &str,
) -> ModelConnectionPickerShellState {
    match state {
        ModelConnectionPickerState::Loading => return ModelConnectionPickerShellState::Loading,
        ModelConnectionPickerState::Error => return ModelConnectionPickerShellState::Error,
        _ => {}
    }
    if state == ModelConnectionPickerState::Empty || source_count == 0 {
        return ModelConnectionPickerShellState::Empty;
    }
    if state == ModelConnectionPickerState::NoResults
        || (!query.trim().is_empty() && match_count == 0)
    {
        return ModelConnectionPickerShellState::NoResults;
    }
    ModelConnectionPickerShellState::Ready
}

pub fn model_connection_picker_result_announcement(match_count: usize, query: &str) -> String {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return if match_count == 1 {
            "1 connection".to_string()
        } else {
            format!("{match_count} connections")
        };
    }
    if match_count == 0 {
        return format!("No connections match \u{201c}{trimmed}\u{201d}");
    }
    if match_count == 1 {
        format!("1 connection matches \u{201c}{trimmed}\u{201d}")
    } else {
        format!("{match_count} connections match \u{201c}{trimmed}\u{201d}")
    }
}

pub fn model_connection_picker_state_copy(
    state: ModelConnectionPickerShellState,
    query: &str,
) -> ModelConnectionStateCopy {
    let copy = |title: &str, message: String| ModelConnectionStateCopy {
        title: title.to_string(),
        message,
    };

    match state {
        ModelConnectionPickerShellState::Loading => copy(
            "Loading connections",
            "Checking the available connection routes.".to_string(),
        ),
        ModelConnectionPickerShellState::Error => copy(
            "Could not load connections",
            "Try again from the host application.".to_string(),
        ),
        ModelConnectionPickerShellState::Empty => copy(
            "No connections available",
            "Add or detect a supported connection route first.".to_string(),
        ),
        ModelConnectionPickerShellState::NoResults => {
            let trimmed = query.trim();
            copy(
                "No matching connections",
                if trimmed.is_empty() {
                    "Try a different search.".to_string()
                } else {
                    format!("No connections match \u{201c}{trimmed}\u{201d}.")
                },
            )
        }
        ModelConnectionPickerShellState::Ready => copy("Choose a connection", String::new()),
    }
}
