use super::*;

fn options() -> Vec<ModelConnectionOption> {
    model_connection_picker_fixtures()
}

/// The `codex-app` route made available, so the direct-add path has a
/// route that does not require configuration. Same override as the TS
/// owner's `directOptions`.
fn direct_options() -> Vec<ModelConnectionOption> {
    options()
        .into_iter()
        .map(|option| {
            if option.id == "codex-app" {
                option
                    .with_availability(ModelConnectionAvailability::Available, "Available")
                    .with_disabled(false)
            } else {
                option
            }
        })
        .collect()
}

fn ids(options: &[ModelConnectionOption]) -> Vec<&str> {
    options.iter().map(|option| option.id.as_str()).collect()
}

fn setup() -> ModelConnectionSetupContext {
    ModelConnectionSetupContext {
        stage: ModelConnectionSetupStage::Choose,
        value: None,
        query: String::new(),
        options: options(),
        can_submit: false,
        is_pending: false,
    }
}

// ── filter_model_connection_options ──

#[test]
fn filter_retains_source_order_across_every_searchable_field() {
    let filtered = filter_model_connection_options(&options(), "LOCAL");
    assert_eq!(
        ids(&filtered),
        ["codex-app", "ollama-local", "lmstudio-local"]
    );
}

#[test]
fn filter_with_an_empty_query_returns_the_full_source_order() {
    let all = options();
    let filtered = filter_model_connection_options(&all, "  ");
    assert_eq!(ids(&filtered), ids(&all));
}

#[test]
fn filter_case_folds_keywords_without_reshuffling_groups() {
    let filtered = filter_model_connection_options(&options(), "responses");
    assert_eq!(ids(&filtered), ["openai-responses"]);
    assert_eq!(
        group_model_connection_options(&filtered)
            .iter()
            .map(|group| group.group.as_str())
            .collect::<Vec<_>>(),
        ["Hosted"]
    );
}

// ── group_model_connection_options ──

#[test]
fn grouping_preserves_first_seen_group_order() {
    assert_eq!(
        group_model_connection_options(&options())
            .iter()
            .map(|group| group.group.as_str())
            .collect::<Vec<_>>(),
        ["Hosted", "Installed", "Local runtime"]
    );
}

// ── model_connection_option_selectable ──

#[test]
fn only_available_non_disabled_options_are_selectable() {
    let options = options();
    let by_id = |id: &str| {
        options
            .iter()
            .find(|option| option.id == id)
            .expect("fixture option")
            .clone()
    };
    assert!(model_connection_option_selectable(&by_id(
        "openai-responses"
    )));
    assert!(!model_connection_option_selectable(&by_id("codex-app")));
    assert!(!model_connection_option_selectable(&by_id(
        "lmstudio-local"
    )));
    assert!(!model_connection_option_selectable(&by_id("vendor-legacy")));
}

// ── resolve_model_connection_picker_shell_state ──

#[test]
fn shell_state_maps_postures_and_derived_empty_or_no_results() {
    use ModelConnectionPickerShellState as Shell;
    use ModelConnectionPickerState as State;

    assert_eq!(
        resolve_model_connection_picker_shell_state(State::Loading, 3, 0, ""),
        Shell::Loading
    );
    assert_eq!(
        resolve_model_connection_picker_shell_state(State::Error, 3, 0, ""),
        Shell::Error
    );
    assert_eq!(
        resolve_model_connection_picker_shell_state(State::Ready, 0, 0, ""),
        Shell::Empty
    );
    assert_eq!(
        resolve_model_connection_picker_shell_state(State::Empty, 4, 4, ""),
        Shell::Empty
    );
    assert_eq!(
        resolve_model_connection_picker_shell_state(State::Ready, 4, 0, "zzz"),
        Shell::NoResults
    );
    assert_eq!(
        resolve_model_connection_picker_shell_state(State::NoResults, 4, 0, ""),
        Shell::NoResults
    );
    assert_eq!(
        resolve_model_connection_picker_shell_state(State::Ready, 4, 2, "open"),
        Shell::Ready
    );
}

// ── model_connection_picker_result_announcement ──

#[test]
fn result_announcement_names_match_counts() {
    assert!(model_connection_picker_result_announcement(0, "zzz").contains("No connections"));
    assert!(model_connection_picker_result_announcement(1, "a").contains("1 connection matches"));
    assert_eq!(
        model_connection_picker_result_announcement(3, ""),
        "3 connections"
    );
    assert_eq!(
        model_connection_picker_result_announcement(1, ""),
        "1 connection"
    );
}

// ── model_connection_picker_state_copy ──

