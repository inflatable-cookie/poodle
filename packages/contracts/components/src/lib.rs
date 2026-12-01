mod accordion;
mod alert_dialog;
mod avatar;
mod badge;
mod banner;
mod r#box;
mod breadcrumbs;
mod bulk_action_bar;
mod button;
mod calendar;
mod call_out;
mod card;
mod card_toggle_group;
mod checkbox;
mod code;
mod code_input;
mod collapse_toggle;
mod collapsible;
mod color_picker;
mod context_menu;
mod date_picker;
mod date_range_picker;
mod date_time_picker;
mod date_time_range_picker;
mod date_time_zone_picker;
mod detail_item;
mod dialog;
mod drawer;
mod duration_input;
mod editable_label;
mod eyebrow;
mod field;
mod field_set;
mod file_upload;
mod filter_builder;
mod form_actions;
mod form_dialog;
mod form_layout;
mod grid;
mod history_center;
mod hover_card;
mod icon;
mod icon_button;
#[cfg(any(test, feature = "icon-geometry-internal"))]
#[allow(dead_code)] // The generated projection carries audit metadata alongside runtime data.
pub(crate) mod icon_geometry;

#[cfg(feature = "icon-geometry-internal")]
#[doc(hidden)]
pub mod icon_geometry_data {
    //! Read-only candidate geometry for the shared renderer.
    pub use crate::icon_geometry::{
        candidate_geometry_pairs, GeneratedContourCorrespondence, GeneratedGeometryContour,
        GeneratedIconGeometry, GeneratedIconGeometryPair, GeneratedIconGeometryPlan,
    };
}
mod icon_provider;
mod list_card;
mod list_card_counter;
mod list_grid;
mod listbox;
mod menu;
mod menubar;
mod meta_bar;
mod meta_item;
mod meter;
mod motion_policy_provider;
mod nav_card;
mod navigation_menu;
mod number_input;
mod order_by;
mod pagination;
mod password_requirements;
mod pill;
mod popover;
mod progress;
mod radio;
mod radio_group;
mod range_slider;
mod rating;
mod region;
mod resize_handle;
mod scroll_shell;
mod segmented_control;
mod select;
mod separator;
mod skeleton;
mod slider;
mod spacer;
mod spinner;
mod split_button;
mod stack;
mod status_indicator;
mod stepper;
mod surface;
mod switch;
mod tab_strip;
mod table;
mod tabs;
mod text;
mod text_input;
mod text_link;
mod theme_select;
mod time_ago;
mod time_input;
mod time_zone_select;
mod toggle_group;
mod token_input;
mod toolbar;
mod tooltip;
mod tri_state_switch;
mod types;
mod ui_presentation_provider;

// Composite modules
mod action_discovery_panel;
mod agent_chat_input;
mod agent_message;
mod agent_plan;
mod agent_plan_record;
mod agent_question;
mod agent_question_record;
mod agent_subagent;
mod agent_transcript;
mod app_header;
mod audio;
mod audio_player;
mod block_editor;
mod card_radio_group;
mod changed_files;
mod command_palette;
mod composite_types;
mod confirm_action;
mod data_table;
mod debug_dialog;
mod detail_section;
mod detail_section_group;
mod detail_shell;
mod dock_region;
mod editable_list;
mod embed_input;
mod embed_preview;
mod empty_state;
mod error_boundary;
mod filter_toolbar;
mod form_shell;
mod inline_list_section;
mod inline_remediation;
mod licence_activation;
mod licence_seats;
mod licence_status;
mod list_container;
mod log_list;
mod markdown_editor;
mod media_browse_panel;
mod media_picker;
mod media_preview;
mod media_thumbnail;
mod message_center;
mod metric_tile;
mod model_catalogue_editor;
mod model_connection_card;
mod model_connection_picker;
mod model_connection_setup;
mod model_picker;
mod page_header;
mod page_loading;
mod pagination_summary;
mod picker_shell;
mod ref_select;
mod relation_picker;
mod remediation_banner;
mod selection_summary;
mod settings_shell;
mod shell_status_bar;
mod sidebar_nav;
mod split_view;
mod state_tile;
mod toast_host;
mod toast_stack;
mod tool_call;
mod tool_call_group;
mod tree;
mod update_center;
mod update_status;
mod validation_summary;
mod video_player;

