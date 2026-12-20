use poodle_tokens::semantic;

use poodle_specs::{
    AnnouncementMode, AspectRatio, BrowseState, ButtonVariant, CheckState, ControlDensity,
    DataTableSpec, DetailShellSpec, DetailState, EmbedInputSpec, EmbedPreviewSpec, EmptyStateSpec,
    EmptyStateVariant, FilterToolbarSpec, FormActionAlign, FormFieldState, FormSectionSpec,
    FormShellSpec, InlineRemediationSpec, MediaKind, MediaPreviewSpec, MediaState,
    MediaThumbnailSpec, PaginationSummarySpec, ParsedEmbed, PickerItemSpec, PickerShellSpec,
    PickerVariant, RelationPickerSpec, RemediationAction, RemediationBannerSpec, SelectionMode,
    SelectionSummaryItem, SelectionSummarySpec, SortDirection, StateTileSpec, StatusTone,
    TableColumnSpec, TableRowSpec, ValidationState, ValidationSummaryEntry, ValidationSummarySpec,
};

#[test]
fn form_shell_counts_invalid_and_pending_fields_and_blocks_submit() {
    let spec = FormShellSpec::new("mix-review")
        .with_sections(vec![FormSectionSpec::new(
            "main",
            "Main",
            vec![String::from("title"), String::from("search")],
        )])
        .with_fields(vec![
            FormFieldState::new("title", "Title")
                .with_validation_state(ValidationState::Invalid)
                .with_message("Title is required."),
            FormFieldState::new("search", "Search")
                .with_validation_state(ValidationState::Pending)
                .with_message("Checking references."),
        ])
        .with_actions(FormActionAlign::End, 2);

    assert_eq!(spec.invalid_field_count(), 1);
    assert_eq!(spec.pending_field_count(), 1);
    assert!(spec.blocks_submission());
    assert_eq!(spec.resolved_status_tone(), StatusTone::Danger);
    assert_eq!(spec.section_gap_token(), semantic::SPACE_STACK_MD);
}

#[test]
fn validation_summary_filters_to_active_entries_and_exposes_alert_role() {
    let spec = ValidationSummarySpec {
        announce_mode: AnnouncementMode::Assertive,
        ..ValidationSummarySpec::new(vec![
            ValidationSummaryEntry::new(
                "title",
                "Project title",
                "Title is required.",
                ValidationState::Invalid,
            ),
            ValidationSummaryEntry::new(
                "search",
                "Asset search",
                "Checking references.",
                ValidationState::Pending,
            ),
        ])
        .with_title("Fix the following fields")
    }
    .with_include_pending(true);

    assert_eq!(spec.active_entries().len(), 2);
    assert_eq!(spec.blocking_entry_count(), 1);
    assert_eq!(spec.accessibility_role(), Some("alert"));
    assert_eq!(spec.border_token(), semantic::COLOR_STATUS_DANGER);
}

#[test]
fn remediation_banner_reports_actions_and_urgency() {
    let spec = RemediationBannerSpec {
        announce_mode: AnnouncementMode::Polite,
        ..RemediationBannerSpec::new(
            "Review attention needed",
            "Resolve the blocking validation before publishing.",
        )
        .with_tone(StatusTone::Warning)
    }
    .with_primary_action(
        RemediationAction::new("resolve", "Resolve").with_variant(ButtonVariant::Primary),
    )
    .with_secondary_action(RemediationAction::new("inspect", "Inspect"))
    .with_dismissible(true);

    assert_eq!(spec.action_count(), 2);
    assert_eq!(spec.border_token(), semantic::COLOR_STATUS_WARNING);
    assert_eq!(spec.background_token(), semantic::COLOR_BACKGROUND_PANEL);
    // Additive dimension/color token methods (contract §6).
    assert_eq!(spec.radius_token(), semantic::RADIUS_SURFACE);
    assert_eq!(spec.border_width_token(), semantic::BORDER_WIDTH_DEFAULT);
    assert_eq!(spec.icon_color_token(), semantic::COLOR_STATUS_WARNING);
    assert_eq!(spec.title_color_token(), semantic::COLOR_TEXT_PRIMARY);
    assert_eq!(spec.message_color_token(), semantic::COLOR_TEXT_SECONDARY);
    assert_eq!(spec.tone_icon_name(), "alert-triangle");
}

