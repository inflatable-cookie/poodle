use poodle_tokens::semantic;

use poodle_specs::{
    AccordionItemSpec, AccordionSelectionMode, AccordionSelectionValue, AccordionSpec, BadgeSpec,
    BadgeVariant, BoxSpec, ButtonSpec, ButtonVariant, CalendarMode, CalendarSpec, CheckState,
    CheckboxSpec, ChoiceOption, CollapsibleSpec, ControlDensity, ControlSize, DatePickerSpec,
    DateRangePickerSpec, DateRangeValue, DateTimePickerSpec, DateTimeRangePickerSpec,
    DateTimeRangeValue, DateTimeValue, DialogKind, DialogSpec, FieldSpec, FormActionAlign,
    FormActionDangerItem, FormActionsSpec, GridSpec, IconButtonSpec, MenuEntry, MenubarEntry,
    MenubarSpec, NavigationMenuEntry, NavigationMenuSpec, Orientation, OverlayPlacement,
    ProgressSpec, RadioGroupSpec, ScrollShellSpec, SegmentedControlOption, SegmentedControlSpec,
    SelectSpec, SeparatorSpec, SliderSpec, SpaceScale, StackSpec, StatusIndicatorSpec, StatusTone,
    SurfaceSpec, SurfaceTone, TabActivationMode, TabDefinition, TabStripItem, TabStripSpec,
    TabsSpec, TextInputSpec, TimeInputSpec, TooltipSpec, ValidationState,
};

#[test]
fn box_defaults_stay_neutral() {
    let spec = BoxSpec::default();
    assert_eq!(spec.resolved_padding().horizontal, None);
    assert_eq!(spec.resolved_padding().vertical, None);
}

#[test]
fn stack_gap_uses_the_same_scale_in_both_directions() {
    let spec = StackSpec::default();
    assert_eq!(spec.resolved_gap(), Some(semantic::SPACE_PANEL_Y));

    for (gap, expected) in [
        (SpaceScale::None, None),
        (SpaceScale::Sm, Some(semantic::SPACE_INLINE_SM)),
        (SpaceScale::Md, Some(semantic::SPACE_PANEL_Y)),
        (SpaceScale::Lg, Some(semantic::SPACE_PANEL_X)),
    ] {
        for direction in [
            poodle_specs::StackDirection::Row,
            poodle_specs::StackDirection::Column,
        ] {
            assert_eq!(
                StackSpec::new()
                    .with_gap(gap)
                    .with_direction(direction)
                    .resolved_gap(),
                expected,
                "{direction:?} {gap:?}",
            );
        }
    }
}

#[test]
fn grid_defaults_match_single_track_baseline() {
    let spec = GridSpec::default();
    assert_eq!(spec.columns.as_str(), "1fr");
    // Contract §8 Grid SpaceScale: gap `md` → `space-panel-y`, single value
    // on both axes (CSS `gap` is one value).
    assert_eq!(spec.resolved_column_gap(), Some(semantic::SPACE_PANEL_Y));
    assert_eq!(spec.resolved_row_gap(), Some(semantic::SPACE_PANEL_Y));
}

#[test]
fn elevated_surface_uses_elevated_background() {
    let spec = SurfaceSpec::new().with_tone(SurfaceTone::Elevated);
    assert_eq!(
        spec.resolved_background_token(),
        semantic::COLOR_BACKGROUND_ELEVATED
    );
}

#[test]
fn separator_uses_default_border_width() {
    let spec = SeparatorSpec::default();
    assert_eq!(spec.resolved_stroke_width(), semantic::BORDER_WIDTH_DEFAULT);
}