#[test]
fn state_copy_names_every_non_ready_posture() {
    use ModelConnectionPickerShellState as Shell;

    assert_eq!(
        model_connection_picker_state_copy(Shell::Loading, "").title,
        "Loading connections"
    );
    assert_eq!(
        model_connection_picker_state_copy(Shell::Error, "").title,
        "Could not load connections"
    );
    assert_eq!(
        model_connection_picker_state_copy(Shell::Empty, "").title,
        "No connections available"
    );
    assert_eq!(
        model_connection_picker_state_copy(Shell::NoResults, "local"),
        ModelConnectionStateCopy {
            title: "No matching connections".to_string(),
            message: "No connections match \u{201c}local\u{201d}.".to_string(),
        }
    );
}

// ── model_connection_setup_transition ──

#[test]
fn continue_requires_a_selectable_exact_id() {
    assert!(!model_connection_setup_can_continue(&setup()));
    assert!(!model_connection_setup_can_continue(
        &ModelConnectionSetupContext {
            value: Some("codex-app".to_string()),
            ..setup()
        }
    ));
    assert!(model_connection_setup_can_continue(
        &ModelConnectionSetupContext {
            value: Some("openai-responses".to_string()),
            ..setup()
        }
    ));

    let blocked = model_connection_setup_transition(setup(), ModelConnectionSetupEvent::Continue);
    assert!(blocked.effects.is_empty());

    let ok = model_connection_setup_transition(
        ModelConnectionSetupContext {
            value: Some("openai-responses".to_string()),
            ..setup()
        },
        ModelConnectionSetupEvent::Continue,
    );
    assert_eq!(ok.context.stage, ModelConnectionSetupStage::Configure);
    assert_eq!(
        ok.effects,
        [ModelConnectionSetupEffect::EmitStageChange {
            stage: ModelConnectionSetupStage::Configure
        }]
    );
}

#[test]
fn submit_requires_configure_can_submit_and_an_exact_id() {
    let denied_context = ModelConnectionSetupContext {
        stage: ModelConnectionSetupStage::Configure,
        value: Some("openai-responses".to_string()),
        can_submit: false,
        ..setup()
    };
    assert!(!model_connection_setup_can_submit(&denied_context));
    assert!(
        model_connection_setup_transition(denied_context, ModelConnectionSetupEvent::Submit)
            .effects
            .is_empty()
    );

    let accepted = model_connection_setup_transition(
        ModelConnectionSetupContext {
            stage: ModelConnectionSetupStage::Configure,
            value: Some("openai-responses".to_string()),
            can_submit: true,
            ..setup()
        },
        ModelConnectionSetupEvent::Submit,
    );
    assert_eq!(
        accepted.effects,
        [ModelConnectionSetupEffect::EmitSubmit {
            id: "openai-responses".to_string()
        }]
    );
}

#[test]
fn direct_routes_submit_from_choose_without_entering_configure() {
    let context = ModelConnectionSetupContext {
        value: Some("codex-app".to_string()),
        options: direct_options(),
        can_submit: true,
        ..setup()
    };

    assert!(model_connection_setup_can_continue(&context));
    assert!(model_connection_setup_can_submit(&context));

    let result =
        model_connection_setup_transition(context.clone(), ModelConnectionSetupEvent::Submit);
    assert_eq!(result.context, context, "submitting changes no state");
    assert_eq!(
        result.effects,
        [ModelConnectionSetupEffect::EmitSubmit {
            id: "codex-app".to_string()
        }],
        "no stage change is emitted for a direct route"
    );
}

#[test]
fn pending_guards_workflow_events() {
    let pending = ModelConnectionSetupContext {
        stage: ModelConnectionSetupStage::Configure,
        value: Some("openai-responses".to_string()),
        can_submit: true,
        is_pending: true,
        ..setup()
    };
    for event in [
        ModelConnectionSetupEvent::Submit,
        ModelConnectionSetupEvent::Back,
        ModelConnectionSetupEvent::Cancel,
        ModelConnectionSetupEvent::Select {
            id: "anthropic-messages".to_string(),
        },
        ModelConnectionSetupEvent::SetQuery {
            query: "o".to_string(),
        },
    ] {
        assert!(
            model_connection_setup_transition(pending.clone(), event.clone())
                .effects
                .is_empty(),
            "pending blocks {event:?}"
        );
    }
}

#[test]
fn back_returns_to_choose_without_clearing_selection() {
    let result = model_connection_setup_transition(
        ModelConnectionSetupContext {
            stage: ModelConnectionSetupStage::Configure,
            value: Some("openai-responses".to_string()),
            ..setup()
        },
        ModelConnectionSetupEvent::Back,
    );
    assert_eq!(result.context.stage, ModelConnectionSetupStage::Choose);
    assert_eq!(result.context.value.as_deref(), Some("openai-responses"));
    assert_eq!(
        result.effects,
        [ModelConnectionSetupEffect::EmitStageChange {
            stage: ModelConnectionSetupStage::Choose
        }]
    );
}