#[test]
fn remediation_banner_tone_icon_map_covers_all_tones() {
    let cases = [
        (StatusTone::Neutral, "info", semantic::COLOR_TEXT_SECONDARY),
        (StatusTone::Info, "info", semantic::COLOR_STATUS_INFO),
        (
            StatusTone::Success,
            "check-circle",
            semantic::COLOR_STATUS_SUCCESS,
        ),
        (
            StatusTone::Warning,
            "alert-triangle",
            semantic::COLOR_STATUS_WARNING,
        ),
        (
            StatusTone::Danger,
            "x-circle",
            semantic::COLOR_STATUS_DANGER,
        ),
        (StatusTone::Pending, "loader", semantic::COLOR_ACCENT_BASE),
    ];
    for (tone, icon, color) in cases {
        let spec = RemediationBannerSpec::new("t", "m").with_tone(tone);
        assert_eq!(spec.tone_icon_name(), icon, "tone {tone:?} icon");
        assert_eq!(spec.icon_color_token(), color, "tone {tone:?} icon color");
    }
}

#[test]
fn state_tile_resolves_dimension_and_trend_tokens() {
    // Default: no trend → neutral color + right-arrow glyph.
    let base = StateTileSpec::new("Active Users", "1,284");
    assert_eq!(base.fill_token(), semantic::COLOR_BACKGROUND_PANEL);
    assert_eq!(base.border_token(), semantic::COLOR_BORDER_SUBTLE);
    assert_eq!(base.radius_token(), semantic::RADIUS_SURFACE);
    assert_eq!(base.border_width_token(), semantic::BORDER_WIDTH_DEFAULT);
    assert_eq!(base.label_color_token(), semantic::COLOR_TEXT_SECONDARY);
    assert_eq!(base.value_color_token(), semantic::COLOR_TEXT_PRIMARY);
    assert_eq!(
        base.value_font_size_token(),
        semantic::TYPOGRAPHY_HEADING_SIZE
    );
    assert_eq!(
        base.label_font_size_token(),
        semantic::TYPOGRAPHY_LABEL_SIZE
    );
    assert_eq!(base.trend_color_token(), semantic::COLOR_TEXT_SECONDARY);
    assert_eq!(base.trend_glyph(), "\u{2192}");

    // up / down map to success / danger with directional glyphs.
    let up = StateTileSpec::new("x", "1").with_trend("up");
    assert_eq!(up.trend_color_token(), semantic::COLOR_STATUS_SUCCESS);
    assert_eq!(up.trend_glyph(), "\u{2191}");
    let down = StateTileSpec::new("x", "1").with_trend("down");
    assert_eq!(down.trend_color_token(), semantic::COLOR_STATUS_DANGER);
    assert_eq!(down.trend_glyph(), "\u{2193}");

    // arbitrary string → neutral color + right-arrow glyph.
    let neutral = StateTileSpec::new("x", "1").with_trend("flat");
    assert_eq!(neutral.trend_color_token(), semantic::COLOR_TEXT_SECONDARY);
    assert_eq!(neutral.trend_glyph(), "\u{2192}");
}

#[test]
fn inline_remediation_tracks_field_references_and_actionability() {
    let spec = InlineRemediationSpec::new("Validation is failing.")
        .with_tone(StatusTone::Danger)
        .with_title("Invalid form state")
        .with_referenced_field_ids(vec![String::from("title"), String::from("search")])
        .with_action(RemediationAction::new("jump", "Jump to field"));

    assert_eq!(spec.reference_count(), 2);
    assert_eq!(spec.border_token(), semantic::COLOR_STATUS_DANGER);
    assert_eq!(spec.gap_token(), semantic::SPACE_STACK_SM);
}