#[test]
fn scroll_shell_padding_is_uniform_and_focus_uses_focus_tokens() {
    let spec = ScrollShellSpec {
        is_focusable: true,
        ..ScrollShellSpec::new()
    };
    for (padding, expected) in [
        (SpaceScale::None, None),
        (SpaceScale::Sm, Some(semantic::SPACE_INLINE_SM)),
        (SpaceScale::Md, Some(semantic::SPACE_PANEL_Y)),
    ] {
        let inset = spec.clone().with_padding(padding).resolved_padding();
        assert_eq!(inset.horizontal, expected, "{padding:?} horizontal");
        assert_eq!(inset.vertical, expected, "{padding:?} vertical");
    }
    assert_eq!(
        spec.focus_ring_color_token(),
        semantic::COLOR_ACCENT_FOCUS_RING
    );
    assert_eq!(spec.focus_ring_width_token(), semantic::BORDER_WIDTH_FOCUS);
}

#[test]
fn primary_button_uses_accent_while_loading() {
    let spec = ButtonSpec::new()
        .with_variant(ButtonVariant::Primary)
        .with_size(ControlSize::Lg)
        .with_label("Publish")
        .with_loading(true);

    assert_eq!(spec.resolved_fill_token(), semantic::COLOR_ACCENT_BASE);
    assert_eq!(spec.resolved_text_token(), semantic::COLOR_ACCENT_ON);
    // Contract: icons in buttons always render at size="sm"
    assert_eq!(spec.icon_size_token(), semantic::SIZE_ICON_SM);
}

#[test]
fn icon_button_preserves_default_and_controlled_pressed_state() {
    let spec = IconButtonSpec::new()
        .with_variant(ButtonVariant::Ghost)
        .with_icon("close")
        .with_aria_label("Close panel")
        .with_pressed(true);

    assert!(spec.is_toggle_mode());
    assert!(spec.current_pressed());
    assert_eq!(spec.control_height_token(), semantic::SIZE_CONTROL_HEIGHT);
    assert_eq!(
        IconButtonSpec::new().tooltip_placement,
        OverlayPlacement::Top
    );
    let seeded = IconButtonSpec {
        default_pressed: Some(true),
        ..IconButtonSpec::new()
    };
    assert!(seeded.is_toggle_mode());
    assert!(seeded.current_pressed());
    let controlled = seeded.with_pressed(false);
    assert!(!controlled.current_pressed());
}

#[test]
fn field_relationships_prefer_invalid_message_over_pending() {
    let spec = FieldSpec::new("project-title", "Project title")
        .with_description("Used in review notes.")
        .with_error("Title is required.")
        .with_pending_message("Validating title.")
        .with_validation_state(ValidationState::Invalid);

    assert_eq!(
        spec.description_id().as_deref(),
        Some("project-title-description")
    );
    assert_eq!(spec.error_id().as_deref(), Some("project-title-error"));
    assert_eq!(spec.message_id().as_deref(), Some("project-title-error"));
    assert_eq!(
        spec.described_by().as_deref(),
        Some("project-title-description project-title-error")
    );
}

#[test]
fn text_input_combines_description_and_invalid_message() {
    let spec = TextInputSpec {
        error_message_id: Some("project-title-error".into()),
        ..TextInputSpec::new()
            .with_default_value("Aura mix review")
            .with_description_id("project-title-description")
            .with_validation_state(ValidationState::Invalid)
    };

    assert_eq!(spec.current_value(), "Aura mix review");
    assert_eq!(
        spec.described_by().as_deref(),
        Some("project-title-description project-title-error")
    );
    assert_eq!(spec.border_token(), semantic::COLOR_STATUS_DANGER);
}

#[test]
fn text_input_pending_uses_accent_border() {
    let spec = TextInputSpec::new()
        .with_rows(4)
        .with_validation_state(ValidationState::Pending);

    assert_eq!(spec.rows, Some(4));
    assert_eq!(spec.border_token(), semantic::COLOR_ACCENT_LINE);
}

#[test]
fn form_actions_default_to_end_alignment() {
    let spec = FormActionsSpec::new();

    assert_eq!(spec.align, FormActionAlign::End);
    assert_eq!(spec.action_gap_token(), semantic::SPACE_INLINE_MD);
    assert_eq!(spec.stack_separation_token(), semantic::SPACE_STACK_SM);
    assert_eq!(spec.border_token(), semantic::COLOR_BORDER_SUBTLE);
}