#[test]
fn select_emits_exact_opaque_ids_only_for_selectable_options() {
    let accepted = model_connection_setup_transition(
        setup(),
        ModelConnectionSetupEvent::Select {
            id: "openai-responses".to_string(),
        },
    );
    assert_eq!(
        accepted.effects,
        [ModelConnectionSetupEffect::EmitValueChange {
            id: "openai-responses".to_string()
        }]
    );

    let rejected = model_connection_setup_transition(
        setup(),
        ModelConnectionSetupEvent::Select {
            id: "vendor-legacy".to_string(),
        },
    );
    assert!(rejected.effects.is_empty());
}

#[test]
fn reselecting_the_current_value_emits_nothing() {
    let result = model_connection_setup_transition(
        ModelConnectionSetupContext {
            value: Some("openai-responses".to_string()),
            ..setup()
        },
        ModelConnectionSetupEvent::Select {
            id: "openai-responses".to_string(),
        },
    );
    assert!(result.effects.is_empty());
}

#[test]
fn the_selected_summary_repeats_supplied_labels_only() {
    let context = ModelConnectionSetupContext {
        value: Some("openai-responses".to_string()),
        ..setup()
    };
    let option = model_connection_setup_selected_option(&context).cloned();
    assert_eq!(
        model_connection_selected_summary(option.as_ref()),
        Some(ModelConnectionSelectedSummary {
            id: "openai-responses".to_string(),
            title: "OpenAI".to_string(),
            provider_label: "OpenAI".to_string(),
            route_label: Some("Responses API".to_string()),
        })
    );
    assert_eq!(model_connection_selected_summary(None), None);
}

// ── catalogue order and visibility ──

#[test]
fn shown_and_hidden_partitions_ignore_hidden_order_meaning() {
    let items = model_catalogue_fixtures();
    assert_eq!(
        shown_model_catalogue_items(&items)
            .iter()
            .map(|item| item.id.clone())
            .collect::<Vec<_>>(),
        ["model-alpha", "model-beta", "model-gamma", "model-dup-a"]
    );
    assert_eq!(
        hidden_model_catalogue_items(&items)
            .iter()
            .map(|item| item.id.clone())
            .collect::<Vec<_>>(),
        ["model-dup-b", "model-hidden"]
    );
}

#[test]
fn order_requests_emit_the_complete_shown_id_order() {
    let shown = shown_model_catalogue_items(&model_catalogue_fixtures())
        .iter()
        .map(|item| item.id.clone())
        .collect::<Vec<_>>();
    assert_eq!(
        request_model_catalogue_order(&shown, 0, 2),
        Some(vec![
            "model-beta".to_string(),
            "model-gamma".to_string(),
            "model-alpha".to_string(),
            "model-dup-a".to_string(),
        ])
    );
    assert_eq!(request_model_catalogue_order(&shown, 0, 0), None);
    assert_eq!(request_model_catalogue_order(&shown, 0, 9), None);
}

#[test]
fn visibility_requests_only_carry_id_and_visible() {
    assert_eq!(
        request_model_catalogue_visibility("model-alpha", ModelCatalogueVisibilityAction::Hide),
        ModelCatalogueVisibilityChange {
            id: "model-alpha".to_string(),
            visible: false,
        }
    );
}

#[test]
fn focus_after_hide_follows_next_previous_or_hidden_section() {
    let ids = |list: [&str; 3]| list.map(str::to_string).to_vec();
    assert_eq!(
        model_catalogue_focus_after_hide(&ids(["a", "b", "c"]), "b"),
        ModelCatalogueFocusAfterHide::Shown {
            id: "c".to_string()
        }
    );
    assert_eq!(
        model_catalogue_focus_after_hide(&ids(["a", "b", "c"]), "c"),
        ModelCatalogueFocusAfterHide::Shown {
            id: "b".to_string()
        }
    );
    assert_eq!(
        model_catalogue_focus_after_hide(&["a".to_string()], "a"),
        ModelCatalogueFocusAfterHide::HiddenSection
    );
    assert_eq!(
        model_catalogue_focus_after_hide(&["a".to_string()], "zz"),
        ModelCatalogueFocusAfterHide::HiddenSection
    );
}

#[test]
fn announcements_name_the_model_and_outcome() {
    assert_eq!(
        model_catalogue_reorder_announcement("Frontier Alpha", 2, 4),
        "Moved Frontier Alpha to position 2 of 4."
    );
    assert_eq!(
        model_catalogue_visibility_announcement(
            "Archive Delta",
            ModelCatalogueVisibilityAction::Hide
        ),
        "Hid Archive Delta."
    );
    assert_eq!(
        model_catalogue_visibility_announcement(
            "Archive Delta",
            ModelCatalogueVisibilityAction::Restore
        ),
        "Restored Archive Delta."
    );
}