#[test]
fn data_table_reports_visible_scope_selection_and_sortability() {
    let spec = DataTableSpec::new(
        vec![
            TableColumnSpec::new("name", "Name").with_sortable(true),
            TableColumnSpec::new("owner", "Owner"),
        ],
        vec![
            TableRowSpec::new(
                "a",
                vec![(String::from("name"), String::from("Approval still"))],
            ),
            TableRowSpec::new(
                "b",
                vec![(String::from("name"), String::from("Stem waveform"))],
            ),
        ],
    )
    .with_selected_row_ids(vec![String::from("a")])
    .with_sort("name", SortDirection::Asc);

    assert_eq!(spec.visible_row_count(), 2);
    assert_eq!(spec.selected_visible_row_count(), 1);
    assert_eq!(spec.select_all_state(), CheckState::Mixed);
    assert_eq!(
        spec.header_fill_token(),
        semantic::COLOR_BACKGROUND_ELEVATED
    );
}

#[test]
fn detail_and_empty_state_surface_state_posture() {
    let detail = DetailShellSpec::new()
        .with_title("Delivery brief")
        .with_state(DetailState::Error);
    let empty = EmptyStateSpec::new("No assets yet")
        .with_variant(EmptyStateVariant::FirstRun)
        .with_actions(vec![RemediationAction::new("add", "Add first asset")]);

    assert_eq!(detail.body_fill_token(), semantic::COLOR_BACKGROUND_PANEL);
    assert_eq!(empty.action_count(), 1);
    assert_eq!(
        empty.layout_gap_token(ControlDensity::Default),
        semantic::SPACE_STACK_MD
    );
}

#[test]
fn filter_toolbar_and_pagination_summary_report_result_state() {
    let toolbar = FilterToolbarSpec::new()
        .with_summary_text("Showing 8 of 24 items, 2 filters active")
        .with_collapsible(true)
        .with_collapsed(false);
    let summary = PaginationSummarySpec::new(2, 25, 67, 3);

    assert!(toolbar.is_grid_visible());
    // Default density resolves the contract §8 density-table root gap
    // (space.inline.sm), not the un-scoped base (space.stack.sm).
    assert_eq!(
        toolbar.gap_token(ControlDensity::Default),
        semantic::SPACE_INLINE_SM
    );
    assert_eq!(summary.start_index(), 26);
    assert_eq!(summary.end_index(), 50);
}

#[test]
fn picker_and_relation_picker_preserve_selection_and_variant() {
    let picker = PickerShellSpec::new("Attach asset")
        .with_variant(PickerVariant::Modal)
        .with_selection_mode(SelectionMode::Multiple)
        .with_state(BrowseState::Ready)
        .with_query("stem")
        .with_result_count(3)
        .with_selected_count(2);
    let relation = RelationPickerSpec {
        variant: PickerVariant::Popover,
        ..RelationPickerSpec::new(vec![
            PickerItemSpec::new("a", "Approval still"),
            PickerItemSpec::new("b", "Stem waveform"),
        ])
        .with_selected_ids(vec![String::from("b")])
    }
    .with_selection_mode(SelectionMode::Single);

    assert!(picker.is_modal());
    assert_eq!(relation.selected_item_count(), 1);
    assert_eq!(relation.as_picker_shell().selected_count, 1);
}