#[test]
fn form_actions_danger_items_model() {
    // Default: no overflow danger menu.
    let spec = FormActionsSpec::new();
    assert!(spec.danger_items.is_empty());
    assert!(!spec.has_danger_menu());

    // Additive danger items with optional explicit values.
    let spec = FormActionsSpec::new()
        .with_danger_item(FormActionDangerItem::new("Delete account"))
        .with_danger_item(FormActionDangerItem {
            value: Some("archive".into()),
            disabled: true,
            ..FormActionDangerItem::new("Archive")
        });
    assert!(spec.has_danger_menu());
    assert_eq!(spec.danger_items.len(), 2);
    assert_eq!(spec.danger_items[0].value, None);
    assert!(!spec.danger_items[0].disabled);
    // Second item keeps its explicit value and disabled flag.
    assert_eq!(spec.danger_items[1].value.as_deref(), Some("archive"));
    assert!(spec.danger_items[1].disabled);
    assert_eq!(spec.gap_rem(ControlDensity::Default), None);
    assert_eq!(spec.gap_rem(ControlDensity::Compact), Some(0.5));
    assert_eq!(spec.gap_rem(ControlDensity::Comfortable), Some(0.875));
}

#[test]
fn checkbox_mixed_state_overrides_checked_state() {
    let spec = CheckboxSpec::new()
        .with_checked(true)
        .with_mixed(true)
        .with_label("Select all");

    assert_eq!(spec.current_state(), CheckState::Mixed);
    assert_eq!(spec.indicator_fill_token(), semantic::COLOR_ACCENT_BASE);
}

#[test]
fn radio_group_selects_default_option() {
    let options = vec![
        ChoiceOption::new("single", "Single"),
        ChoiceOption::new("multiple", "Multiple"),
    ];
    let spec = RadioGroupSpec {
        default_value: Some("multiple".into()),
        ..RadioGroupSpec::new(options)
    };

    assert_eq!(spec.current_value(), Some("multiple"));
    assert_eq!(spec.option_gap_token(), semantic::SPACE_STACK_SM);
}

#[test]
fn select_prefers_selected_label_over_placeholder() {
    let spec = SelectSpec::new(vec![
        ChoiceOption::new("light", "Light"),
        ChoiceOption::new("dark", "Dark"),
    ])
    .with_placeholder("Pick theme")
    .with_value("dark")
    .with_open(true);

    assert_eq!(spec.trigger_text(), Some("Dark"));
    assert!(spec.current_open());
    assert_eq!(
        spec.overlay_fill_token(),
        semantic::COLOR_BACKGROUND_ELEVATED
    );
}

#[test]
fn segmented_control_uses_selected_fill() {
    let spec = SegmentedControlSpec::new(
        "contract-test",
        vec![
            SegmentedControlOption::new("grid", "Grid"),
            SegmentedControlOption::new("list", "List"),
        ],
    )
    .with_default_value("grid");

    assert_eq!(spec.current_value(), Some("grid"));
    assert_eq!(spec.selected_fill_token(), semantic::COLOR_ACCENT_BASE);
}

#[test]
fn slider_uses_accent_fill_within_bounds() {
    let spec = SliderSpec {
        orientation: Orientation::Horizontal,
        ..SliderSpec::new(75.0).with_bounds(0.0, 100.0)
    };

    assert_eq!(spec.clamped_value(), 75.0);
    assert_eq!(spec.range_fill_token(), semantic::COLOR_ACCENT_BASE);
}

#[test]
fn progress_reports_none_when_indeterminate() {
    let spec = ProgressSpec::new()
        .with_value(40.0)
        .with_indeterminate(true);

    assert_eq!(spec.normalized_progress(), None);
    assert_eq!(spec.indicator_fill_token(), semantic::COLOR_ACCENT_LINE);
}

#[test]
fn badge_and_status_indicator_resolve_tokens() {
    let badge = BadgeSpec {
        variant: BadgeVariant::Muted,
        ..BadgeSpec::new()
    };
    let status = StatusIndicatorSpec::new().with_status(StatusTone::Warning);

    assert_eq!(badge.fill_token(), semantic::COLOR_BACKGROUND_SURFACE);
    assert_eq!(status.status_color_token(), semantic::COLOR_STATUS_WARNING);
}