pub use accordion::{AccordionSelectionMode, AccordionSpec};
pub use agent_chat_input::{
    AgentChatAttachment, AgentChatInputSpec, AgentChatStatus, ComposerKey, ComposerKeyModifiers,
    SubmitIntent,
};
pub use agent_message::AgentMessageSpec;
pub use agent_plan::AgentPlanSpec;
pub use agent_plan_record::AgentPlanRecordSpec;
pub use agent_question::AgentQuestionSpec;
pub use agent_question_record::AgentQuestionRecordSpec;
pub use agent_subagent::AgentSubagentSpec;
pub use agent_transcript::AgentTranscriptSpec;
pub use alert_dialog::{AlertDialogSpec, AlertDialogTone};
pub use audio::{
    AudioMeterSpec, AudioMeterStyle, AudioSwitchSpec, DragNumberFieldSpec, EnvelopeEditorSpec,
    FaderSpec, GainReductionMeterSpec, KeyboardKeyLayout, KeyboardSpec, KnobSpec,
    ModMatrixGridSpec, ValueReadoutSpec, WaveformDisplaySpec, XYPadSpec,
};
pub use avatar::{AvatarShape, AvatarSize, AvatarSpec, AvatarTone};
pub use badge::BadgeSpec;
pub use banner::BannerSpec;
pub use breadcrumbs::{
    BreadcrumbItem, BreadcrumbsSpec, ELLIPSIS_VALUE as BREADCRUMBS_ELLIPSIS_VALUE,
};
pub use bulk_action_bar::{BulkAction, BulkActionBarSpec, BulkActionTone};
pub use button::{ButtonFit, ButtonSpec};
pub use calendar::{CalendarMode, CalendarSpec};
pub use call_out::CallOutSpec;
pub use card::{CardLayout, CardSpec, CardVariant};
pub use card_toggle_group::{CardToggleGroupSpec, CardToggleOption};
pub use changed_files::ChangedFilesSpec;
pub use checkbox::CheckboxSpec;
pub use code::{CodeInlineVariant, CodeSpec, CodeTypography, CodeWrap};
pub use code_input::{CodeInputCompletion, CodeInputSpec};
pub use collapse_toggle::{CollapseDirection, CollapseToggleSpec};
pub use collapsible::CollapsibleSpec;
pub use color_picker::{ColorInputMode, ColorPickerSpec};
pub use context_menu::ContextMenuSpec;
pub use date_picker::DatePickerSpec;
pub use date_range_picker::DateRangePickerSpec;
pub use date_time_picker::DateTimePickerSpec;
pub use date_time_range_picker::DateTimeRangePickerSpec;
pub use date_time_zone_picker::DateTimeZonePickerSpec;
pub use detail_item::{DetailItemLayout, DetailItemPresentation, DetailItemSpan, DetailItemSpec};
pub use dialog::DialogSpec;
pub use drawer::DrawerSpec;
pub use duration_input::DurationInputSpec;
pub use editable_label::{EditableLabelActivation, EditableLabelSpec, EditableLabelVariant};
pub use eyebrow::{EyebrowElement, EyebrowSize, EyebrowSpacing, EyebrowSpec};
pub use field::{FieldRelationships, FieldSpec};
pub use field_set::FieldSetSpec;
pub use file_upload::{format_file_size, FileUploadItem, FileUploadSpec, FileUploadStatus};
pub use form_actions::FormActionsSpec;
pub use form_dialog::FormDialogSpec;
pub use form_layout::FormLayoutSpec;
pub use grid::{GridColumns, GridSpec, GridTrack, MAX_GRID_REPEAT_TRACKS};
pub use history_center::{HistoryCenterRejection, HistoryCenterSpec, HistoryCenterStatus};
pub use hover_card::HoverCardSpec;
pub use icon::{IconSize, IconSpec};
pub use icon_button::IconButtonSpec;
pub use icon_provider::IconProviderSpec;
pub use licence_activation::{LicenceActivationSpec, LicenceKeyCodeInputOptions};
pub use licence_seats::LicenceSeatsSpec;
pub use licence_status::LicenceStatusSpec;
pub use list_card::{
    LeadingFill, LeadingShape, ListCardContextMenuTrigger, ListCardLayout, ListCardSpec,
    SelectionIndicator,
};
pub use list_card_counter::ListCardCounterSpec;
pub use list_grid::{ListGridSpec, ListGridVariant};
pub use listbox::{
    ListboxBoundary, ListboxEvent, ListboxItem, ListboxOrientation, ListboxSelectionMode,
    ListboxSpec,
};
pub use menu::MenuSpec;
pub use menubar::MenubarSpec;
pub use meta_bar::MetaBarSpec;
pub use meta_item::MetaItemSpec;
pub use meter::{MeterLevel, MeterShape, MeterSpec, MeterTone};
pub use model_catalogue_editor::{ModelCatalogueEditorSpec, MODEL_CATALOGUE_HIDDEN_SECTION_ID};
pub use model_connection_card::ModelConnectionCardSpec;
pub use model_connection_picker::ModelConnectionPickerSpec;
pub use model_connection_setup::ModelConnectionSetupSpec;
pub use model_picker::{
    ModelAxisBinding, ModelAxisControl, ModelAxisControlKind, ModelAxisKind, ModelAxisOption,
    ModelAxisRef, ModelAxisValue, ModelCapabilityAxis, ModelImage, ModelOption, ModelOptionVisual,
    ModelPickerEmphasis, ModelPickerSpec, ModelPickerVariant, ModelSelection,
    SEGMENTED_AXIS_MAX_OPTIONS,
};
pub use motion_policy_provider::MotionPolicyProviderSpec;
pub use nav_card::NavCardSpec;
pub use navigation_menu::NavigationMenuSpec;
pub use number_input::{NumberInputSpec, NumberStepDirection};
pub use order_by::{ActiveSort, OrderByField, OrderBySpec, OrderByTriggerVariant, SortField};
pub use pagination::{PageItem, PaginationSpec, PaginationVariant};
pub use password_requirements::{PasswordRequirementsPolicy, PasswordRequirementsSpec};
pub use pill::{PillAppearance, PillFont, PillSize, PillSpec, PillTone};
pub use poodle_headless::motion_policy::MotionPolicy;
pub use popover::{InvalidRemError, PopoverSpec, Rem};
pub use progress::ProgressSpec;
pub use r#box::BoxSpec;
pub use radio::RadioSpec;
pub use radio_group::RadioGroupSpec;
pub use range_slider::RangeSliderSpec;
pub use rating::RatingSpec;
pub use ref_select::{RefKind, RefOption, RefSelectEmphasis, RefSelectSpec, RefSelectVariant};
pub use region::RegionSpec;
pub use resize_handle::ResizeHandleSpec;
pub use scroll_shell::ScrollShellSpec;
pub use segmented_control::{SegmentedControlOption, SegmentedControlSpec};
pub use select::{SelectMode, SelectSpec, SelectVariant};
pub use separator::SeparatorSpec;
pub use skeleton::{SkeletonPreset, SkeletonShape, SkeletonSpec};
pub use slider::{SliderDirection, SliderPolarity, SliderSpec, SliderVariant};
pub use spacer::SpacerSpec;
pub use spinner::{SpinnerSize, SpinnerSpec, SpinnerTone, SpinnerVariant};
pub use split_button::{SplitButtonSpec, SplitMenuItem};
pub use stack::{LayoutJustify, StackDirection, StackSpec};
pub use status_indicator::StatusIndicatorSpec;
pub use stepper::{StepStatus, StepperSpec, StepperStep};
pub use surface::SurfaceSpec;
pub use switch::{SwitchSpec, SwitchTone};
pub use tab_strip::TabStripSpec;
pub use table::{ColumnAlign, TableColumn, TableRow, TableSpec};
pub use tabs::{ActiveEdge, ActiveFill, TabsLayout, TabsOverflowStrategy, TabsShedPart, TabsSpec};
pub use text::{
    TextElement, TextLeading, TextSize, TextSpacing, TextSpec, TextTone, TextWeight, TextWrap,
};
pub use text_input::{TextInputMode, TextInputResize, TextInputSpec, TextInputType};
pub use text_link::{TextLinkSpec, TextLinkTone};
pub use time_ago::{TimeAgoFutureFormat, TimeAgoSpec, TimeAgoTooltipFormat};
pub use time_input::TimeInputSpec;
pub use time_zone_select::{
    default_time_zone_options, TimeZoneSelectSpec, TIME_ZONE_EMPTY_MESSAGE, TIME_ZONE_PLACEHOLDER,
};
pub use toggle_group::{ToggleGroupOption, ToggleGroupSelectionMode, ToggleGroupSpec};
pub use token_input::TokenInputSpec;
pub use tool_call::ToolCallSpec;
pub use tool_call_group::ToolCallGroupSpec;
pub use toolbar::ToolbarSpec;
pub use tooltip::TooltipSpec;
pub use tri_state_switch::TriStateSwitchSpec;
pub use types::{
    resolve_semantic_control_size, AbsoluteLength, AccordionItemSpec, AccordionSelectionValue,
    Alignment, AnnouncementMode, BadgeVariant, ButtonTone, ButtonVariant, CalendarWeekStart,
    CheckState, ChoiceOption, ControlDensity, ControlSize, DateRangeValue, DateTimeRangeValue,
    DateTimeValue, DialogKind, DialogWidth, Dimension, Direction, Edge, FormActionAlign,
    FormActionDangerItem, HistoryContinuation, HistoryEntry, HistoryEntryPosition, HistoryPathPage,
    InlineTypographyMode, Inset, InvalidAbsoluteLength, MenuEntry, MenuItemKind, MenubarEntry,
    NavigationMenuEntry, Orientation, Overflow, OverlayPlacement, PopoverInitialFocus,
    PopoverSurfaceWidth, RuleTone, SemanticControlSizeRole, SortDirection, SpaceScale, StatusTone,
    SurfaceBorder, SurfaceRole, SurfaceTone, TabActivationMode, TabDefinition, TabPin,
    TabStripItem, TabVariant, TimeZoneOption, ToneFill, TriStateValue, ValidationState,
    ZonedDateTimeValue,
};
pub use ui_presentation_provider::UiPresentationProviderSpec;