#[test]
fn selection_summary_and_media_specs_preserve_fallback_posture() {
    let summary = SelectionSummarySpec::new(vec![
        SelectionSummaryItem::new("a", "Approval still"),
        SelectionSummaryItem::new("b", "Stem waveform"),
    ])
    .with_clear_action(RemediationAction::new("clear", "Clear"));
    let thumbnail = MediaThumbnailSpec::new(MediaKind::Image)
        .with_state(MediaState::Error)
        .with_aspect_ratio(AspectRatio::Video)
        .with_title("Approval still")
        .with_state_title("Preview unavailable")
        .with_state_message("This file cannot be previewed.");
    let preview = MediaPreviewSpec {
        thumbnail_meta: Some("Waveform".into()),
        ..MediaPreviewSpec::new(MediaKind::Audio, "Stem waveform")
            .with_state(MediaState::Empty)
            .with_aspect_ratio(AspectRatio::Landscape)
            .with_badge("WIP")
    }
    .with_state_title("No preview")
    .with_state_message("No audio render has been generated yet.")
    .with_metadata(vec![String::from("01:42"), String::from("WAV")]);
    let embed = EmbedInputSpec::new()
        .with_value("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        .with_detected_parse();

    assert_eq!(summary.items.len(), 2);
    assert!(summary.clear_action.is_some());
    assert!(thumbnail.shows_fallback_copy());
    assert!(thumbnail.caption_visible());
    assert_eq!(thumbnail.resolved_state_title(), "Preview unavailable");
    assert_eq!(
        thumbnail.resolved_state_message(),
        Some("This file cannot be previewed.")
    );
    assert_eq!(preview.metadata.len(), 2);
    assert_eq!(preview.badge.as_deref(), Some("WIP"));
    assert_eq!(
        embed.parsed.as_ref().map(|parsed| parsed.provider.as_str()),
        Some("youtube")
    );
    assert_eq!(embed.error.as_deref(), None);
}

#[test]
fn parsed_embed_detection_matches_supported_patterns() {
    let youtube_short = ParsedEmbed::detect("https://youtu.be/dQw4w9WgXcQ").unwrap();
    let youtube = ParsedEmbed::detect("https://www.youtube.com/watch?v=dQw4w9WgXcQ").unwrap();
    let vimeo = ParsedEmbed::detect("https://vimeo.com/123456").unwrap();
    let iframe = ParsedEmbed::detect(
        r#"<iframe src="https://example.com/embed/1" width="640" height="480"></iframe>"#,
    )
    .unwrap();
    let restricted = EmbedInputSpec::new()
        .with_value("https://example.com/file.zip")
        .with_providers(vec![String::from("youtube"), String::from("vimeo")])
        .with_detected_parse();

    assert_eq!(youtube_short.provider, "youtube");
    assert_eq!(youtube_short.id, "dQw4w9WgXcQ");
    assert_eq!(youtube.provider, "youtube");
    assert_eq!(youtube.id, "dQw4w9WgXcQ");
    assert_eq!(vimeo.provider, "vimeo");
    assert_eq!(vimeo.id, "123456");
    assert_eq!(iframe.provider, "generic");
    assert_eq!(
        iframe.original_url.as_deref(),
        Some("https://example.com/embed/1")
    );
    assert_eq!(iframe.width, Some(640));
    assert_eq!(iframe.height, Some(480));
    assert_eq!(restricted.parsed, None);
    assert_eq!(
        restricted.error.as_deref(),
        Some("Provider \"generic\" is not allowed")
    );
    let garbage = EmbedInputSpec::new()
        .with_value("not-a-url")
        .with_detected_parse();
    assert_eq!(garbage.parsed, None);
    assert_eq!(
        garbage.error.as_deref(),
        Some("Could not parse embed source")
    );
    let empty = EmbedInputSpec::new().with_detected_parse();
    assert_eq!(empty.parsed, None);
    assert_eq!(empty.error, None);
}

#[test]
fn iframe_dimensions_use_the_unsigned_integer_prefix() {
    let iframe = r#"<iframe width=" +640px" height='480.5'></iframe>"#;
    let parsed = ParsedEmbed::detect(iframe).expect("iframe accepted without a source");
    assert_eq!(parsed.id, iframe);
    assert_eq!(parsed.original_url, None);
    assert_eq!(parsed.original_embed.as_deref(), Some(iframe));
    assert_eq!((parsed.width, parsed.height), (Some(640), Some(480)));

    let invalid = ParsedEmbed::detect(r#"<iframe width="-1" height="4294967296"></iframe>"#)
        .expect("invalid dimensions still produce an embed");
    assert_eq!((invalid.width, invalid.height), (None, None));
}

#[test]
fn embed_preview_spec_uses_public_parse_surface() {
    let youtube = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("youtube", "dQw4w9WgXcQ")
            .with_original_url("https://youtube.com/watch?v=dQw4w9WgXcQ"),
    );
    let generic = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("generic", "https://example.com/demo")
            .with_original_url("https://example.com/demo")
            .with_original_embed("<iframe></iframe>"),
    );
    let auto = EmbedPreviewSpec::new().with_auto_aspect_ratio();

    assert_eq!(
        youtube.embed_url().as_deref(),
        Some("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")
    );
    assert!(generic.has_raw_embed());
    assert_eq!(auto.effective_aspect_ratio(), None);

    let yt_with_time = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("youtube", "dQw4w9WgXcQ")
            .with_original_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s&autoplay=1"),
    );
    assert_eq!(
        yt_with_time.embed_url().as_deref(),
        Some("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90")
    );

    let spoofed_yt = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("youtube", "dQw4w9WgXcQ")
            .with_original_url("https://example.invalid/watch?v=dQw4w9WgXcQ&t=90"),
    );
    assert_eq!(
        spoofed_yt.embed_url().as_deref(),
        Some("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")
    );

    let vimeo_unlisted = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("vimeo", "76979871").with_original_url(
            "https://player.vimeo.com/video/76979871?h=abc123xyz&autoplay=1#t=45s",
        ),
    );
    assert_eq!(
        vimeo_unlisted.embed_url().as_deref(),
        Some("https://player.vimeo.com/video/76979871?h=abc123xyz#t=45s")
    );

    let vimeo_invalid = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("vimeo", "76979871")
            .with_original_url("https://player.vimeo.com/video/76979871?h=bad!hash#t=nope"),
    );
    assert_eq!(
        vimeo_invalid.embed_url().as_deref(),
        Some("https://player.vimeo.com/video/76979871")
    );

    let audioboom = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("audioboom", "8571234").with_original_url("https://example.invalid/evil"),
    );
    assert_eq!(
        audioboom.embed_url().as_deref(),
        Some("https://embeds.audioboom.com/posts/8571234/embed/v5")
    );

    let js_generic = EmbedPreviewSpec::new().with_parsed(
        ParsedEmbed::new("generic", "javascript:alert(1)").with_original_url("javascript:alert(1)"),
    );
    assert_eq!(js_generic.embed_url(), None);
}