#[test]
fn catalogue_state_copy_keeps_every_posture_distinct() {
    use ModelCatalogueState as State;
    let titles = [
        State::Ready,
        State::Loading,
        State::Unavailable,
        State::Empty,
        State::Error,
        State::SessionNegotiated,
    ]
    .map(|state| model_catalogue_state_copy(state).title);
    let mut unique = titles.to_vec();
    unique.sort();
    unique.dedup();
    assert_eq!(
        unique.len(),
        titles.len(),
        "no posture borrows another's copy"
    );
    assert_eq!(model_catalogue_state_copy(State::Empty).title, "No models");
    assert_eq!(
        model_catalogue_state_copy(State::SessionNegotiated).message,
        "Models for this connection are negotiated after a session starts."
    );
    assert_eq!(model_catalogue_state_copy(State::Ready).message, "");
}

// ── reorder key intents ──

#[test]
fn reorder_key_intent_toggles_grab_and_cancels() {
    assert_eq!(
        model_catalogue_reorder_key_intent(" ", 2, None, 5),
        Some(ModelCatalogueKeyIntent::Grab)
    );
    assert_eq!(
        model_catalogue_reorder_key_intent("Enter", 2, Some(2), 5),
        Some(ModelCatalogueKeyIntent::Drop)
    );
    assert_eq!(
        model_catalogue_reorder_key_intent("Escape", 2, Some(2), 5),
        Some(ModelCatalogueKeyIntent::CancelGrab)
    );
    assert_eq!(
        model_catalogue_reorder_key_intent("Escape", 2, None, 5),
        None
    );
    assert_eq!(model_catalogue_reorder_key_intent("x", 2, None, 5), None);
}

#[test]
fn reorder_key_intent_moves_the_active_row_and_reports_boundaries() {
    assert_eq!(
        model_catalogue_reorder_key_intent("ArrowDown", 1, None, 5),
        Some(ModelCatalogueKeyIntent::Move { from: 1, to: 2 })
    );
    assert_eq!(
        model_catalogue_reorder_key_intent("ArrowUp", 1, Some(3), 5),
        Some(ModelCatalogueKeyIntent::Move { from: 3, to: 2 })
    );
    assert_eq!(
        model_catalogue_reorder_key_intent("ArrowUp", 0, None, 5),
        Some(ModelCatalogueKeyIntent::Boundary)
    );
    assert_eq!(
        model_catalogue_reorder_key_intent("ArrowDown", 4, None, 5),
        Some(ModelCatalogueKeyIntent::Boundary)
    );
}

// ── status tones ──

#[test]
fn tones_map_availability_and_readiness_without_collapsing_dimensions() {
    assert_eq!(
        model_connection_availability_tone(ModelConnectionAvailability::Available),
        ModelConnectionStatusTone::Success
    );
    assert_eq!(
        model_connection_availability_tone(ModelConnectionAvailability::Unsupported),
        ModelConnectionStatusTone::Neutral
    );
    assert_eq!(
        model_connection_readiness_tone(ModelConnectionReadiness::Attention),
        ModelConnectionStatusTone::Warning
    );
    assert_eq!(
        model_connection_readiness_tone(ModelConnectionReadiness::Error),
        ModelConnectionStatusTone::Danger
    );
}

#[test]
fn picker_uses_the_compact_availability_labels() {
    assert_eq!(
        model_connection_availability_label(ModelConnectionAvailability::Available),
        "Available"
    );
    assert_eq!(
        model_connection_availability_label(ModelConnectionAvailability::Checking),
        "Checking"
    );
    assert_eq!(
        model_connection_availability_label(ModelConnectionAvailability::Unavailable),
        "Unavailable"
    );
    assert_eq!(
        model_connection_availability_label(ModelConnectionAvailability::Unsupported),
        "Unsupported"
    );
}

#[test]
fn the_card_status_label_prefers_access_summary_only_when_ready() {
    assert_eq!(
        model_connection_card_status_label(
            ModelConnectionReadiness::Ready,
            Some("API key on file"),
            "Ready"
        ),
        "API key on file"
    );
    assert_eq!(
        model_connection_card_status_label(ModelConnectionReadiness::Ready, None, "Ready"),
        "Ready"
    );
    assert_eq!(
        model_connection_card_status_label(
            ModelConnectionReadiness::Checking,
            Some("API key on file"),
            "Checking install"
        ),
        "Checking install",
        "readiness overrides the access summary once it is not ready"
    );
}