#[test]
fn calendar_and_date_picker_prefer_controlled_values() {
    let calendar = CalendarSpec {
        default_value: Some("2026-03-12".into()),
        ..CalendarSpec::new()
    };
    assert_eq!(calendar.current_value(), Some("2026-03-12"));

    let calendar = calendar.with_value("2026-04-07");
    assert_eq!(calendar.current_value(), Some("2026-04-07"));
    assert_eq!(calendar.effective_visible_month(), Some("2026-04-07"));
    assert_eq!(
        calendar
            .with_visible_month("2026-05")
            .effective_visible_month(),
        Some("2026-05")
    );

    let picker = DatePickerSpec {
        default_value: Some("2026-03-12".into()),
        default_open: true,
        ..DatePickerSpec::new()
    };
    assert_eq!(picker.current_value(), Some("2026-03-12"));
    assert!(picker.current_open());

    let picker = DatePickerSpec {
        value: Some("2026-04-07".into()),
        open: Some(false),
        ..picker
    };
    assert_eq!(picker.current_value(), Some("2026-04-07"));
    assert!(!picker.current_open());
}

#[test]
fn range_calendar_and_picker_prefer_controlled_values() {
    let initial = DateRangeValue::new(Some("2026-03-12".into()), Some("2026-03-18".into()));
    let selected = DateRangeValue::new(Some("2026-04-07".into()), Some("2026-04-12".into()));
    let calendar = CalendarSpec::new()
        .with_mode(CalendarMode::Range)
        .with_default_range_value(initial.clone());
    assert_eq!(calendar.current_range_value(), &initial);

    let calendar = CalendarSpec {
        range_value: Some(selected.clone()),
        ..calendar
    };
    assert_eq!(calendar.current_range_value(), &selected);

    let picker = DateRangePickerSpec {
        default_open: true,
        ..DateRangePickerSpec::new().with_default_value(initial.clone())
    };
    assert_eq!(picker.current_value(), &initial);
    assert!(picker.current_open());

    let picker = DateRangePickerSpec {
        value: Some(selected.clone()),
        ..picker.with_open(false)
    };
    assert_eq!(picker.current_value(), &selected);
    assert!(!picker.current_open());
}

#[test]
fn time_and_date_time_inputs_prefer_controlled_values() {
    let time = TimeInputSpec::new().with_default_value("09:30");
    assert_eq!(time.current_value(), Some("09:30"));
    assert_eq!(
        TimeInputSpec {
            value: Some("10:30".into()),
            ..time
        }
        .current_value(),
        Some("10:30")
    );

    let initial = DateTimeValue::new(Some("2026-03-12".into()), Some("09:30".into()));
    let selected = DateTimeValue::new(Some("2026-03-13".into()), Some("10:30".into()));
    let end = DateTimeValue::new(Some("2026-03-14".into()), Some("18:00".into()));

    let picker = DateTimePickerSpec {
        default_open: true,
        ..DateTimePickerSpec::new().with_default_value(initial.clone())
    };
    assert_eq!(picker.current_value(), &initial);
    assert!(picker.current_open());
    let picker = DateTimePickerSpec {
        value: Some(selected.clone()),
        open: Some(false),
        ..picker
    };
    assert_eq!(picker.current_value(), &selected);
    assert!(!picker.current_open());

    let initial_range = DateTimeRangeValue::new(initial, end.clone());
    let selected_range = DateTimeRangeValue::new(selected, end);
    let range_picker = DateTimeRangePickerSpec {
        default_open: true,
        ..DateTimeRangePickerSpec::new().with_default_value(initial_range.clone())
    };
    assert_eq!(range_picker.current_value(), &initial_range);
    assert!(range_picker.current_open());
    let range_picker = DateTimeRangePickerSpec {
        value: Some(selected_range.clone()),
        open: Some(false),
        ..range_picker
    };
    assert_eq!(range_picker.current_value(), &selected_range);
    assert!(!range_picker.current_open());
}