#[test]
fn format_file_size_thresholds() {
    use poodle_specs::format_file_size;
    assert_eq!(format_file_size(0), "0 B");
    assert_eq!(format_file_size(512), "512 B");
    assert_eq!(format_file_size(1280), "1.3 KB");
    assert_eq!(format_file_size(1536), "1.5 KB");
    assert_eq!(format_file_size(2048), "2 KB");
    assert_eq!(format_file_size(5 * 1024 * 1024), "5 MB");
    assert_eq!(format_file_size(1024 * 1024 * 1024), "1 GB");
}

#[test]
fn file_upload_item_progress_drives_status() {
    use poodle_specs::{FileUploadItem, FileUploadStatus};
    let mid = FileUploadItem::new("a", "photo.png", 1024).with_progress(40);
    assert_eq!(mid.status, FileUploadStatus::Uploading);
    assert!(mid.is_uploading());

    let done = FileUploadItem::new("b", "doc.pdf", 2048).with_progress(100);
    assert_eq!(done.status, FileUploadStatus::Complete);

    let bad = FileUploadItem::new("c", "big.zip", 9999).with_error("Too large");
    assert!(bad.is_error());
    assert_eq!(bad.error.as_deref(), Some("Too large"));
}

#[test]
fn file_upload_item_text_uses_readable_roles() {
    use poodle_specs::FileUploadSpec;
    let spec = FileUploadSpec::new();
    // Size text is secondary, not tertiary, so it clears 4.5:1 in every theme (poodle#386).
    assert_eq!(spec.item_size_token(), semantic::COLOR_TEXT_SECONDARY);
    assert_eq!(spec.item_icon_token(), semantic::COLOR_TEXT_SECONDARY);
    assert_eq!(spec.item_name_token(), semantic::COLOR_TEXT_PRIMARY);
}

#[test]
fn media_picker_browsing_tracks_the_active_tab() {
    use poodle_specs::{MediaPickerSpec, MediaPickerTab};

    let spec = MediaPickerSpec::new("Pick");
    assert!(spec.is_browsing());
    assert!(!spec.with_active_tab(MediaPickerTab::Upload).is_browsing());
}