// Composite exports
pub use action_discovery_panel::ActionDiscoveryPanelSpec;
pub use app_header::AppHeaderSpec;
pub use audio_player::AudioPlayerSpec;
pub use block_editor::{BlockEditorMode, BlockEditorSpec, BlockTypeDefinition, EditorBlock};
pub use card_radio_group::CardRadioGroupSpec;
pub use command_palette::CommandPaletteSpec;
pub use composite_types::{
    ActionDiscoverySection, AspectRatio, BrowseState, CommandActionItem, DiscoveryState,
    EmptyStateVariant, FormActionLayout, FormFieldState, FormSectionSpec, FormStatusSummary,
    MediaKind, MediaState, PanelTabItem, ParsedEmbed, PickerItemSpec, PickerVariant,
    RemediationAction, ScrollOwner, SelectionMode, SelectionSummaryItem, SplitToggleVisibility,
    TableColumnSpec, TableFilter, TablePagination, TableRowSpec, ValidationSummaryEntry,
};
pub use confirm_action::ConfirmActionSpec;
pub use data_table::DataTableSpec;
pub use debug_dialog::DebugDialogSpec;
pub use detail_section::{DetailSectionColumns, DetailSectionSpec};
pub use detail_section_group::{DetailSectionGroupLayout, DetailSectionGroupSpec};
pub use detail_shell::{DetailShellSpec, DetailState};
pub use dock_region::{
    DockCollapsedPosture, DockEmphasis, DockRegionSpec, DockSizing, DockTabsPlacement,
};
pub use editable_list::{EditableListItem, EditableListSpec};
pub use embed_input::EmbedInputSpec;
pub use embed_preview::EmbedPreviewSpec;
pub use empty_state::{EmptyStateSize, EmptyStateSpec};
pub use error_boundary::ErrorBoundarySpec;
pub use filter_builder::{
    default_operators_for_kind, FilterBuilderPicker, FilterBuilderSpec, FilterClause,
    FilterCombinator, FilterDraft, FilterExpression, FilterFieldDefinition, FilterFieldKind,
    FilterOperand, FilterOperandKind, FilterOperatorDefinition, FilterOption,
};
pub use filter_toolbar::FilterToolbarSpec;
pub use form_shell::FormShellSpec;
pub use inline_list_section::InlineListSectionSpec;
pub use inline_remediation::InlineRemediationSpec;
pub use list_container::{ListContainerSpec, ListContainerState};
pub use log_list::{
    AuditLogEntry, LogActor, LogEntry, LogFilter, LogFilterKind, LogFilterOption, LogLevel,
    LogListSpec, LogListVariant, StreamLogEntry,
};
pub use markdown_editor::{MarkdownEditorMode, MarkdownEditorSpec};
pub use media_browse_panel::{MediaBrowseItem, MediaBrowsePanelSpec};
pub use media_picker::{MediaPickerItem, MediaPickerSpec, MediaPickerTab};
pub use media_preview::MediaPreviewSpec;
pub use media_thumbnail::{MediaFit, MediaFrameWidth, MediaPresentation, MediaThumbnailSpec};
pub use message_center::{MessageCenterItem, MessageCenterItemProgress, MessageCenterSpec};
pub use metric_tile::{MetricTileSpec, MetricTrend};
pub use page_header::{PageHeaderAlign, PageHeaderPosture, PageHeaderSpec};
pub use page_loading::{PageLoadingPresentation, PageLoadingSpec};
pub use pagination_summary::PaginationSummarySpec;
pub use picker_shell::PickerShellSpec;
pub use relation_picker::{
    DrillDownConfig, DrillDownItem, DrillDownLeafGroup, DrillDownLevel, PickerFilterConfig,
    PickerFilterOption, RelationPickerSpec,
};
pub use remediation_banner::RemediationBannerSpec;
pub use selection_summary::SelectionSummarySpec;
pub use settings_shell::SettingsShellSpec;
pub use shell_status_bar::ShellStatusBarSpec;
pub use sidebar_nav::{SidebarNavGroup, SidebarNavItem, SidebarNavSpec};
pub use split_view::SplitViewSpec;
pub use state_tile::StateTileSpec;
pub use theme_select::{ThemeOption, ThemeSelectSpec, ThemeSwatch};
pub use toast_host::{ToastHostPlacement, ToastHostSpec};
pub use toast_stack::{Toast, ToastPosition, ToastStackSpec, ToastTone};
pub use tree::{
    compute_selection, reorder_nodes, DropPosition, TreeNode, TreeSelectionMode,
    TreeSelectionResult, TreeSpec, TreeVisibleRow,
};
pub use update_center::UpdateCenterSpec;
pub use update_status::UpdateStatusSpec;
pub use validation_summary::ValidationSummarySpec;
pub use video_player::VideoPlayerSpec;