#[test]
fn accordion_and_collapsible_surface_disclosure_state() {
    let accordion = AccordionSpec {
        default_value: Some(AccordionSelectionValue::Multiple(vec![
            String::from("filters"),
            String::from("reference"),
        ])),
        ..AccordionSpec::new(vec![
            AccordionItemSpec::new("filters", "Filters"),
            AccordionItemSpec::new("reference", "Reference"),
        ])
        .with_selection_mode(AccordionSelectionMode::Multiple)
        .with_collapsible(true)
    };
    let collapsible = CollapsibleSpec::new()
        .with_title("Reference")
        .with_default_open(true);

    assert_eq!(accordion.selection_mode, AccordionSelectionMode::Multiple);
    assert_eq!(accordion.current_value(), accordion.default_value.as_ref());
    assert!(collapsible.current_open());
}

#[test]
fn dialog_backdrop_dismissal_respects_the_configured_flag() {
    let dialog = DialogSpec::new()
        .with_role(DialogKind::AlertDialog)
        .with_default_open(true)
        .with_title("Delete review");
    // The role does not suppress backdrop dismissal — `AlertDialog.svelte`
    // passes `dismissOnBackdrop={!working}`, so only the working state does.
    assert!(dialog.effective_dismiss_on_backdrop());
    assert!(!dialog
        .clone()
        .with_dismiss_on_backdrop(false)
        .effective_dismiss_on_backdrop());
    assert_eq!(
        dialog.backdrop_fill_token(),
        semantic::COLOR_BACKGROUND_OVERLAY
    );
}

#[test]
fn tooltip_resolves_open_state_and_content() {
    let tooltip = TooltipSpec {
        default_open: true,
        ..TooltipSpec::new().with_content("Open the command palette")
    };

    assert!(tooltip.current_open());
    assert!(tooltip.has_content());
}

#[test]
fn tabs_navigation_menu_menubar_and_tab_strip_surface_selection() {
    let tabs = TabsSpec {
        default_value: Some("activity".into()),
        ..TabsSpec::new(vec![
            TabDefinition::new("overview", "Overview"),
            TabDefinition::new("activity", "Activity"),
        ])
        .with_activation_mode(TabActivationMode::Manual)
    };
    let navigation = NavigationMenuSpec::new(vec![
        NavigationMenuEntry::new("docs", "Docs"),
        NavigationMenuEntry::new("contracts", "Contracts"),
    ]);
    let menubar = MenubarSpec::new(vec![
        MenubarEntry::new(
            "file",
            "File",
            vec![MenuEntry::new("new", "New"), MenuEntry::new("open", "Open")],
        ),
        MenubarEntry::new("view", "View", vec![MenuEntry::new("zoom-in", "Zoom in")]),
    ]);
    let tab_strip = TabStripSpec {
        default_value: Some("review".into()),
        ..TabStripSpec::new(vec![
            TabStripItem::new("review", "Review").with_closable(true),
            TabStripItem::new("history", "History"),
        ])
    }
    .with_reorderable(true);

    assert_eq!(tabs.current_value(), Some("activity"));
    // Menus disclose nothing until the host opens one: Svelte defaults
    // both to no value (unlike tabs, which select the first enabled).
    assert_eq!(navigation.current_value(), None);
    assert_eq!(menubar.current_value(), None);
    assert!(navigation.current_item().is_none());
    assert!(menubar.current_menu().is_none());
    let navigation_open =
        NavigationMenuSpec::new(vec![NavigationMenuEntry::new("docs", "Docs")]).with_value("docs");
    assert_eq!(navigation_open.current_value(), Some("docs"));
    let menubar_open = MenubarSpec::new(vec![MenubarEntry::new(
        "file",
        "File",
        vec![MenuEntry::new("new", "New")],
    )])
    .with_value("file");
    assert_eq!(menubar_open.current_value(), Some("file"));
    assert!(menubar_open.current_menu().is_some());
    assert_eq!(tab_strip.current_value(), Some("review"));
}

// Composite tests
