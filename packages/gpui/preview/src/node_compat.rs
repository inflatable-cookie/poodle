//! Preview component facades backed by the shared render tree.
//!
//! Specimens use a compact `Type::from_spec(spec, theme)` call shape while
//! rendering through `poodle-render` and the GPUI node backend. This module
//! owns preview-only event wiring and slots; public component behavior remains
//! in the shared contracts and renderer.

use std::cell::Cell;
use std::rc::Rc;
use std::sync::{Arc, Mutex};

use gpui::{
    div, px, AnyElement, App, Hsla, InteractiveElement, IntoElement, ParentElement, Rgba,
    StatefulInteractiveElement, Styled, Window,
};
use poodle_adapter::ThemeProvider;
use poodle_gpui::GpuiThemeProvider;
use poodle_headless::motion_policy::MotionPolicy;
use poodle_render::{AccordionHandlers, RenderContext as SharedRenderContext, SlotBuilder};
use poodle_specs::{
    AccordionSelectionValue, AccordionSpec, ActionDiscoveryPanelSpec, AgentChatInputSpec,
    AgentMessageSpec, AgentPlanRecordSpec, AgentPlanSpec, AgentQuestionRecordSpec,
    AgentQuestionSpec, AgentSubagentSpec, AgentTranscriptSpec, AlertDialogSpec, AppHeaderSpec,
    AudioPlayerSpec, AvatarSpec, BlockEditorSpec, BoxSpec, BreadcrumbsSpec, BulkActionBarSpec,
    ButtonSpec, CalendarSpec, CallOutSpec, CardRadioGroupSpec, ChangedFilesSpec, CheckboxSpec,
    CodeInputSpec, CodeSpec, CollapseToggleSpec, CollapsibleSpec, ColorPickerSpec,
    CommandPaletteSpec, ConfirmActionSpec, ContextMenuSpec, ControlDensity, ControlSize,
    DatePickerSpec, DateRangePickerSpec, DateRangeValue, DateTimePickerSpec,
    DateTimeRangePickerSpec, DateTimeZonePickerSpec, DebugDialogSpec, DetailItemSpec,
    DetailSectionGroupSpec, DetailSectionSpec, DetailShellSpec, DialogSpec, DockRegionSpec,
    DrawerSpec, DurationInputSpec, EditableLabelSpec, EditableListSpec, EmbedInputSpec,
    EmbedPreviewSpec, EmptyStateSpec, ErrorBoundarySpec, EyebrowSpec, FieldSetSpec, FieldSpec,
    FileUploadSpec, FilterBuilderSpec, FilterToolbarSpec, FormActionsSpec, FormDialogSpec,
    FormLayoutSpec, FormShellSpec, GridSpec, HoverCardSpec, IconButtonSpec, IconSpec,
    InlineListSectionSpec, LicenceActivationSpec, LicenceSeatsSpec, LicenceStatusSpec,
    ListCardCounterSpec, ListCardSpec, ListContainerSpec, ListGridSpec, LogListSpec,
    MarkdownEditorSpec, MediaBrowsePanelSpec, MediaPickerSpec, MediaPreviewSpec,
    MediaThumbnailSpec, MenuSpec, MenubarSpec, MessageCenterSpec, MetaBarSpec, MetaItemSpec,
    MeterSpec, MetricTileSpec, ModelPickerSpec, NavCardSpec, NavigationMenuSpec, NumberInputSpec,
    OrderBySpec, Orientation, OverlayPlacement, PageHeaderSpec, PageLoadingSpec, PaginationSpec,
    PaginationSummarySpec, PasswordRequirementsSpec, PickerShellSpec, PillSpec, PopoverSpec,
    ProgressSpec, RadioGroupSpec, RadioSpec, RangeSliderSpec, RatingSpec, RefSelectSpec,
    RegionSpec, RelationPickerSpec, RemediationBannerSpec, ResizeHandleSpec, ScrollShellSpec,
    SelectSpec, SelectionSummarySpec, SeparatorSpec, ShellStatusBarSpec, SidebarNavSpec,
    SkeletonSpec, SliderSpec, SpacerSpec, SpinnerSpec, SplitViewSpec, StackSpec, StateTileSpec,
    StatusIndicatorSpec, StepperSpec, SurfaceSpec, SwitchSpec, TabStripSpec, TableSpec, TabsSpec,
    TextInputSpec, TextLinkSpec, TextSpec, ThemeSelectSpec, TimeAgoSpec, TimeInputSpec,
    TimeZoneSelectSpec, ToastHostSpec, ToastStackSpec, TokenInputSpec, ToolCallGroupSpec,
    ToolCallSpec, ToolbarSpec, TooltipSpec, TreeSpec, TriStateSwitchSpec, TriStateValue,
    ValidationSummarySpec, VideoPlayerSpec,
};
use poodle_tokens::typed::ColorValue;

use crate::app_state::{AppState, NodeSpecimenEvent};
use poodle_gpui_node_backend::file_capability::SingleFilePickSpec;

type OpenChangeHandler = Rc<dyn Fn(bool, &mut Window, &mut App)>;

/// The preview root context's host-owned motion inputs. Component builders
/// retain their own theme providers; this state makes every compatibility
/// facade's fresh RenderContext inherit the root motion policy and frame.
#[derive(Clone, Copy, Debug)]
pub(crate) struct PreviewMotionState {
    motion_policy: MotionPolicy,
    first_frame_committed: bool,
}

impl Default for PreviewMotionState {
    fn default() -> Self {
        Self {
            motion_policy: MotionPolicy::Full,
            first_frame_committed: false,
        }
    }
}

thread_local! {
    static PREVIEW_MOTION_STATE: Cell<Option<PreviewMotionState>> = const { Cell::new(None) };
}

pub(crate) struct PreviewRootContextScope {
    previous: Option<PreviewMotionState>,
}

impl PreviewRootContextScope {
    pub(crate) fn enter(context: &SharedRenderContext<'_>) -> Self {
        Self::enter_state(context.motion_policy(), context.first_frame_committed())
    }

    pub(crate) fn enter_state(motion_policy: MotionPolicy, first_frame_committed: bool) -> Self {
        let current = PreviewMotionState {
            motion_policy,
            first_frame_committed,
        };
        let previous = PREVIEW_MOTION_STATE.with(|state| state.replace(Some(current)));
        Self { previous }
    }
}

impl Drop for PreviewRootContextScope {
    fn drop(&mut self) {
        PREVIEW_MOTION_STATE.with(|state| state.set(self.previous));
    }
}

impl PreviewMotionState {
    pub(crate) fn current() -> Self {
        PREVIEW_MOTION_STATE.with(|state| state.get().unwrap_or_default())
    }

    pub(crate) fn render_context<'a>(
        self,
        theme: &'a dyn ThemeProvider,
    ) -> SharedRenderContext<'a> {
        SharedRenderContext::new_with_motion_policy(
            theme,
            self.motion_policy,
            self.first_frame_committed,
        )
    }
}

pub(crate) fn preview_render_context(theme: &dyn ThemeProvider) -> SharedRenderContext<'_> {
    PreviewMotionState::current().render_context(theme)
}

/// Constructor facade for compat methods throughout this module. Keeping the
/// existing `RenderContext::new(theme)` call sites on one factory lets them
/// inherit the active preview root without per-component policy plumbing.
struct RenderContext;

impl RenderContext {
    fn new(theme: &dyn ThemeProvider) -> SharedRenderContext<'_> {
        preview_render_context(theme)
    }

    fn new_with_motion_policy(
        theme: &dyn ThemeProvider,
        policy: MotionPolicy,
        first_frame_committed: bool,
    ) -> SharedRenderContext<'_> {
        SharedRenderContext::new_with_motion_policy(theme, policy, first_frame_committed)
    }
}

pub(crate) struct Eyebrow;

impl Eyebrow {
    pub(crate) fn from_spec(spec: EyebrowSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::eyebrow(
            &spec,
            &RenderContext::new(theme),
        ))
    }
}

pub(crate) struct Text;

impl Text {
    pub(crate) fn from_spec(spec: TextSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::text(&spec, &RenderContext::new(theme)))
    }

    pub(crate) fn node_from_spec(spec: TextSpec, theme: &GpuiThemeProvider) -> poodle_node::Node {
        poodle_render::text(&spec, &RenderContext::new(theme))
    }
}

pub(crate) struct Skeleton;

impl Skeleton {
    pub(crate) fn from_spec(spec: SkeletonSpec, theme: &GpuiThemeProvider) -> AnyElement {
        let context = RenderContext::new(theme);
        Self::from_spec_with_context(spec, &context)
    }

    pub(crate) fn from_spec_with_context(
        spec: SkeletonSpec,
        context: &SharedRenderContext<'_>,
    ) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::skeleton(&spec, context))
    }
}

pub(crate) struct Spinner;

impl Spinner {
    pub(crate) fn from_spec(spec: SpinnerSpec, theme: &GpuiThemeProvider) -> AnyElement {
        let context = RenderContext::new(theme);
        Self::from_spec_with_context(spec, &context)
    }

    pub(crate) fn from_spec_with_context(
        spec: SpinnerSpec,
        context: &SharedRenderContext<'_>,
    ) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::spinner(&spec, context))
    }
}

pub(crate) struct Avatar;

impl Avatar {
    pub(crate) fn from_spec(spec: AvatarSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::avatar(&spec, &RenderContext::new(theme)))
    }
}

pub(crate) struct StatusIndicator {
    spec: StatusIndicatorSpec,
    theme: GpuiThemeProvider,
    instance_id: Option<String>,
}

impl StatusIndicator {
    pub(crate) fn from_spec(spec: StatusIndicatorSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: None,
        }
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.instance_id = Some(instance_id.into());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node =
            poodle_render::status_indicator(&self.spec, &RenderContext::new(&self.theme));
        if let Some(scope) = self.instance_id {
            let root_id = format!("status-indicator:{scope}");
            node.id = Some(root_id.clone());
            node.runtime_id = Some(root_id.clone());
            if let Some(dot) = node.children.get_mut(0) {
                let dot_id = format!("{root_id}:dot");
                dot.id = Some(dot_id.clone());
                dot.runtime_id = Some(dot_id);
            }
            if let Some(label) = node.children.get_mut(1) {
                let label_id = format!("{root_id}:label");
                label.id = Some(label_id.clone());
                label.runtime_id = Some(label_id);
            }
        }
        node
    }

    pub(crate) fn node_from_spec(
        spec: StatusIndicatorSpec,
        theme: &GpuiThemeProvider,
    ) -> poodle_node::Node {
        poodle_render::status_indicator(&spec, &RenderContext::new(theme))
    }
}

impl IntoElement for StatusIndicator {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Meter;

impl Meter {
    pub(crate) fn from_spec(spec: MeterSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::meter(&spec, &RenderContext::new(theme)))
    }
}

pub(crate) struct Table;

impl Table {
    pub(crate) fn from_spec(spec: TableSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::table(&spec, &RenderContext::new(theme)))
    }
}

pub(crate) struct Rating {
    spec: RatingSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_change: Option<Arc<dyn Fn(Option<f64>) + Send + Sync>>,
}

pub(crate) struct CollapseToggle {
    spec: CollapseToggleSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_toggle: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

impl CollapseToggle {
    pub(crate) fn from_spec(spec: CollapseToggleSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_toggle: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_toggle = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::collapse_toggle(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_toggle,
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-collapse-toggle-{id}"));
        }
        node
    }
}

impl IntoElement for CollapseToggle {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl Rating {
    pub(crate) fn from_spec(
        spec: RatingSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            on_change: None,
        }
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(Option<f64>) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }
}

impl IntoElement for Rating {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::rating(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::RatingHandlers {
                instance_id: self.instance_id,
                on_change: self.on_change,
            },
        ))
    }
}

pub(crate) struct MetaBar {
    spec: MetaBarSpec,
    theme: GpuiThemeProvider,
    children: Vec<(poodle_node::Node, bool)>,
}

impl MetaBar {
    pub(crate) fn from_spec(spec: MetaBarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push((child.into_compat_node(), true));
        self
    }

    pub(crate) fn with_child_sep(mut self, child: impl IntoCompatNode, separator: bool) -> Self {
        self.children.push((child.into_compat_node(), separator));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::meta_bar_sep(&self.spec, &RenderContext::new(&self.theme), self.children)
    }
}

impl IntoCompatNode for MetaBar {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for MetaBar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct MetaItem {
    spec: MetaItemSpec,
    theme: GpuiThemeProvider,
    value: Option<poodle_node::Node>,
}

impl MetaItem {
    pub(crate) fn new(theme: &GpuiThemeProvider) -> Self {
        Self::from_spec(MetaItemSpec::new(), theme)
    }

    pub(crate) fn from_spec(spec: MetaItemSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            value: None,
        }
    }

    pub(crate) fn with_value(mut self, value: impl IntoCompatNode) -> Self {
        self.value = Some(value.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::meta_item(&self.spec, &RenderContext::new(&self.theme), self.value)
    }
}

impl IntoCompatNode for MetaItem {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for MetaItem {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct NavCard {
    spec: NavCardSpec,
    theme: GpuiThemeProvider,
    icon: Option<poodle_node::Node>,
    on_click: Option<Arc<dyn Fn() + Send + Sync>>,
}

pub(crate) struct Callout {
    spec: CallOutSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::CalloutHandlers,
}

impl Callout {
    pub(crate) fn from_spec(spec: CallOutSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::CalloutHandlers::default(),
        }
    }

    pub(crate) fn on_dismiss(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn with_actions(
        mut self,
        actions: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.handlers.actions = Some(std::boxed::Box::new(actions));
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::callout(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl IntoCompatNode for Callout {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Callout {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct RemediationBanner {
    spec: RemediationBannerSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::RemediationBannerHandlers,
}

impl RemediationBanner {
    pub(crate) fn from_spec(spec: RemediationBannerSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::RemediationBannerHandlers::default(),
        }
    }

    pub(crate) fn on_action(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_action = Some(handler);
        self
    }

    pub(crate) fn on_dismiss(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::remediation_banner(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        )
    }
}

impl IntoElement for RemediationBanner {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct StatusBar {
    spec: ShellStatusBarSpec,
    theme: GpuiThemeProvider,
    leading: Vec<poodle_node::Node>,
    trailing: Vec<poodle_node::Node>,
}

pub(crate) struct PageHeader {
    spec: PageHeaderSpec,
    theme: GpuiThemeProvider,
    breadcrumbs: Option<SlotBuilder<'static>>,
    actions: Option<SlotBuilder<'static>>,
    meta: Option<SlotBuilder<'static>>,
}

pub(crate) struct AppHeader {
    spec: AppHeaderSpec,
    theme: GpuiThemeProvider,
    identity: Option<SlotBuilder<'static>>,
    center: Option<SlotBuilder<'static>>,
    actions: Option<SlotBuilder<'static>>,
    utility: Option<SlotBuilder<'static>>,
}

impl AppHeader {
    pub(crate) fn from_spec(spec: AppHeaderSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            identity: None,
            center: None,
            actions: None,
            utility: None,
        }
    }

    pub(crate) fn with_primary_actions(
        mut self,
        actions: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.actions = Some(std::boxed::Box::new(actions));
        self
    }

    pub(crate) fn with_utility_items(
        mut self,
        utility: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.utility = Some(std::boxed::Box::new(utility));
        self
    }

    pub(crate) fn with_center(
        mut self,
        center: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.center = Some(std::boxed::Box::new(center));
        self
    }

    pub(crate) fn with_identity(
        mut self,
        identity: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.identity = Some(std::boxed::Box::new(identity));
        self
    }

    pub(crate) fn with_leading(
        self,
        leading: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.with_identity(leading)
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::app_header(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.identity,
            self.center,
            self.actions,
            self.utility,
        )
    }
}

impl IntoCompatNode for AppHeader {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for AppHeader {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct FilterToolbar {
    spec: FilterToolbarSpec,
    theme: GpuiThemeProvider,
    children: Vec<SlotBuilder<'static>>,
    actions: Option<SlotBuilder<'static>>,
    secondary: Option<SlotBuilder<'static>>,
    on_toggle: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

impl FilterToolbar {
    pub(crate) fn from_spec(spec: FilterToolbarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
            actions: None,
            secondary: None,
            on_toggle: None,
        }
    }

    pub(crate) fn with_child(
        mut self,
        child: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.children.push(std::boxed::Box::new(child));
        self
    }

    pub(crate) fn with_actions(
        mut self,
        actions: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.actions = Some(std::boxed::Box::new(actions));
        self
    }

    pub(crate) fn with_secondary(
        mut self,
        secondary: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.secondary = Some(std::boxed::Box::new(secondary));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::filter_toolbar(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.children,
            self.actions,
            self.secondary,
            self.on_toggle,
        )
    }
}

impl IntoCompatNode for FilterToolbar {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for FilterToolbar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct FormShell {
    spec: FormShellSpec,
    theme: GpuiThemeProvider,
    section_slots: Vec<Option<poodle_node::Node>>,
    actions: Vec<poodle_node::Node>,
}

pub(crate) struct FormLayout {
    spec: FormLayoutSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
    actions: Option<poodle_node::Node>,
}

pub(crate) struct FieldSet {
    spec: FieldSetSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
}

pub(crate) struct ThemeSelect {
    spec: ThemeSelectSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    on_dismiss: Option<Arc<dyn Fn(poodle_node::DismissReason) + Send + Sync>>,
}

pub(crate) struct ModelPicker {
    spec: ModelPickerSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

pub(crate) struct PickerShell {
    spec: PickerShellSpec,
    theme: GpuiThemeProvider,
    toolbar: Option<poodle_node::Node>,
    selection: Option<poodle_node::Node>,
    body: Option<poodle_node::Node>,
    state_content: Option<poodle_node::Node>,
    footer: Option<poodle_node::Node>,
}

pub(crate) struct FormDialog {
    spec: FormDialogSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
    actions: Option<poodle_node::Node>,
    handlers: poodle_render::FormDialogHandlers,
}

pub(crate) struct ScrollShell {
    spec: ScrollShellSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
}

pub(crate) struct Region {
    spec: RegionSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct EmbedPreview {
    spec: EmbedPreviewSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct MediaThumbnail {
    spec: MediaThumbnailSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct MediaPreview {
    spec: MediaPreviewSpec,
    theme: GpuiThemeProvider,
    media_content: Option<SlotBuilder<'static>>,
}

pub(crate) struct CardRadioGroup {
    spec: CardRadioGroupSpec,
    theme: GpuiThemeProvider,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

pub(crate) struct PageLoading {
    spec: PageLoadingSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct MediaPicker {
    spec: MediaPickerSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::MediaPickerHandlers,
}

pub(crate) struct AgentQuestion {
    spec: AgentQuestionSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::AgentQuestionHandlers,
}

pub(crate) struct AgentMessage {
    spec: AgentMessageSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct AgentPlan {
    spec: AgentPlanSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::AgentPlanHandlers,
}

pub(crate) struct AgentPlanRecord {
    spec: AgentPlanRecordSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::AgentPlanRecordHandlers,
}

pub(crate) struct AgentQuestionRecord {
    spec: AgentQuestionRecordSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct AgentSubagent {
    spec: AgentSubagentSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::AgentSubagentHandlers,
}

pub(crate) struct ChangedFiles {
    spec: ChangedFilesSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::ChangedFilesHandlers,
}

pub(crate) struct ToolCall {
    spec: ToolCallSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::ToolCallHandlers,
}

pub(crate) struct ToolCallGroup {
    spec: ToolCallGroupSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::ToolCallGroupHandlers,
}

pub(crate) struct AgentTranscript {
    spec: AgentTranscriptSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::AgentTranscriptHandlers,
    scroll_state: Option<poodle_gpui_node_backend::TrackedScrollState>,
}

pub(crate) struct MediaBrowsePanel {
    spec: MediaBrowsePanelSpec,
    theme: GpuiThemeProvider,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

pub(crate) struct SidebarNav {
    spec: SidebarNavSpec,
    theme: GpuiThemeProvider,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

pub(crate) struct Drawer {
    spec: DrawerSpec,
    theme: GpuiThemeProvider,
    content: Option<poodle_node::Node>,
    actions: Option<poodle_node::Node>,
    on_request_close: Option<Arc<dyn Fn() + Send + Sync>>,
}

pub(crate) struct Dialog {
    spec: DialogSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
    actions: Option<poodle_node::Node>,
    header: Option<poodle_node::Node>,
    footer: Option<poodle_node::Node>,
    on_request_close: Option<Arc<dyn Fn() + Send + Sync>>,
}

pub(crate) struct ToastStack {
    spec: ToastStackSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::ToastStackHandlers,
    motion_policy: MotionPolicy,
    first_frame_committed: bool,
}

pub(crate) struct ToastHost {
    spec: ToastHostSpec,
    stack_spec: ToastStackSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::ToastStackHandlers,
    motion_policy: MotionPolicy,
    first_frame_committed: bool,
}

pub(crate) struct MessageCenter {
    spec: MessageCenterSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::MessageCenterHandlers,
}

pub(crate) struct DebugDialog {
    spec: DebugDialogSpec,
    theme: GpuiThemeProvider,
    open: bool,
    handlers: poodle_render::DebugDialogHandlers,
}

pub(crate) struct ActionDiscoveryPanel {
    spec: ActionDiscoveryPanelSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::ActionDiscoveryPanelHandlers,
}

pub(crate) struct BulkActionBar {
    spec: BulkActionBarSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::BulkActionBarHandlers,
}

pub(crate) struct AgentChatInput {
    spec: AgentChatInputSpec,
    theme: GpuiThemeProvider,
    instance_id: Option<String>,
    selection: (usize, usize),
    is_focused: bool,
    question_children: Vec<poodle_node::Node>,
    plan_children: Vec<poodle_node::Node>,
    toolbar_children: Vec<poodle_node::Node>,
    footer_children: Vec<poodle_node::Node>,
    handlers: poodle_render::AgentChatInputHandlers,
    on_value_change: Option<poodle_node::TextChangeHandler>,
    on_selection_change: Option<Arc<dyn Fn(usize, usize) + Send + Sync>>,
    on_focus_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    on_submit: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_stop: Option<Arc<dyn Fn() + Send + Sync>>,
}

pub(crate) struct FilterBuilder {
    spec: FilterBuilderSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    handlers: poodle_render::FilterBuilderHandlers,
}

pub(crate) struct MarkdownEditor {
    spec: MarkdownEditorSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::MarkdownEditorHandlers,
}

pub(crate) struct EditableList {
    spec: EditableListSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::EditableListHandlers,
}

pub(crate) struct RelationPicker {
    spec: RelationPickerSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::RelationPickerHandlers,
}

#[derive(Clone)]
pub(crate) struct EditableLabel {
    spec: EditableLabelSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    handlers: poodle_render::EditableLabelHandlers,
}

impl EmbedPreview {
    pub(crate) fn from_spec(spec: EmbedPreviewSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::embed_preview(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::EmbedPreviewHandlers::default(),
        )
    }
}

impl IntoCompatNode for EmbedPreview {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for EmbedPreview {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl MediaThumbnail {
    pub(crate) fn from_spec(spec: MediaThumbnailSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::media_thumbnail(&self.spec, &RenderContext::new(&self.theme))
    }
}

impl IntoCompatNode for MediaThumbnail {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for MediaThumbnail {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl MediaPreview {
    pub(crate) fn from_spec(spec: MediaPreviewSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            media_content: None,
        }
    }

    pub(crate) fn with_media_content(
        mut self,
        content: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.media_content = Some(std::boxed::Box::new(content));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::media_preview_with_content(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.media_content,
        )
    }
}

impl IntoCompatNode for MediaPreview {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for MediaPreview {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl CardRadioGroup {
    pub(crate) fn from_spec(spec: CardRadioGroupSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_change: None,
        }
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn with_size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::card_radio_group(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_change,
        )
    }
}

impl IntoElement for CardRadioGroup {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl PageLoading {
    pub(crate) fn from_spec(spec: PageLoadingSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::page_loading(&self.spec, &RenderContext::new(&self.theme), None)
    }
}

impl IntoElement for PageLoading {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl MediaPicker {
    pub(crate) fn from_spec(spec: MediaPickerSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::MediaPickerHandlers::default(),
        }
    }

    pub(crate) fn with_items(mut self, items: Vec<poodle_specs::MediaPickerItem>) -> Self {
        self.spec.items = items;
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_open_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::media_picker(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl AgentQuestion {
    pub(crate) fn from_spec(spec: AgentQuestionSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::AgentQuestionHandlers::default(),
        }
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_select = Some(handler);
        self
    }

    pub(crate) fn on_dismiss(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::agent_question(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl IntoCompatNode for AgentQuestion {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for AgentQuestion {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl AgentMessage {
    pub(crate) fn from_spec(spec: AgentMessageSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for AgentMessage {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::agent_message(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

impl AgentPlan {
    pub(crate) fn from_spec(spec: AgentPlanSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::AgentPlanHandlers::default(),
        }
    }

    pub(crate) fn on_accept(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_accept = Some(handler);
        self
    }

    pub(crate) fn on_revise(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_revise = Some(handler);
        self
    }

    pub(crate) fn on_dismiss(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::agent_plan(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl IntoCompatNode for AgentPlan {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for AgentPlan {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl AgentPlanRecord {
    pub(crate) fn from_spec(spec: AgentPlanRecordSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::AgentPlanRecordHandlers::default(),
        }
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_toggle = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }
}

impl IntoElement for AgentPlanRecord {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::agent_plan_record(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl AgentQuestionRecord {
    pub(crate) fn from_spec(spec: AgentQuestionRecordSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for AgentQuestionRecord {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::agent_question_record(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

impl AgentSubagent {
    pub(crate) fn from_spec(spec: AgentSubagentSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::AgentSubagentHandlers::default(),
        }
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_toggle = Some(handler);
        self
    }

    pub(crate) fn on_open_child(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_open_child = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }
}

impl IntoElement for AgentSubagent {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::agent_subagent(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl ChangedFiles {
    pub(crate) fn from_spec(spec: ChangedFilesSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::ChangedFilesHandlers::default(),
        }
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_toggle = Some(handler);
        self
    }

    pub(crate) fn on_file_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_file_select = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }
}

impl IntoElement for ChangedFiles {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::changed_files(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl ToolCall {
    pub(crate) fn from_spec(spec: ToolCallSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::ToolCallHandlers::default(),
        }
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_toggle = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }
}

impl IntoElement for ToolCall {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::tool_call(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl ToolCallGroup {
    pub(crate) fn from_spec(spec: ToolCallGroupSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::ToolCallGroupHandlers::default(),
        }
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_toggle = Some(handler);
        self
    }

    pub(crate) fn on_call_toggle(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_call_toggle = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }
}

impl IntoElement for ToolCallGroup {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::tool_call_group(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl AgentTranscript {
    pub(crate) fn from_spec(spec: AgentTranscriptSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::AgentTranscriptHandlers::default(),
            scroll_state: None,
        }
    }

    pub(crate) fn on_tool_run_toggle(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_tool_run_toggle = Some(handler);
        self
    }

    pub(crate) fn on_tool_call_toggle(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_tool_call_toggle = Some(handler);
        self
    }

    pub(crate) fn on_changed_files_toggle(
        mut self,
        handler: Arc<dyn Fn(&str) + Send + Sync>,
    ) -> Self {
        self.handlers.on_changed_files_toggle = Some(handler);
        self
    }

    pub(crate) fn on_file_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_file_select = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn with_scroll_state(
        mut self,
        scroll_state: poodle_gpui_node_backend::TrackedScrollState,
    ) -> Self {
        self.scroll_state = Some(scroll_state);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::agent_transcript(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl IntoCompatNode for AgentTranscript {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for AgentTranscript {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let Self {
            spec,
            theme,
            handlers,
            scroll_state,
        } = self;
        let instance_id = handlers.instance_id.clone();
        let ctx = RenderContext::new(&theme);
        let content = poodle_render::agent_transcript(&spec, &ctx, handlers);
        let Some(scroll_state) = scroll_state else {
            return poodle_gpui_node_backend::to_gpui(&content);
        };

        let root_id =
            poodle_render::agent_transcript::agent_transcript_root_id(instance_id.as_deref());
        let mut jump = poodle_render::agent_transcript::agent_transcript_jump(
            &spec,
            &ctx,
            Some(scroll_state.jump_handler()),
        );
        jump.runtime_id = Some(format!("{root_id}:jump-control"));
        let viewport_id = format!("{root_id}:viewport");
        let jump_id = format!("{root_id}:jump");
        poodle_gpui_node_backend::tracked_vertical_scroll(
            &content,
            &jump,
            &scroll_state,
            poodle_gpui_node_backend::TrackedScrollOptions {
                viewport_id: &viewport_id,
                jump_id: &jump_id,
                pin_threshold: spec.pin_threshold,
                auto_follow: spec.is_auto_scroll,
                is_empty: spec.is_empty(),
            },
        )
    }
}

impl MediaBrowsePanel {
    pub(crate) fn from_spec(spec: MediaBrowsePanelSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_select: None,
        }
    }
}

impl IntoElement for MediaBrowsePanel {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::media_browse_panel(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_select,
        ))
    }
}

impl SidebarNav {
    pub(crate) fn from_spec(spec: SidebarNavSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_change: None,
        }
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }
}

impl IntoElement for SidebarNav {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::sidebar_nav(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_change,
        ))
    }
}

impl ToastStack {
    pub(crate) fn from_spec(spec: ToastStackSpec, theme: &GpuiThemeProvider) -> Self {
        let motion = PreviewMotionState::current();
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::ToastStackHandlers::default(),
            motion_policy: motion.motion_policy,
            first_frame_committed: motion.first_frame_committed,
        }
    }

    pub(crate) fn from_spec_with_context(
        spec: ToastStackSpec,
        theme: &GpuiThemeProvider,
        context: &SharedRenderContext<'_>,
    ) -> Self {
        let mut stack = Self::from_spec(spec, theme);
        stack.motion_policy = context.motion_policy();
        stack.first_frame_committed = context.first_frame_committed();
        stack
    }

    pub(crate) fn with_size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn on_dismiss(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn on_action(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_action = Some(handler);
        self
    }
}

impl IntoElement for ToastStack {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let context = RenderContext::new_with_motion_policy(
            &self.theme,
            self.motion_policy,
            self.first_frame_committed,
        );
        poodle_gpui_node_backend::to_gpui(&poodle_render::toast_stack(
            &self.spec,
            &context,
            self.handlers,
        ))
    }
}

impl ToastHost {
    pub(crate) fn from_spec(spec: ToastHostSpec, theme: &GpuiThemeProvider) -> Self {
        let motion = PreviewMotionState::current();
        Self {
            spec,
            stack_spec: ToastStackSpec::new(),
            theme: theme.clone(),
            handlers: poodle_render::ToastStackHandlers::default(),
            motion_policy: motion.motion_policy,
            first_frame_committed: motion.first_frame_committed,
        }
    }

    pub(crate) fn from_spec_with_context(
        spec: ToastHostSpec,
        theme: &GpuiThemeProvider,
        context: &SharedRenderContext<'_>,
    ) -> Self {
        let mut host = Self::from_spec(spec, theme);
        host.motion_policy = context.motion_policy();
        host.first_frame_committed = context.first_frame_committed();
        host
    }

    pub(crate) fn toasts(mut self, toasts: Vec<poodle_specs::Toast>) -> Self {
        self.stack_spec.toasts = toasts;
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn on_dismiss(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn on_action(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_action = Some(handler);
        self
    }
}

impl IntoElement for ToastHost {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let context = RenderContext::new_with_motion_policy(
            &self.theme,
            self.motion_policy,
            self.first_frame_committed,
        );
        poodle_gpui_node_backend::to_gpui(&poodle_render::toast_host(
            &self.spec,
            &context,
            &self.stack_spec,
            self.handlers,
        ))
    }
}

impl MessageCenter {
    pub(crate) fn from_spec(spec: MessageCenterSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::MessageCenterHandlers::default(),
        }
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_open_change = Some(handler);
        self
    }

    pub(crate) fn on_item_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_item_select = Some(handler);
        self
    }

    pub(crate) fn on_read_change(mut self, handler: Arc<dyn Fn(&str, bool) + Send + Sync>) -> Self {
        self.handlers.on_read_change = Some(handler);
        self
    }

    pub(crate) fn on_remove(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_remove = Some(handler);
        self
    }

    pub(crate) fn on_mark_all_read(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_mark_all_read = Some(handler);
        self
    }
}

impl IntoElement for MessageCenter {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let instance = self.handlers.instance_id.clone();
        let surface_id = instance
            .as_deref()
            .map(|scope| format!("message-center:{scope}:surface"))
            .unwrap_or_else(|| "message-center:surface".to_owned());
        let trigger_id = instance
            .as_deref()
            .map(|scope| format!("message-center:{scope}:trigger"))
            .unwrap_or_else(|| "message-center:trigger".to_owned());
        let host = self.handlers.on_open_change.clone();
        let current_open = self.spec.current_open();
        let run_machine = {
            use poodle_headless::popover::{
                popover_transition, PopoverContext, PopoverEffect, PopoverEvent,
                PopoverInitialFocus, PopoverState,
            };
            let surface_id = surface_id.clone();
            let trigger_id = trigger_id.clone();
            move |event: PopoverEvent| {
                let (_, effects) = popover_transition(
                    if current_open {
                        PopoverState::Open
                    } else {
                        PopoverState::Closed
                    },
                    PopoverContext {
                        disabled: false,
                        dismiss_on_outside_interact: true,
                        initial_focus: PopoverInitialFocus::Content,
                    },
                    event,
                );
                for effect in effects {
                    match effect {
                        PopoverEffect::EmitOpenChange { open } => {
                            if let Some(handler) = &host {
                                handler(open);
                            }
                        }
                        PopoverEffect::FocusOnOpen { strategy } => {
                            if strategy == PopoverInitialFocus::Content {
                                poodle_gpui_node_backend::request_focus(&surface_id);
                            }
                        }
                        PopoverEffect::RestoreTriggerFocus => {
                            poodle_gpui_node_backend::request_focus(&trigger_id);
                        }
                    }
                }
            }
        };
        let mut handlers = self.handlers;
        handlers.on_open_change = Some(Arc::new(move |open| {
            run_machine(if open {
                poodle_headless::popover::PopoverEvent::Open
            } else {
                poodle_headless::popover::PopoverEvent::Close
            });
        }));
        poodle_gpui_node_backend::to_gpui(&poodle_render::message_center(
            &self.spec,
            &RenderContext::new(&self.theme),
            handlers,
        ))
    }
}

impl DebugDialog {
    pub(crate) fn from_spec(spec: DebugDialogSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            open: false,
            handlers: poodle_render::DebugDialogHandlers::default(),
        }
    }

    pub(crate) fn open(mut self, open: bool) -> Self {
        self.open = open;
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_open_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::debug_dialog_with_state(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.open,
            self.handlers,
        )
    }
}

impl IntoCompatNode for DebugDialog {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for DebugDialog {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl ActionDiscoveryPanel {
    pub(crate) fn from_spec(spec: ActionDiscoveryPanelSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::ActionDiscoveryPanelHandlers::default(),
        }
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.handlers.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_select = Some(handler);
        self
    }
}

impl IntoElement for ActionDiscoveryPanel {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::action_discovery_panel(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl BulkActionBar {
    pub(crate) fn from_spec(spec: BulkActionBarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::BulkActionBarHandlers::default(),
        }
    }

    pub(crate) fn on_action(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_action = Some(handler);
        self
    }

    pub(crate) fn on_clear(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_clear = Some(handler);
        self
    }

    pub(crate) fn on_select_all(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_select_all = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::bulk_action_bar(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl IntoCompatNode for BulkActionBar {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for BulkActionBar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl AgentChatInput {
    pub(crate) fn from_spec(spec: AgentChatInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: None,
            selection: (0, 0),
            is_focused: false,
            question_children: Vec::new(),
            plan_children: Vec::new(),
            toolbar_children: Vec::new(),
            footer_children: Vec::new(),
            handlers: poodle_render::AgentChatInputHandlers::default(),
            on_value_change: None,
            on_selection_change: None,
            on_focus_change: None,
            on_submit: None,
            on_stop: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.instance_id = Some(id.into());
        self
    }

    pub(crate) fn with_selection(mut self, start: usize, end: usize) -> Self {
        self.selection = (start, end);
        self
    }

    pub(crate) fn with_is_focused(mut self, focused: bool) -> Self {
        self.is_focused = focused;
        self
    }

    pub(crate) fn on_value_change(
        mut self,
        handler: impl Fn(&str) + Send + Sync + 'static,
    ) -> Self {
        self.on_value_change = Some(Arc::new(handler));
        self
    }

    pub(crate) fn on_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.on_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_focus_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_focus_change = Some(handler);
        self
    }

    pub(crate) fn on_submit(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_submit = Some(handler);
        self
    }

    pub(crate) fn on_stop(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_stop = Some(handler);
        self
    }

    pub(crate) fn question_child(mut self, child: impl IntoCompatNode) -> Self {
        self.question_children.push(child.into_compat_node());
        self
    }

    pub(crate) fn plan_child(mut self, child: impl IntoCompatNode) -> Self {
        self.plan_children.push(child.into_compat_node());
        self
    }

    pub(crate) fn toolbar_child(mut self, child: impl IntoCompatNode) -> Self {
        self.toolbar_children.push(child.into_compat_node());
        self
    }

    pub(crate) fn footer_child(mut self, child: impl IntoCompatNode) -> Self {
        self.footer_children.push(child.into_compat_node());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let Self {
            spec,
            theme,
            instance_id,
            selection,
            is_focused,
            question_children,
            plan_children,
            toolbar_children,
            footer_children,
            mut handlers,
            on_value_change,
            on_selection_change,
            on_focus_change,
            on_submit,
            on_stop,
        } = self;

        let Some(instance_id) = instance_id else {
            return poodle_render::agent_chat_input(
                &spec,
                &RenderContext::new(&theme),
                question_children,
                plan_children,
                toolbar_children,
                footer_children,
                handlers,
            );
        };

        let submit_value = spec.value.clone();
        handlers.on_action = if spec.is_busy() {
            on_stop
                .clone()
                .map(|handler| Arc::new(move || handler()) as Arc<dyn Fn() + Send + Sync>)
        } else if spec.can_submit() {
            on_submit.clone().map(move |handler| {
                Arc::new(move || handler(&submit_value)) as Arc<dyn Fn() + Send + Sync>
            })
        } else {
            None
        };

        let has_question = spec.status == poodle_specs::AgentChatStatus::Questioning
            && !question_children.is_empty();
        let has_plan = spec.status == poodle_specs::AgentChatStatus::ReviewingPlan
            && !plan_children.is_empty();
        let ctx = RenderContext::new(&theme);
        let mut node = poodle_render::agent_chat_input(
            &spec,
            &ctx,
            question_children,
            plan_children,
            toolbar_children,
            footer_children,
            handlers,
        );
        node.id = Some(format!("agent-chat-input:{instance_id}"));

        let mut editor_spec = TextInputSpec::new()
            .with_id(format!("agent-chat-input-{instance_id}-editor"))
            .with_aria_label(&spec.aria_label)
            .with_value(&spec.value)
            .with_placeholder(spec.effective_placeholder())
            .with_selection(selection.0, selection.1)
            .with_is_focused(is_focused)
            .with_disabled(spec.is_disabled)
            .with_read_only(spec.is_read_only)
            .with_size_role(spec.size_role);
        if let Some(max_length) = spec.max_length {
            editor_spec = editor_spec.with_max_length(max_length);
        }
        if let Some(size) = spec.size {
            editor_spec = editor_spec.with_size(size);
        }
        if let Some(density) = spec.density {
            editor_spec = editor_spec.with_density(density);
        }

        let submit_spec = spec.clone();
        let input_submit = on_submit.map(|handler| {
            Arc::new(move || {
                let intent = submit_spec.resolve_submit_intent(
                    poodle_specs::ComposerKey::Enter,
                    poodle_specs::ComposerKeyModifiers::default(),
                );
                if submit_spec.accepts_submit(intent) {
                    handler(&submit_spec.value);
                }
            }) as Arc<dyn Fn() + Send + Sync>
        });
        let input_cancel = if spec.is_busy() {
            on_stop.map(|handler| Arc::new(move || handler()) as Arc<dyn Fn() + Send + Sync>)
        } else {
            None
        };
        let mut editor = poodle_render::text_input_with_handlers(
            &editor_spec,
            &ctx,
            poodle_render::TextInputHandlers {
                on_change: on_value_change,
                on_selection_change,
                on_focus_change,
                on_submit: input_submit,
                on_cancel: input_cancel,
                on_clear: None,
                ..Default::default()
            },
        );
        let effective_size = ctx.resolve_size(spec.size, spec.size_role);
        let line_height =
            poodle_render::presentation::rem_to_px(spec.editor_font_rem(effective_size)) * 1.5;
        editor.style.descriptor.background = None;
        editor.style.descriptor.border.width = 0.0;
        editor.style.descriptor.layout.height = poodle_node::LayoutSizing::Constrained {
            min: Some(line_height * spec.min_rows.max(1) as f32),
            max: Some(line_height * spec.max_rows.max(spec.min_rows.max(1)) as f32),
        };
        editor.style.descriptor.layout.spacing.padding = poodle_node::LayoutEdges::ZERO;
        editor.style.hover = None;
        editor.style.focus = None;
        editor.style.font_family = Some(poodle_node::FontFamily::Sans);
        editor.style.text_size = Some(poodle_render::presentation::rem_to_px(
            spec.editor_font_rem(effective_size),
        ));
        editor.style.descriptor.text_color = Some(ctx.theme().resolve_color(spec.text_token()));
        let editor_value_id = format!("poodle-input-agent-chat-input-{instance_id}-editor-value");
        let editor_value = editor
            .children
            .first_mut()
            .and_then(|inner| {
                inner
                    .children
                    .iter_mut()
                    .find(|child| child.id.as_deref() == Some(editor_value_id.as_str()))
            })
            .expect("AgentChatInput TextInput value");
        let editor_color = if spec.value.is_empty() {
            let base = ctx.theme().resolve_color(spec.placeholder_token());
            poodle_render::color::with_alpha(
                base,
                base.3
                    * ctx
                        .theme()
                        .resolve_opacity(spec.placeholder_opacity_token())
                    * spec.placeholder_opacity_ratio(),
            )
        } else {
            ctx.theme().resolve_color(spec.text_token())
        };
        editor_value.style.descriptor.text_color = Some(editor_color);
        editor_value.style.font_family = Some(poodle_node::FontFamily::Sans);
        editor_value.style.text_size = Some(poodle_render::presentation::rem_to_px(
            spec.editor_font_rem(effective_size),
        ));

        let editor_index = usize::from(has_question)
            + usize::from(has_plan)
            + usize::from(!spec.attachments.is_empty());
        let field = node.children.first_mut().expect("AgentChatInput field");
        field.id = Some(format!("agent-chat-input:{instance_id}:field"));
        if !spec.attachments.is_empty() {
            let attachments_index = usize::from(has_question) + usize::from(has_plan);
            let attachments = &mut field.children[attachments_index];
            attachments.id = Some(format!("agent-chat-input:{instance_id}:attachments"));
            for (attachment, attachment_spec) in
                attachments.children.iter_mut().zip(spec.attachments.iter())
            {
                attachment.id = Some(format!(
                    "agent-chat-input:{instance_id}:attachment:{}",
                    attachment_spec.id
                ));
            }
        }
        field.children[editor_index] = editor;

        let toolbar = field.children.last_mut().expect("AgentChatInput toolbar");
        toolbar.id = Some(format!("agent-chat-input:{instance_id}:toolbar"));
        let leading = toolbar
            .children
            .first_mut()
            .expect("AgentChatInput leading controls");
        leading.id = Some(format!("agent-chat-input:{instance_id}:leading"));
        let trailing = toolbar
            .children
            .last_mut()
            .expect("AgentChatInput trailing controls");
        trailing.id = Some(format!("agent-chat-input:{instance_id}:trailing"));
        let mut action_spec = ButtonSpec::new()
            .with_variant(poodle_specs::ButtonVariant::Primary)
            .with_leading_icon(spec.action_icon())
            .with_aria_label(spec.action_aria_label())
            .with_disabled(!spec.can_submit())
            .with_size(effective_size)
            .with_density(ctx.resolve_density(spec.density));
        if spec.is_busy() {
            action_spec = action_spec.with_tone(poodle_specs::ButtonTone::Danger);
        }
        let mut action = poodle_render::button(
            &action_spec,
            &ctx,
            trailing
                .children
                .last()
                .and_then(|current| current.interaction.on_activate.clone()),
        );
        let action_box =
            poodle_render::presentation::rem_to_px(spec.action_size_rem(effective_size));
        action.id = Some(format!("agent-chat-input:{instance_id}:action"));
        action.style.descriptor.layout.width = poodle_node::LayoutSizing::Fixed(action_box);
        action.style.descriptor.layout.height = poodle_node::LayoutSizing::Fixed(action_box);
        action.style.descriptor.layout.spacing.padding = poodle_node::LayoutEdges::ZERO;
        action.style.descriptor.border.width = 0.0;
        action.style.min_width = None;
        action.style.descriptor.corner_radii.top_left = action_box * 0.5;
        action.style.descriptor.corner_radii.top_right = action_box * 0.5;
        action.style.descriptor.corner_radii.bottom_right = action_box * 0.5;
        action.style.descriptor.corner_radii.bottom_left = action_box * 0.5;
        action.style.descriptor.background =
            Some(ctx.theme().resolve_color(spec.action_fill_token()));
        action.style.descriptor.text_color =
            Some(ctx.theme().resolve_color(spec.action_text_token()));
        action.style.hover = Some(poodle_node::StylePatch {
            background: Some(poodle_render::color::mix_srgb(
                ctx.theme().resolve_color(spec.action_fill_token()),
                poodle_render::color::WHITE,
                0.88,
            )),
            border_color: None,
            text_color: None,
            opacity: None,
        });
        // The field owns the visible focus ring, but the action still needs a
        // backend focus handle so the accessibility projection can attribute
        // focus after real input dispatch.
        action.style.focus_ring = None;
        action.style.focus = Some(poodle_node::StylePatch::default());
        action
            .roles
            .insert("state".to_owned(), spec.action_state().to_owned());
        if let Some(icon) = action.children.iter_mut().find_map(|wrapper| {
            wrapper
                .children
                .iter_mut()
                .find(|child| matches!(&child.kind, poodle_node::NodeKind::Icon { .. }))
        }) {
            icon.style.descriptor.text_color =
                Some(ctx.theme().resolve_color(spec.action_text_token()));
        }
        *trailing.children.last_mut().expect("AgentChatInput action") = action;

        if node.children.len() > 1 {
            node.children[1].id = Some(format!("agent-chat-input:{instance_id}:footer"));
        }

        node
    }
}

impl IntoElement for AgentChatInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl IntoCompatNode for AgentChatInput {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl FilterBuilder {
    pub(crate) fn from_spec(
        spec: FilterBuilderSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            handlers: poodle_render::FilterBuilderHandlers::default(),
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for FilterBuilder {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::filter_builder(
            &self.spec,
            &RenderContext::new(&self.theme),
            &self.instance_id,
            &self.handlers,
        ))
    }
}

impl MarkdownEditor {
    pub(crate) fn from_spec(spec: MarkdownEditorSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::MarkdownEditorHandlers::default(),
        }
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_change = Some(handler);
        self
    }

    pub(crate) fn on_mode_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_mode_change = Some(handler);
        self
    }
}

impl IntoElement for MarkdownEditor {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::markdown_editor_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl EditableList {
    pub(crate) fn new(theme: &GpuiThemeProvider, instance_id: impl Into<String>) -> Self {
        Self::from_spec(EditableListSpec::new(), theme, instance_id)
    }

    pub(crate) fn from_spec(
        spec: EditableListSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::EditableListHandlers::new(instance_id),
        }
    }

    pub(crate) fn aria_label(mut self, label: impl Into<String>) -> Self {
        self.spec.aria_label = label.into();
        self
    }

    pub(crate) fn add_label(mut self, label: impl Into<String>) -> Self {
        self.spec.add_label = label.into();
        self
    }

    pub(crate) fn placeholder(mut self, value: impl Into<String>) -> Self {
        self.spec.placeholder = value.into();
        self
    }

    pub(crate) fn items(mut self, values: Vec<String>) -> Self {
        let items = values
            .into_iter()
            .enumerate()
            .map(|(index, value)| {
                poodle_specs::EditableListItem::new(format!("item-{index}")).with_label(value)
            })
            .collect();
        self.spec = self.spec.with_items(items);
        self
    }

    pub(crate) fn editable(mut self, value: bool) -> Self {
        self.spec.is_editable = value;
        self
    }

    pub(crate) fn removable(mut self, value: bool) -> Self {
        self.spec.is_removable = value;
        self
    }

    pub(crate) fn reorderable(mut self, value: bool) -> Self {
        self.spec.is_reorderable = value;
        self
    }

    pub(crate) fn max_items(mut self, value: usize) -> Self {
        self.spec.max_items = Some(value);
        self
    }

    pub(crate) fn dirty(mut self, value: bool) -> Self {
        self.spec.is_dirty = value;
        self
    }

    pub(crate) fn submitting(mut self, value: bool) -> Self {
        self.spec.is_submitting = value;
        self
    }

    pub(crate) fn error_message(mut self, value: impl Into<String>) -> Self {
        self.spec.error_message = Some(value.into());
        self
    }

    pub(crate) fn info_message(mut self, value: impl Into<String>) -> Self {
        self.spec.info_message = Some(value.into());
        self
    }

    pub(crate) fn disabled(mut self, value: bool) -> Self {
        self.spec.is_disabled = value;
        self
    }

    pub(crate) fn with_size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for EditableList {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::editable_list(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl RelationPicker {
    pub(crate) fn from_spec(
        spec: RelationPickerSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::RelationPickerHandlers::new(instance_id),
        }
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_select = Some(handler);
        self
    }

    pub(crate) fn on_drill_enter(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_drill_enter = Some(handler);
        self
    }

    pub(crate) fn on_breadcrumb_click(mut self, handler: Arc<dyn Fn(usize) + Send + Sync>) -> Self {
        self.handlers.on_breadcrumb_click = Some(handler);
        self
    }
}

impl IntoElement for RelationPicker {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::relation_picker(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

impl EditableLabel {
    pub(crate) fn from_spec(spec: EditableLabelSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            handlers: poodle_render::EditableLabelHandlers::default(),
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_change = Some(handler);
        self
    }

    pub(crate) fn on_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.handlers.on_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_commit(mut self, handler: Arc<dyn Fn(&str, &str) + Send + Sync>) -> Self {
        self.handlers.on_commit = Some(handler);
        self
    }

    pub(crate) fn on_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_cancel = Some(handler);
        self
    }

    pub(crate) fn on_edit_start(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_edit_start = Some(handler);
        self
    }

    pub(crate) fn on_restore_display_focus(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_restore_display_focus = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::editable_label_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-editable-label-{id}"));
        }
        node
    }
}

impl IntoElement for EditableLabel {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl IntoCompatNode for EditableLabel {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl Dialog {
    pub(crate) fn from_spec(spec: DialogSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
            actions: None,
            header: None,
            footer: None,
            on_request_close: None,
        }
    }

    pub(crate) fn on_request_close(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_request_close = Some(handler);
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_request_close = Some(Arc::new(move || handler(false)));
        self
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.children.push(content.into_compat_node());
        self
    }

    pub(crate) fn with_actions(mut self, actions: impl IntoCompatNode) -> Self {
        self.actions = Some(actions.into_compat_node());
        self
    }

    pub(crate) fn with_header(mut self, header: impl IntoCompatNode) -> Self {
        self.header = Some(header.into_compat_node());
        self
    }

    pub(crate) fn with_footer(mut self, footer: impl IntoCompatNode) -> Self {
        self.footer = Some(footer.into_compat_node());
        self
    }

    pub(crate) fn into_node(self) -> poodle_node::Node {
        poodle_render::dialog_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.children,
            self.actions,
            self.header,
            self.footer,
            self.on_request_close,
        )
    }
}

impl IntoCompatNode for Dialog {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Dialog {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl Drawer {
    pub(crate) fn from_spec(spec: DrawerSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            content: None,
            actions: None,
            on_request_close: None,
        }
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn with_actions(mut self, actions: impl IntoCompatNode) -> Self {
        self.actions = Some(actions.into_compat_node());
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_request_close = Some(Arc::new(move || handler(false)));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::drawer(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.content,
            self.actions,
            self.on_request_close,
        )
    }
}

impl IntoCompatNode for Drawer {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Drawer {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl IntoElement for MediaPicker {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl Region {
    pub(crate) fn from_spec(spec: RegionSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::region(&self.spec, &RenderContext::new(&self.theme))
    }
}

impl IntoCompatNode for Region {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Region {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl ScrollShell {
    pub(crate) fn from_spec(spec: ScrollShellSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::scroll_shell(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.children,
            None,
        )
    }
}

impl IntoCompatNode for ScrollShell {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ScrollShell {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl FormDialog {
    pub(crate) fn new(theme: &GpuiThemeProvider) -> Self {
        Self::from_spec(FormDialogSpec::default(), theme)
    }

    pub(crate) fn from_spec(spec: FormDialogSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
            actions: None,
            handlers: poodle_render::FormDialogHandlers::default(),
        }
    }

    pub(crate) fn title(mut self, value: impl Into<String>) -> Self {
        self.spec.title = value.into();
        self
    }

    pub(crate) fn description(mut self, value: impl Into<String>) -> Self {
        self.spec.description = Some(value.into());
        self
    }

    pub(crate) fn subtitle(mut self, value: impl Into<String>) -> Self {
        self.spec.subtitle = Some(value.into());
        self
    }

    pub(crate) fn submit_label(mut self, value: impl Into<String>) -> Self {
        self.spec.submit_label = value.into();
        self
    }

    pub(crate) fn cancel_label(mut self, value: impl Into<String>) -> Self {
        self.spec.cancel_label = value.into();
        self
    }

    pub(crate) fn submitting(mut self, value: bool) -> Self {
        self.spec.is_submitting = value;
        self
    }

    pub(crate) fn error_message(mut self, value: impl Into<String>) -> Self {
        self.spec.error = Some(value.into());
        self
    }

    pub(crate) fn bare(mut self, value: bool) -> Self {
        self.spec.is_bare = value;
        self
    }

    pub(crate) fn show_default_actions(mut self, value: bool) -> Self {
        self.spec.show_default_actions = value;
        self
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    pub(crate) fn with_actions(mut self, actions: impl IntoCompatNode) -> Self {
        self.actions = Some(actions.into_compat_node());
        self
    }

    pub(crate) fn on_submit(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_submit = Some(handler);
        self
    }

    pub(crate) fn on_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_cancel = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::form_dialog(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.children,
            self.actions,
            self.handlers,
        )
    }
}

impl IntoCompatNode for FormDialog {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for FormDialog {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl PickerShell {
    pub(crate) fn from_spec(spec: PickerShellSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            toolbar: None,
            selection: None,
            body: None,
            state_content: None,
            footer: None,
        }
    }

    pub(crate) fn with_toolbar(mut self, toolbar: impl IntoCompatNode) -> Self {
        self.toolbar = Some(toolbar.into_compat_node());
        self
    }

    pub(crate) fn with_search(self, search: impl IntoCompatNode) -> Self {
        self.with_toolbar(search)
    }

    pub(crate) fn with_body(mut self, body: impl IntoCompatNode) -> Self {
        self.body = Some(body.into_compat_node());
        self
    }

    pub(crate) fn with_results(self, results: impl IntoCompatNode) -> Self {
        self.with_body(results)
    }

    pub(crate) fn with_footer(mut self, footer: impl IntoCompatNode) -> Self {
        self.footer = Some(footer.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::picker_shell(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.toolbar,
            self.selection,
            self.body,
            self.state_content,
            self.footer,
        )
    }
}

impl IntoCompatNode for PickerShell {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for PickerShell {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl ModelPicker {
    pub(crate) fn from_spec(
        spec: ModelPickerSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            on_change: None,
            on_open_change: None,
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_open_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let trigger_id =
            poodle_render::select_trigger_focus_id(&format!("model-picker:{}", self.instance_id));
        let is_open = self.spec.is_open;
        let is_disabled = self.spec.is_disabled;
        let dismiss_on_outside = self.spec.dismiss_on_outside_interact;
        let mut node = poodle_render::model_picker(
            &self.spec,
            &RenderContext::new(&self.theme),
            &self.instance_id,
            self.on_change,
        );
        if let Some(handler) = self.on_open_change {
            if !is_disabled {
                let trigger = node
                    .children
                    .first_mut()
                    .filter(|trigger| trigger.runtime_id.as_deref() == Some(trigger_id.as_str()))
                    .expect("ModelPicker renderer keeps the composed Select trigger first");
                let activate = Arc::clone(&handler);
                trigger.interaction.on_activate = Some(Arc::new(move || activate(!is_open)));
                let submit = Arc::clone(&handler);
                trigger.interaction.on_submit = Some(Arc::new(move || submit(!is_open)));
                if is_open {
                    trigger.interaction.on_dismiss = Some(Arc::new(move |reason| {
                        if reason != poodle_node::DismissReason::Outside || dismiss_on_outside {
                            handler(false);
                        }
                    }));
                }
            }
        }
        node
    }
}

impl IntoCompatNode for ModelPicker {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ModelPicker {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl ThemeSelect {
    pub(crate) fn from_spec(spec: ThemeSelectSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: String::new(),
            on_change: None,
            on_open_change: None,
            on_dismiss: None,
        }
    }

    /// Lifetime-stable scope for the mounted trigger, surface and tiles.
    pub(crate) fn with_instance_id(mut self, id: impl Into<String>) -> Self {
        self.instance_id = id.into();
        self
    }

    pub(crate) fn on_dismiss(
        mut self,
        handler: Arc<dyn Fn(poodle_node::DismissReason) + Send + Sync>,
    ) -> Self {
        self.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    /// Fires with the open state the trigger is moving to; `is_open` is
    /// controlled, so the host flips the spec.
    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_open_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::theme_select_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::ThemeSelectHandlers {
                instance_id: self.instance_id,
                on_change: self.on_change,
                on_open_change: self.on_open_change,
                on_dismiss: self.on_dismiss,
            },
        )
    }
}

impl IntoCompatNode for ThemeSelect {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ThemeSelect {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl FieldSet {
    pub(crate) fn from_spec(spec: FieldSetSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::field_set(&self.spec, &RenderContext::new(&self.theme), self.children)
    }
}

impl IntoCompatNode for FieldSet {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for FieldSet {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl FormLayout {
    pub(crate) fn new(theme: &GpuiThemeProvider) -> Self {
        Self::from_spec(FormLayoutSpec::new(), theme)
    }

    pub(crate) fn from_spec(spec: FormLayoutSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
            actions: None,
        }
    }

    pub(crate) fn description(mut self, value: impl Into<String>) -> Self {
        self.spec.description = Some(value.into());
        self
    }

    pub(crate) fn error(mut self, value: impl Into<String>) -> Self {
        self.spec.error = Some(value.into());
        self
    }

    pub(crate) fn success(mut self, value: impl Into<String>) -> Self {
        self.spec.success = Some(value.into());
        self
    }

    pub(crate) fn columns(mut self, value: usize) -> Self {
        self.spec.columns = value as u32;
        self
    }

    pub(crate) fn with_field_error(
        mut self,
        field: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        self.spec.field_errors.push((field.into(), message.into()));
        self
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    pub(crate) fn with_actions(mut self, actions: impl IntoCompatNode) -> Self {
        self.actions = Some(actions.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::form_layout(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.children,
            self.actions,
        )
    }
}

impl IntoCompatNode for FormLayout {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for FormLayout {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl FormShell {
    pub(crate) fn from_spec(spec: FormShellSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            section_slots: Vec::new(),
            actions: Vec::new(),
        }
    }

    pub(crate) fn with_section_slot(mut self, slot: impl IntoCompatNode) -> Self {
        self.section_slots.push(Some(slot.into_compat_node()));
        self
    }

    pub(crate) fn with_action(mut self, action: impl IntoCompatNode) -> Self {
        self.actions.push(action.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let actions = if self.actions.is_empty() {
            None
        } else {
            let mut row = poodle_node::Node::container();
            row.style.descriptor.layout.direction = poodle_node::LayoutDirection::Row;
            row.style.descriptor.layout.alignment.cross = poodle_node::CrossAxisAlignment::Center;
            row.style.descriptor.layout.spacing.gap = self.theme.resolve_space("space.inline.sm");
            row.style.descriptor.layout.spacing.padding.top =
                self.theme.resolve_space("space.stack.sm");
            Some(self.actions.into_iter().fold(row, poodle_node::Node::child))
        };
        poodle_render::form_shell(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.section_slots,
            actions,
        )
    }
}

impl IntoCompatNode for FormShell {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for FormShell {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl PageHeader {
    pub(crate) fn from_spec(spec: PageHeaderSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            breadcrumbs: None,
            actions: None,
            meta: None,
        }
    }

    pub(crate) fn with_breadcrumbs(
        mut self,
        breadcrumbs: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.breadcrumbs = Some(std::boxed::Box::new(breadcrumbs));
        self
    }

    pub(crate) fn with_actions(
        mut self,
        actions: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.actions = Some(std::boxed::Box::new(actions));
        self
    }

    pub(crate) fn with_meta(
        mut self,
        meta: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.meta = Some(std::boxed::Box::new(meta));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::page_header(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.breadcrumbs,
            self.actions,
            self.meta,
        )
    }
}

impl IntoCompatNode for PageHeader {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for PageHeader {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Toolbar {
    spec: ToolbarSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
}

impl Toolbar {
    pub(crate) fn from_spec(spec: ToolbarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::toolbar(&self.spec, &RenderContext::new(&self.theme), self.children)
    }
}

impl IntoCompatNode for Toolbar {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Toolbar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct OrderBy {
    spec: OrderBySpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_direction_toggle: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_remove: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl OrderBy {
    pub(crate) fn from_spec(
        spec: OrderBySpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            on_direction_toggle: None,
            on_remove: None,
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::order_by(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::OrderByHandlers {
                on_direction_toggle: self.on_direction_toggle,
                on_remove: self.on_remove,
                ..poodle_render::OrderByHandlers::new(self.instance_id)
            },
        )
    }
}

impl IntoCompatNode for OrderBy {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for OrderBy {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct RefSelect {
    spec: RefSelectSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::RefSelectHandlers,
}

pub(crate) struct FormActions {
    spec: FormActionsSpec,
    theme: GpuiThemeProvider,
    danger: Vec<poodle_node::Node>,
    actions: Vec<poodle_node::Node>,
}

impl FormActions {
    pub(crate) fn from_spec(spec: FormActionsSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            danger: Vec::new(),
            actions: Vec::new(),
        }
    }

    pub(crate) fn with_action(mut self, action: impl IntoCompatNode) -> Self {
        self.actions.push(action.into_compat_node());
        self
    }

    pub(crate) fn with_danger_action(mut self, action: impl IntoCompatNode) -> Self {
        self.danger.push(action.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::form_actions_full(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.danger,
            self.actions,
        )
    }
}

impl IntoCompatNode for FormActions {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for FormActions {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl RefSelect {
    pub(crate) fn from_spec(spec: RefSelectSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::RefSelectHandlers::default(),
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    /// Lifetime-stable scope for the mounted trigger, surface, search and rows.
    pub(crate) fn with_instance_id(mut self, id: impl Into<String>) -> Self {
        self.handlers.instance_id = id.into();
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_change = Some(handler);
        self
    }

    pub(crate) fn on_search_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_search_change = Some(handler);
        self
    }

    /// Fires with the open state the trigger is moving to; `is_open` is
    /// controlled, so the host flips the spec.
    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_open_change = Some(handler);
        self
    }

    pub(crate) fn on_dismiss(
        mut self,
        handler: Arc<dyn Fn(poodle_node::DismissReason) + Send + Sync>,
    ) -> Self {
        self.handlers.on_dismiss = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::ref_select_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        )
    }
}

impl IntoCompatNode for RefSelect {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for RefSelect {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl StatusBar {
    pub(crate) fn from_spec(spec: ShellStatusBarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            leading: Vec::new(),
            trailing: Vec::new(),
        }
    }

    pub(crate) fn chrome(mut self, value: bool) -> Self {
        self.spec.chrome = value;
        self
    }

    pub(crate) fn with_size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn with_leading_items(mut self, items: impl IntoCompatNode) -> Self {
        self.leading = vec![items.into_compat_node()];
        self
    }

    pub(crate) fn with_trailing_items(mut self, items: impl IntoCompatNode) -> Self {
        self.trailing = vec![items.into_compat_node()];
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::shell_status_bar(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.leading,
            self.trailing,
        )
    }
}

impl IntoCompatNode for StatusBar {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for StatusBar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl NavCard {
    pub(crate) fn from_spec(spec: NavCardSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            icon: None,
            on_click: None,
        }
    }

    pub(crate) fn on_click(mut self, handler: impl Fn() + Send + Sync + 'static) -> Self {
        self.on_click = Some(Arc::new(handler));
        self
    }

    pub(crate) fn with_icon(mut self, icon: impl IntoCompatNode) -> Self {
        self.icon = Some(icon.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::nav_card_with_icon(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_click,
            self.icon,
        )
    }
}

impl IntoCompatNode for NavCard {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for NavCard {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct PaginationSummary {
    spec: PaginationSummarySpec,
    theme: GpuiThemeProvider,
}

impl PaginationSummary {
    pub(crate) fn from_spec(spec: PaginationSummarySpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::pagination_summary(&self.spec, &RenderContext::new(&self.theme))
    }
}

impl IntoCompatNode for PaginationSummary {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for PaginationSummary {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ValidationSummary {
    spec: ValidationSummarySpec,
    theme: GpuiThemeProvider,
}

impl ValidationSummary {
    pub(crate) fn from_spec(spec: ValidationSummarySpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for ValidationSummary {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::validation_summary(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

pub(crate) struct Progress {
    spec: ProgressSpec,
    theme: GpuiThemeProvider,
}

impl Progress {
    pub(crate) fn from_spec(spec: ProgressSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    pub(crate) fn from_spec_with_context(
        spec: ProgressSpec,
        context: &SharedRenderContext<'_>,
    ) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::progress(&spec, context))
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }
}

impl IntoElement for Progress {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::progress(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

pub(crate) struct EmptyState {
    spec: EmptyStateSpec,
    theme: GpuiThemeProvider,
}

pub(crate) struct ErrorBoundary {
    spec: ErrorBoundarySpec,
    theme: GpuiThemeProvider,
    child: Option<poodle_node::Node>,
}

impl ErrorBoundary {
    pub(crate) fn from_spec(spec: ErrorBoundarySpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            child: None,
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.child = Some(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::error_boundary(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.child,
            poodle_render::ErrorBoundaryHandlers::default(),
        )
    }
}

impl IntoCompatNode for ErrorBoundary {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ErrorBoundary {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct PasswordRequirements {
    spec: PasswordRequirementsSpec,
    theme: GpuiThemeProvider,
}

impl PasswordRequirements {
    pub(crate) fn from_spec(spec: PasswordRequirementsSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for PasswordRequirements {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::password_requirements(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

impl EmptyState {
    pub(crate) fn from_spec(spec: EmptyStateSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for EmptyState {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::empty_state(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::EmptyStateHandlers::default(),
        ))
    }
}

pub(crate) struct ResizeHandle {
    spec: ResizeHandleSpec,
    theme: GpuiThemeProvider,
    on_resize: Option<Arc<dyn Fn(poodle_render::ResizePhase, f32) + Send + Sync>>,
}

impl ResizeHandle {
    pub(crate) fn from_spec(spec: ResizeHandleSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_resize: None,
        }
    }

    pub(crate) fn on_resize(
        mut self,
        handler: Arc<dyn Fn(poodle_render::ResizePhase, f32) + Send + Sync>,
    ) -> Self {
        self.on_resize = Some(handler);
        self
    }
}

impl IntoElement for ResizeHandle {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::resize_handle(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_resize,
        ))
    }
}

pub(crate) trait IntoCompatNode {
    fn into_compat_node(self) -> poodle_node::Node;
}

impl IntoCompatNode for poodle_node::Node {
    fn into_compat_node(self) -> poodle_node::Node {
        self
    }
}

impl IntoCompatNode for String {
    fn into_compat_node(self) -> poodle_node::Node {
        poodle_node::Node::text(self)
    }
}

impl IntoCompatNode for &str {
    fn into_compat_node(self) -> poodle_node::Node {
        poodle_node::Node::text(self)
    }
}

pub(crate) struct CompatRow {
    children: Vec<poodle_node::Node>,
    gap: f32,
    justify_end: bool,
}

impl CompatRow {
    pub(crate) fn new() -> Self {
        Self {
            children: Vec::new(),
            gap: 0.0,
            justify_end: false,
        }
    }

    pub(crate) fn gap(mut self, gap: f32) -> Self {
        self.gap = gap;
        self
    }

    pub(crate) fn justify_end(mut self) -> Self {
        self.justify_end = true;
        self
    }

    pub(crate) fn child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }
}

impl IntoCompatNode for CompatRow {
    fn into_compat_node(self) -> poodle_node::Node {
        let mut row = poodle_node::Node::container();
        row.style.descriptor.layout.direction = poodle_node::LayoutDirection::Row;
        row.style.descriptor.layout.alignment.cross = poodle_node::CrossAxisAlignment::Center;
        if self.justify_end {
            row.style.descriptor.layout.alignment.main = poodle_node::MainAxisAlignment::End;
        }
        row.style.descriptor.layout.spacing.gap = self.gap;
        row.children = self.children;
        row
    }
}

pub(crate) struct Box {
    spec: BoxSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
}

impl Box {
    pub(crate) fn from_spec(spec: BoxSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::bx(&self.spec, &RenderContext::new(&self.theme), self.children)
    }
}

impl IntoCompatNode for Box {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Box {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Grid {
    spec: GridSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
}

impl Grid {
    pub(crate) fn from_spec(spec: GridSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::grid(&self.spec, &RenderContext::new(&self.theme), self.children)
    }
}

impl IntoCompatNode for Grid {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Grid {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Stack {
    spec: StackSpec,
    theme: GpuiThemeProvider,
    children: Vec<poodle_node::Node>,
}

impl Stack {
    pub(crate) fn from_spec(spec: StackSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::stack(&self.spec, &RenderContext::new(&self.theme), self.children)
    }
}

impl IntoCompatNode for Stack {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Stack {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Spacer {
    theme: GpuiThemeProvider,
}

impl Spacer {
    pub(crate) fn new(theme: &GpuiThemeProvider) -> Self {
        Self {
            theme: theme.clone(),
        }
    }
}

impl IntoCompatNode for Spacer {
    fn into_compat_node(self) -> poodle_node::Node {
        poodle_render::spacer(&SpacerSpec::new(), &RenderContext::new(&self.theme))
    }
}

impl IntoElement for Spacer {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_compat_node())
    }
}

pub(crate) struct Separator {
    spec: SeparatorSpec,
    theme: GpuiThemeProvider,
}

impl Separator {
    pub(crate) fn from_spec(spec: SeparatorSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoCompatNode for Separator {
    fn into_compat_node(self) -> poodle_node::Node {
        poodle_render::separator(&self.spec, &RenderContext::new(&self.theme))
    }
}

impl IntoElement for Separator {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_compat_node())
    }
}

pub(crate) struct Pill {
    spec: PillSpec,
    theme: GpuiThemeProvider,
    on_remove: Option<Arc<dyn Fn() + Send + Sync>>,
    on_dismiss: Option<Arc<dyn Fn() + Send + Sync>>,
    instance_id: Option<String>,
}

impl Pill {
    pub(crate) fn from_spec(spec: PillSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_remove: None,
            on_dismiss: None,
            instance_id: None,
        }
    }

    pub(crate) fn on_remove(mut self, handler: impl Fn() + Send + Sync + 'static) -> Self {
        self.on_remove = Some(Arc::new(handler));
        self
    }

    pub(crate) fn on_dismiss(mut self, handler: impl Fn() + Send + Sync + 'static) -> Self {
        self.on_dismiss = Some(Arc::new(handler));
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        let Self {
            spec,
            on_remove,
            on_dismiss,
            instance_id,
            ..
        } = self;
        if spec.is_dismissible {
            let instance_id = instance_id
                .expect("dismissible Pill requires the stable instance id supplied by its host");
            poodle_render::pill_with_handlers(&spec, ctx, on_remove, on_dismiss, &instance_id)
        } else {
            poodle_render::pill_with_remove(&spec, ctx, on_remove)
        }
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }
}

impl IntoCompatNode for Pill {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Pill {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

/// Icon keeps the one preview-only override used by composite specimens.
pub(crate) struct Icon {
    spec: IconSpec,
    theme: GpuiThemeProvider,
    color: Option<Hsla>,
}

impl Icon {
    pub(crate) fn from_spec(spec: IconSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            color: None,
        }
    }

    pub(crate) fn with_color(mut self, color: Hsla) -> Self {
        self.color = Some(color);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::icon(&self.spec, &RenderContext::new(&self.theme));
        if let Some(color) = self.color {
            let rgba: Rgba = color.into();
            node.style.descriptor.text_color = Some(ColorValue(rgba.r, rgba.g, rgba.b, rgba.a));
        }
        node
    }
}

impl IntoCompatNode for Icon {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Icon {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ListCardCounter {
    spec: ListCardCounterSpec,
    theme: GpuiThemeProvider,
    on_link_click: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl ListCardCounter {
    pub(crate) fn from_spec(spec: ListCardCounterSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_link_click: None,
        }
    }

    pub(crate) fn on_link_click(mut self, handler: impl Fn() + Send + Sync + 'static) -> Self {
        self.on_link_click = Some(Arc::new(handler));
        self
    }
}

impl IntoCompatNode for ListCardCounter {
    fn into_compat_node(self) -> poodle_node::Node {
        poodle_render::list_card_counter(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_link_click,
        )
    }
}

impl IntoElement for ListCardCounter {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_compat_node())
    }
}

pub(crate) struct MetricTile {
    spec: MetricTileSpec,
    theme: GpuiThemeProvider,
}

impl MetricTile {
    pub(crate) fn from_spec(spec: MetricTileSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for MetricTile {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::metric_tile(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

pub(crate) struct StateTile {
    spec: StateTileSpec,
    theme: GpuiThemeProvider,
}

impl StateTile {
    pub(crate) fn from_spec(spec: StateTileSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }
}

impl IntoElement for StateTile {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::state_tile(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

pub(crate) struct Code {
    spec: CodeSpec,
    theme: GpuiThemeProvider,
    on_copy: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl Code {
    pub(crate) fn from_spec(spec: CodeSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_copy: None,
        }
    }

    pub(crate) fn on_copy(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_copy = Some(handler);
        self
    }

    /// Block or inline Code with live copy feedback: the press reports
    /// through the node-event queue and the latch renders until the host's
    /// 2s reset task clears it (contract §4, adapter-owned).
    pub(crate) fn live_code(
        spec: CodeSpec,
        key: &str,
        state: &AppState,
        theme: &GpuiThemeProvider,
    ) -> Self {
        let events = state.node_events.clone();
        let key = key.to_string();
        let press_key = key.clone();
        Self::from_spec(spec.with_copied(state.specimens.is_on(&key)), theme).on_copy(Arc::new(
            move || {
                events.lock().unwrap().push(NodeSpecimenEvent::CodeCopy {
                    key: press_key.clone(),
                });
            },
        ))
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn with_copied(mut self, copied: bool) -> Self {
        self.spec.copied = copied;
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::code_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::CodeHandlers {
                on_copy: self.on_copy,
            },
        )
    }
}

impl IntoCompatNode for Code {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Code {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Surface {
    spec: SurfaceSpec,
    theme: GpuiThemeProvider,
    content: Option<poodle_node::Node>,
}

impl Surface {
    pub(crate) fn from_spec(spec: SurfaceSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            content: None,
        }
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        poodle_render::surface(&self.spec, ctx, self.content.into_iter().collect())
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }
}

impl IntoCompatNode for Surface {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Surface {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ListGrid {
    spec: ListGridSpec,
    theme: GpuiThemeProvider,
    header: Option<poodle_node::Node>,
    children: Vec<poodle_node::Node>,
}

impl ListGrid {
    pub(crate) fn from_spec(spec: ListGridSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            header: None,
            children: Vec::new(),
        }
    }

    pub(crate) fn with_header(mut self, header: impl IntoCompatNode) -> Self {
        self.header = Some(header.into_compat_node());
        self
    }

    pub(crate) fn with_child(mut self, child: impl IntoCompatNode) -> Self {
        self.children.push(child.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::list_grid(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.header,
            self.children,
        )
    }
}

impl IntoCompatNode for ListGrid {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ListGrid {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ListContainer {
    spec: ListContainerSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    content: Option<poodle_node::Node>,
    on_page_change: Option<Arc<dyn Fn(usize) + Send + Sync>>,
}

impl ListContainer {
    pub(crate) fn from_spec(
        spec: ListContainerSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            content: None,
            on_page_change: None,
        }
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn on_page_change(mut self, handler: Arc<dyn Fn(usize) + Send + Sync>) -> Self {
        self.on_page_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let slots = poodle_render::ListContainerSlots {
            content: self.content,
            ..Default::default()
        };
        poodle_render::list_container(
            &self.spec,
            &RenderContext::new(&self.theme),
            slots,
            self.instance_id,
            self.on_page_change,
        )
    }
}

impl IntoCompatNode for ListContainer {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ListContainer {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct InlineListSection {
    spec: InlineListSectionSpec,
    theme: GpuiThemeProvider,
    items: Vec<poodle_node::Node>,
    action: Option<poodle_node::Node>,
}

impl InlineListSection {
    pub(crate) fn from_spec(spec: InlineListSectionSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            items: Vec::new(),
            action: None,
        }
    }

    pub(crate) fn with_action(mut self, action: impl IntoCompatNode) -> Self {
        self.action = Some(action.into_compat_node());
        self
    }

    pub(crate) fn item(mut self, item: impl IntoCompatNode) -> Self {
        self.items.push(item.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::inline_list_section(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.items,
            self.action,
        )
    }
}

impl IntoCompatNode for InlineListSection {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for InlineListSection {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ListCard {
    spec: ListCardSpec,
    theme: GpuiThemeProvider,
    leading: Option<poodle_node::Node>,
    corner: Option<poodle_node::Node>,
    footer: Option<poodle_node::Node>,
    trailing: Option<poodle_node::Node>,
    on_click: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl ListCard {
    pub(crate) fn from_spec(spec: ListCardSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            leading: None,
            corner: None,
            footer: None,
            trailing: None,
            on_click: None,
        }
    }

    pub(crate) fn with_leading(mut self, element: impl IntoCompatNode) -> Self {
        self.leading = Some(element.into_compat_node());
        self
    }

    pub(crate) fn with_corner(mut self, element: impl IntoCompatNode) -> Self {
        self.corner = Some(element.into_compat_node());
        self
    }

    pub(crate) fn with_footer(mut self, element: impl IntoCompatNode) -> Self {
        self.footer = Some(element.into_compat_node());
        self
    }

    pub(crate) fn with_trailing(mut self, element: impl IntoCompatNode) -> Self {
        self.trailing = Some(element.into_compat_node());
        self
    }

    pub(crate) fn on_click(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_click = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let selection_precedes_leading = self.spec.is_selectable
            && self.spec.selection_indicator == poodle_specs::SelectionIndicator::Checkbox;
        let active = self.spec.is_active;
        let title = self.spec.title.clone();
        let mut node = poodle_render::list_card(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::ListCardSlots {
                // The old GPUI tier always painted an empty leading shell when
                // no slot was supplied; the shared renderer otherwise derives
                // a first-letter glyph.
                leading: Some(self.leading.unwrap_or_else(poodle_node::Node::container)),
                corner: self.corner,
                footer: self.footer,
                trailing: self.trailing,
                ..Default::default()
            },
            self.on_click,
        );
        node.id = Some(format!("poodle-list-card-{title}"));

        // GPUI 0.2.2 cannot paint the shared inset active bar. Preserve the
        // old tier's child approximation in this preview adapter.
        if active {
            let accent = node
                .style
                .shadow_layers
                .last()
                .expect("active ListCard shadow carries its accent")
                .color;
            let radius = node.style.descriptor.corner_radii.top_left;
            let mut bar = poodle_node::Node::container();
            bar.style.descriptor.layout.direction = poodle_node::LayoutDirection::Row;
            bar.style.descriptor.layout.width = poodle_node::LayoutSizing::Fixed(
                poodle_render::presentation::rem_to_px(self.spec.active_bar_width_rem()),
            );
            bar.style.fill_height = true;
            bar.style.flex_shrink_zero = true;
            bar.style.descriptor.background = Some(accent);
            bar.style.descriptor.corner_radii.top_left = radius;
            bar.style.descriptor.corner_radii.bottom_left = radius;
            node.children
                .insert(usize::from(selection_precedes_leading), bar);
        }
        node
    }
}

impl IntoCompatNode for ListCard {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for ListCard {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

/// Preview bridge for the first form-control slice. It keeps the old
/// constructor shape while the stored value and interaction intent now flow
/// through `poodle-render` and the node backend.
#[derive(Clone)]
pub(crate) struct TextInput {
    spec: TextInputSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_change: Option<poodle_node::TextChangeHandler>,
    on_selection_change: Option<Arc<dyn Fn(usize, usize) + Send + Sync>>,
    on_focus_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    on_submit: Option<Arc<dyn Fn() + Send + Sync>>,
    on_cancel: Option<Arc<dyn Fn() + Send + Sync>>,
    on_clear: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl TextInput {
    pub(crate) fn from_spec(spec: TextInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_change: None,
            on_selection_change: None,
            on_focus_change: None,
            on_submit: None,
            on_cancel: None,
            on_clear: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_change(mut self, handler: impl Fn(&str) + Send + Sync + 'static) -> Self {
        self.on_change = Some(Arc::new(handler));
        self
    }

    pub(crate) fn on_focus_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_focus_change = Some(handler);
        self
    }

    pub(crate) fn on_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.on_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_submit(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_submit = Some(handler);
        self
    }

    pub(crate) fn on_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_cancel = Some(handler);
        self
    }

    pub(crate) fn on_clear(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_clear = Some(handler);
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        let mut node = poodle_render::text_input_with_handlers(
            &self.spec,
            ctx,
            poodle_render::TextInputHandlers {
                on_change: self.on_change,
                on_selection_change: self.on_selection_change,
                on_focus_change: self.on_focus_change,
                on_submit: self.on_submit,
                on_cancel: self.on_cancel,
                on_clear: self.on_clear,
                ..Default::default()
            },
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-input-{id}"));
        }
        node
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }

    /// Deferred construction for a scoped slot (architecture 010): the
    /// boundary invokes the builder with its internal presentation scope.
    pub(crate) fn into_slot(self) -> SlotBuilder<'static> {
        std::boxed::Box::new(move |ctx| self.into_node_with(ctx))
    }
}

impl IntoElement for TextInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl IntoCompatNode for TextInput {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

pub(crate) struct Select {
    spec: SelectSpec,
    theme: GpuiThemeProvider,
    instance_scope: String,
    id_suffix: Option<String>,
    on_transition: Option<Arc<dyn Fn(poodle_render::SelectTransitionResult) + Send + Sync>>,
}

impl Select {
    pub(crate) fn from_spec(
        spec: SelectSpec,
        theme: &GpuiThemeProvider,
        instance_scope: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_scope: instance_scope.into(),
            id_suffix: None,
            on_transition: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_transition(
        mut self,
        handler: Arc<dyn Fn(poodle_render::SelectTransitionResult) + Send + Sync>,
    ) -> Self {
        self.on_transition = Some(handler);
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        let mut handlers = poodle_render::SelectHandlers::new(self.instance_scope);
        if let Some(on_transition) = self.on_transition {
            handlers = handlers.on_transition(on_transition);
        }
        let mut node = poodle_render::select(&self.spec, ctx, &handlers);
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-select-{id}"));
        }
        node
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }

    /// Deferred construction for a scoped slot (architecture 010): the
    /// boundary invokes the builder with its internal presentation scope.
    pub(crate) fn into_slot(self) -> SlotBuilder<'static> {
        std::boxed::Box::new(move |ctx| self.into_node_with(ctx))
    }
}

impl IntoCompatNode for Select {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Select {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ColorPicker {
    spec: ColorPickerSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    id_suffix: Option<String>,
    on_toggle: Option<Arc<dyn Fn() + Send + Sync>>,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl ColorPicker {
    pub(crate) fn from_spec(
        spec: ColorPickerSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            id_suffix: None,
            on_toggle: None,
            on_change: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_toggle = Some(handler);
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::color_picker(
            &self.spec,
            &RenderContext::new(&self.theme),
            &self.instance_id,
            poodle_render::ColorPickerHandlers {
                on_toggle: self.on_toggle,
                on_change: self.on_change,
            },
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-color-picker-{id}"));
        }
        node
    }
}

impl IntoElement for ColorPicker {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct CodeInput {
    spec: CodeInputSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_complete: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_selection_change: Option<Arc<dyn Fn(usize, usize) + Send + Sync>>,
}

impl CodeInput {
    pub(crate) fn from_spec(spec: CodeInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_change: None,
            on_complete: None,
            on_selection_change: None,
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn density(self, density: ControlDensity) -> Self {
        self.with_density(density)
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn on_complete(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_complete = Some(handler);
        self
    }

    pub(crate) fn on_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.on_selection_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::code_input_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::CodeInputHandlers {
                on_value_change: self.on_change,
                on_complete: self.on_complete,
                on_selection_change: self.on_selection_change,
                ..Default::default()
            },
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-code-input-{id}"));
        }
        node
    }
}

impl IntoElement for CodeInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct TokenInput {
    spec: TokenInputSpec,
    theme: GpuiThemeProvider,
    on_remove: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl TokenInput {
    pub(crate) fn from_spec(spec: TokenInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_remove: None,
        }
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::token_input(&self.spec, &RenderContext::new(&self.theme), self.on_remove)
    }
}

impl IntoElement for TokenInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct FileUpload {
    spec: FileUploadSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_remove: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_browse: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl FileUpload {
    pub(crate) fn from_spec(spec: FileUploadSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_remove: None,
            on_browse: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_remove(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_remove = Some(handler);
        self
    }

    /// Wire the generic browse seam: pressing the dropzone requests one file
    /// through the shared capability (g15.007). The request is queued as an
    /// event; the preview host starts the OS prompt on its next frame.
    pub(crate) fn on_browse(
        mut self,
        queue: Arc<std::sync::Mutex<Vec<NodeSpecimenEvent>>>,
        key: impl Into<String>,
        prompt: impl Into<String>,
    ) -> Self {
        let key = key.into();
        let spec = SingleFilePickSpec {
            prompt: prompt.into(),
            accept: self.spec.accept.clone(),
            max_size: self.spec.max_size,
        };
        self.on_browse = Some(Arc::new(move || {
            queue.lock().unwrap().push(NodeSpecimenEvent::FileBrowse {
                key: key.clone(),
                spec: spec.clone(),
                failed_message: None,
            });
        }));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::file_upload_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::FileUploadHandlers {
                on_browse: self.on_browse,
                on_remove: self.on_remove,
            },
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-file-upload-{id}"));
        }
        node
    }
}

impl IntoElement for FileUpload {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct LicenceStatus {
    spec: LicenceStatusSpec,
    theme: GpuiThemeProvider,
}

impl LicenceStatus {
    pub(crate) fn from_spec(spec: LicenceStatusSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    pub(crate) fn with_size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for LicenceStatus {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::licence_status(
            &self.spec,
            &RenderContext::new(&self.theme),
        ))
    }
}

pub(crate) struct LicenceSeats {
    spec: LicenceSeatsSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::LicenceSeatsHandlers,
}

impl LicenceSeats {
    pub(crate) fn from_spec(spec: LicenceSeatsSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::LicenceSeatsHandlers::default(),
        }
    }

    pub(crate) fn on_rename(
        mut self,
        handler: Arc<dyn Fn(&str, Option<&str>) + Send + Sync>,
    ) -> Self {
        self.handlers.on_rename = Some(handler);
        self
    }

    pub(crate) fn on_rename_edit(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_rename_edit = Some(handler);
        self
    }

    pub(crate) fn on_rename_change(
        mut self,
        handler: Arc<dyn Fn(&str, &str) + Send + Sync>,
    ) -> Self {
        self.handlers.on_rename_change = Some(handler);
        self
    }

    pub(crate) fn on_rename_selection_change(
        mut self,
        handler: Arc<dyn Fn(&str, usize, usize) + Send + Sync>,
    ) -> Self {
        self.handlers.on_rename_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_rename_cancel(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_rename_cancel = Some(handler);
        self
    }

    pub(crate) fn on_rename_restore_display_focus(
        mut self,
        handler: Arc<dyn Fn(&str) + Send + Sync>,
    ) -> Self {
        self.handlers.on_rename_restore_display_focus = Some(handler);
        self
    }

    pub(crate) fn on_release(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_release = Some(handler);
        self
    }

    pub(crate) fn on_release_trigger(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_release_trigger = Some(handler);
        self
    }

    pub(crate) fn on_release_cancel(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_release_cancel = Some(handler);
        self
    }
}

impl IntoElement for LicenceSeats {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::licence_seats(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

pub(crate) struct LicenceActivation {
    spec: LicenceActivationSpec,
    theme: GpuiThemeProvider,
    account_content: Option<poodle_node::Node>,
    handlers: poodle_render::LicenceActivationHandlers,
}

impl LicenceActivation {
    pub(crate) fn from_spec(spec: LicenceActivationSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            account_content: None,
            handlers: poodle_render::LicenceActivationHandlers::default(),
        }
    }

    pub(crate) fn with_account_content(mut self, content: poodle_node::Node) -> Self {
        self.account_content = Some(content);
        self
    }

    pub(crate) fn on_key_change(mut self, handler: poodle_node::TextChangeHandler) -> Self {
        self.handlers.on_key_change = Some(handler);
        self
    }

    pub(crate) fn on_key_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.handlers.on_key_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_machine_label_change(
        mut self,
        handler: Arc<dyn Fn(&str) + Send + Sync>,
    ) -> Self {
        self.handlers.on_machine_label_change = Some(handler);
        self
    }

    pub(crate) fn on_machine_label_commit(
        mut self,
        handler: Arc<dyn Fn(&str) + Send + Sync>,
    ) -> Self {
        self.handlers.on_machine_label_commit = Some(handler);
        self
    }

    pub(crate) fn on_machine_label_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_machine_label_cancel = Some(handler);
        self
    }

    pub(crate) fn on_machine_label_edit(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_machine_label_edit = Some(handler);
        self
    }

    pub(crate) fn on_machine_label_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.handlers.on_machine_label_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_machine_label_restore_display_focus(
        mut self,
        handler: Arc<dyn Fn() + Send + Sync>,
    ) -> Self {
        self.handlers.on_machine_label_restore_display_focus = Some(handler);
        self
    }

    pub(crate) fn on_view_change(
        mut self,
        handler: Arc<dyn Fn(poodle_headless::licence::LicenceActivationRoute) + Send + Sync>,
    ) -> Self {
        self.handlers.on_view_change = Some(handler);
        self
    }

    pub(crate) fn on_submit(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_submit = Some(handler);
        self
    }

    pub(crate) fn on_file_browse(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_file_browse = Some(handler);
        self
    }

    pub(crate) fn on_file_remove(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_file_remove = Some(handler);
        self
    }

    pub(crate) fn on_key_check(
        mut self,
        handler: Arc<dyn Fn(&str) -> poodle_headless::licence::LicenceKeyResult + Send + Sync>,
    ) -> Self {
        self.handlers.on_key_check = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::licence_activation_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.account_content,
            self.handlers,
        )
    }
}

impl IntoElement for LicenceActivation {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

// ── Model-connection family ────────────────────────────────────────────────
//
// Four bridges over the shared `poodle-render` compositions. Host content is
// keyed by opaque id at this seam, never inside a spec, and every focus
// request the components name is performed here by the backend.

pub(crate) struct ModelConnectionPicker {
    spec: poodle_specs::ModelConnectionPickerSpec,
    theme: GpuiThemeProvider,
    slots: poodle_render::ModelConnectionPickerSlots,
    handlers: poodle_render::ModelConnectionPickerHandlers,
}

impl ModelConnectionPicker {
    pub(crate) fn from_spec(
        spec: poodle_specs::ModelConnectionPickerSpec,
        theme: &GpuiThemeProvider,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            slots: poodle_render::ModelConnectionPickerSlots::default(),
            handlers: poodle_render::ModelConnectionPickerHandlers::default(),
        }
    }

    /// Stable backend-state scope. Two pickers over the same routes would
    /// otherwise share one focus handle per option id.
    pub(crate) fn with_instance_id(mut self, instance_id: &str) -> Self {
        self.handlers.instance_id = Some(instance_id.to_string());
        self
    }

    pub(crate) fn with_leading(mut self, option_id: &str, mark: poodle_node::Node) -> Self {
        self.slots.leading.insert(option_id.to_string(), mark);
        self
    }

    pub(crate) fn with_footer(mut self, footer: poodle_node::Node) -> Self {
        self.slots.footer = Some(footer);
        self
    }

    pub(crate) fn on_value_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_value_change = Some(handler);
        self
    }

    pub(crate) fn on_query_change(mut self, handler: poodle_node::TextChangeHandler) -> Self {
        self.handlers.on_query_change = Some(handler);
        self
    }
}

impl IntoElement for ModelConnectionPicker {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::model_connection_picker_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.slots,
            self.handlers,
        ))
    }
}

pub(crate) struct ModelConnectionSetup {
    spec: poodle_specs::ModelConnectionSetupSpec,
    theme: GpuiThemeProvider,
    slots: poodle_render::ModelConnectionSetupSlots,
    handlers: poodle_render::ModelConnectionSetupHandlers,
}

impl ModelConnectionSetup {
    pub(crate) fn from_spec(
        spec: poodle_specs::ModelConnectionSetupSpec,
        theme: &GpuiThemeProvider,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            slots: poodle_render::ModelConnectionSetupSlots::default(),
            handlers: poodle_render::ModelConnectionSetupHandlers::default(),
        }
    }

    /// Stable backend-state scope, forwarded to the composed picker.
    pub(crate) fn with_instance_id(mut self, instance_id: &str) -> Self {
        self.handlers.instance_id = Some(instance_id.to_string());
        self
    }

    pub(crate) fn with_leading(mut self, option_id: &str, mark: poodle_node::Node) -> Self {
        self.slots
            .picker
            .leading
            .insert(option_id.to_string(), mark);
        self
    }

    /// The host's configuration body. Poodle never reads its values.
    pub(crate) fn with_configuration(mut self, content: poodle_node::Node) -> Self {
        self.slots.configuration = Some(content);
        self
    }

    pub(crate) fn with_configure_aside(mut self, content: poodle_node::Node) -> Self {
        self.slots.configure_aside = Some(content);
        self
    }

    pub(crate) fn on_stage_change(
        mut self,
        handler: Arc<
            dyn Fn(poodle_headless::model_connection::ModelConnectionSetupStage) + Send + Sync,
        >,
    ) -> Self {
        self.handlers.on_stage_change = Some(handler);
        self
    }

    pub(crate) fn on_value_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_value_change = Some(handler);
        self
    }

    pub(crate) fn on_query_change(mut self, handler: poodle_node::TextChangeHandler) -> Self {
        self.handlers.on_query_change = Some(handler);
        self
    }

    pub(crate) fn on_submit(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_submit = Some(handler);
        self
    }

    pub(crate) fn on_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_cancel = Some(handler);
        self
    }

    pub(crate) fn on_focus_request(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_focus_request = Some(handler);
        self
    }
}

impl IntoElement for ModelConnectionSetup {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::model_connection_setup_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.slots,
            self.handlers,
        ))
    }
}

pub(crate) struct ModelConnectionCard {
    spec: poodle_specs::ModelConnectionCardSpec,
    theme: GpuiThemeProvider,
    slots: poodle_render::ModelConnectionCardSlots,
    handlers: poodle_render::ModelConnectionCardHandlers,
}

impl ModelConnectionCard {
    pub(crate) fn from_spec(
        spec: poodle_specs::ModelConnectionCardSpec,
        theme: &GpuiThemeProvider,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            slots: poodle_render::ModelConnectionCardSlots::default(),
            handlers: poodle_render::ModelConnectionCardHandlers::default(),
        }
    }

    /// Stable backend-state scope, for two surfaces showing one connection.
    pub(crate) fn with_instance_id(mut self, instance_id: &str) -> Self {
        self.handlers.instance_id = Some(instance_id.to_string());
        self
    }

    pub(crate) fn with_leading(mut self, mark: poodle_node::Node) -> Self {
        self.slots.leading = Some(mark);
        self
    }

    pub(crate) fn with_badges(mut self, badges: poodle_node::Node) -> Self {
        self.slots.badges = Some(badges);
        self
    }

    pub(crate) fn with_closed_accessory(mut self, accessory: poodle_node::Node) -> Self {
        self.slots.closed_accessory = Some(accessory);
        self
    }

    pub(crate) fn with_actions(mut self, actions: poodle_node::Node) -> Self {
        self.slots.actions = Some(actions);
        self
    }

    pub(crate) fn with_details(mut self, details: poodle_node::Node) -> Self {
        self.slots.details = Some(details);
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_open_change = Some(handler);
        self
    }

    pub(crate) fn on_enabled_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_enabled_change = Some(handler);
        self
    }

    pub(crate) fn on_focus_request(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_focus_request = Some(handler);
        self
    }
}

impl IntoElement for ModelConnectionCard {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::model_connection_card_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.slots,
            self.handlers,
        ))
    }
}

pub(crate) struct ModelCatalogueEditor {
    spec: poodle_specs::ModelCatalogueEditorSpec,
    theme: GpuiThemeProvider,
    slots: poodle_render::ModelCatalogueEditorSlots,
    handlers: poodle_render::ModelCatalogueEditorHandlers,
}

impl ModelCatalogueEditor {
    pub(crate) fn from_spec(
        spec: poodle_specs::ModelCatalogueEditorSpec,
        theme: &GpuiThemeProvider,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            slots: poodle_render::ModelCatalogueEditorSlots::default(),
            handlers: poodle_render::ModelCatalogueEditorHandlers::default(),
        }
    }

    /// Stable backend-state scope. Two editors over the same catalogue would
    /// otherwise share one focus handle per item id.
    pub(crate) fn with_instance_id(mut self, instance_id: &str) -> Self {
        self.handlers.instance_id = Some(instance_id.to_string());
        self
    }

    pub(crate) fn with_leading(mut self, item_id: &str, mark: poodle_node::Node) -> Self {
        self.slots.leading.insert(item_id.to_string(), mark);
        self
    }

    pub(crate) fn with_row_meta(mut self, item_id: &str, meta: poodle_node::Node) -> Self {
        self.slots.row_meta.insert(item_id.to_string(), meta);
        self
    }

    pub(crate) fn with_custom_action(mut self, action: poodle_node::Node) -> Self {
        self.slots.custom_action = Some(action);
        self
    }

    pub(crate) fn on_order_change(mut self, handler: Arc<dyn Fn(&[String]) + Send + Sync>) -> Self {
        self.handlers.on_order_change = Some(handler);
        self
    }

    pub(crate) fn on_visibility_change(
        mut self,
        handler: Arc<
            dyn Fn(&poodle_headless::model_connection::ModelCatalogueVisibilityChange)
                + Send
                + Sync,
        >,
    ) -> Self {
        self.handlers.on_visibility_change = Some(handler);
        self
    }

    pub(crate) fn on_info(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_info = Some(handler);
        self
    }

    pub(crate) fn on_grab_change(
        mut self,
        handler: Arc<dyn Fn(Option<&str>) + Send + Sync>,
    ) -> Self {
        self.handlers.on_grab_change = Some(handler);
        self
    }

    pub(crate) fn on_drop_target_change(
        mut self,
        handler: Arc<dyn Fn(Option<&str>) + Send + Sync>,
    ) -> Self {
        self.handlers.on_drop_target_change = Some(handler);
        self
    }

    pub(crate) fn on_hidden_open_change(
        mut self,
        handler: Arc<dyn Fn(bool) + Send + Sync>,
    ) -> Self {
        self.handlers.on_hidden_open_change = Some(handler);
        self
    }

    pub(crate) fn on_announce(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_announce = Some(handler);
        self
    }

    pub(crate) fn on_focus_request(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_focus_request = Some(handler);
        self
    }
}

impl IntoElement for ModelCatalogueEditor {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::model_catalogue_editor_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.slots,
            self.handlers,
        ))
    }
}

pub(crate) struct Breadcrumbs {
    spec: BreadcrumbsSpec,
    theme: GpuiThemeProvider,
    on_navigate: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl Breadcrumbs {
    pub(crate) fn from_spec(spec: BreadcrumbsSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_navigate: None,
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_navigate(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_navigate = Some(handler);
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        poodle_render::breadcrumbs(&self.spec, ctx, self.on_navigate)
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }

    /// Deferred construction for a scoped slot (architecture 010): the
    /// boundary invokes the builder with its internal presentation scope.
    pub(crate) fn into_slot(self) -> SlotBuilder<'static> {
        std::boxed::Box::new(move |ctx| self.into_node_with(ctx))
    }
}

impl IntoElement for Breadcrumbs {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl IntoCompatNode for Breadcrumbs {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

pub(crate) struct TextLink {
    spec: TextLinkSpec,
    theme: GpuiThemeProvider,
    on_click: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl TextLink {
    pub(crate) fn from_spec(spec: TextLinkSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_click: None,
        }
    }
}

pub(crate) struct SelectionSummary {
    spec: SelectionSummarySpec,
    theme: GpuiThemeProvider,
    on_activate: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_remove: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_clear: Option<Arc<dyn Fn() + Send + Sync>>,
    instance_id: Option<String>,
}

impl SelectionSummary {
    pub(crate) fn from_spec(spec: SelectionSummarySpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_activate: None,
            on_remove: None,
            on_clear: None,
            instance_id: None,
        }
    }

    pub(crate) fn with_size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_remove(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_remove = Some(handler);
        self
    }

    pub(crate) fn on_activate(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_activate = Some(handler);
        self
    }

    pub(crate) fn on_clear(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_clear = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.instance_id = Some(instance_id.into());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let context = RenderContext::new(&self.theme);
        let handlers = poodle_render::SelectionSummaryHandlers {
            on_remove: self.on_remove,
            on_clear: self.on_clear,
        };
        match self.instance_id {
            Some(instance_id) => poodle_render::selection_summary_with_actions(
                &self.spec,
                &context,
                handlers,
                self.on_activate,
                &instance_id,
            ),
            None => {
                assert!(
                    self.on_activate.is_none(),
                    "split SelectionSummary controls require a stable instance id"
                );
                poodle_render::selection_summary(&self.spec, &context, handlers)
            }
        }
    }
}

impl IntoCompatNode for SelectionSummary {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for SelectionSummary {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

impl IntoElement for TextLink {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::text_link(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_click,
        ))
    }
}

pub(crate) struct Tabs {
    spec: TabsSpec,
    theme: GpuiThemeProvider,
    id: Option<String>,
    content: Vec<(String, gpui::AnyElement)>,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_close: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_reorder: Option<Arc<dyn Fn(Vec<String>) + Send + Sync>>,
    on_drag_start: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_drag_end: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_drop_target_change: Option<Arc<dyn Fn(Option<&str>) + Send + Sync>>,
    focused_value: Option<String>,
}

impl Tabs {
    pub(crate) fn from_spec(spec: TabsSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id: None,
            content: Vec::new(),
            on_change: None,
            on_close: None,
            on_reorder: None,
            on_drag_start: None,
            on_drag_end: None,
            on_drop_target_change: None,
            focused_value: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id = Some(id.into());
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn on_close(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_close = Some(handler);
        self
    }

    pub(crate) fn on_reorder(mut self, handler: Arc<dyn Fn(Vec<String>) + Send + Sync>) -> Self {
        self.on_reorder = Some(handler);
        self
    }

    pub(crate) fn on_drag_start(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_drag_start = Some(handler);
        self
    }

    pub(crate) fn on_drag_end(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_drag_end = Some(handler);
        self
    }

    pub(crate) fn on_drop_target_change(
        mut self,
        handler: Arc<dyn Fn(Option<&str>) + Send + Sync>,
    ) -> Self {
        self.on_drop_target_change = Some(handler);
        self
    }

    pub(crate) fn with_focused_value(mut self, value: impl Into<String>) -> Self {
        self.focused_value = Some(value.into());
        self
    }

    pub(crate) fn with_content(
        mut self,
        value: impl Into<String>,
        content: impl IntoElement,
    ) -> Self {
        self.content
            .push((value.into(), content.into_any_element()));
        self
    }

    fn into_node(
        self,
    ) -> (
        poodle_node::Node,
        TabsSpec,
        GpuiThemeProvider,
        Vec<(String, gpui::AnyElement)>,
    ) {
        let focused_value = self.focused_value.or_else(|| {
            self.id.as_ref().and_then(|scope| {
                self.spec
                    .tabs
                    .iter()
                    .find(|tab| {
                        poodle_gpui_node_backend::focus_state_for(&format!(
                            "tabs:{scope}:tab:{}",
                            tab.value
                        )) == Some(true)
                    })
                    .map(|tab| tab.value.clone())
            })
        });
        let node = poodle_render::tabs_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::TabsHandlers {
                on_change: self.on_change,
                on_close: self.on_close,
                on_reorder: self.on_reorder,
                on_drag_start: self.on_drag_start,
                on_drag_end: self.on_drag_end,
                on_drop_target_change: self.on_drop_target_change,
                focused_value,
                instance_id: self.id,
                ..poodle_render::TabsHandlers::default()
            },
        );
        (node, self.spec, self.theme, self.content)
    }
}

impl IntoElement for Tabs {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let (node, spec, theme, content) = self.into_node();
        let current = spec.current_value().map(str::to_owned);
        let mut wrapper = div()
            .flex()
            .flex_col()
            .child(poodle_gpui_node_backend::to_gpui(&node));
        for (value, content) in content {
            if current.as_deref() == Some(value.as_str()) {
                wrapper = wrapper.child(
                    div()
                        .p(px(theme.resolve_space("space.panel.y")))
                        .child(content),
                );
                break;
            }
        }
        wrapper.into_any_element()
    }
}

pub(crate) struct TabStrip {
    spec: TabStripSpec,
    theme: GpuiThemeProvider,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_close: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl TabStrip {
    pub(crate) fn from_spec(spec: TabStripSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_change: None,
            on_close: None,
        }
    }

    pub(crate) fn with_id(self, _id: impl Into<String>) -> Self {
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn on_close(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_close = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for TabStrip {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::tab_strip(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::TabStripHandlers {
                on_select: self.on_change,
                on_close: self.on_close,
            },
        ))
    }
}

pub(crate) struct DurationInput {
    spec: DurationInputSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_change: Option<Arc<dyn Fn(u32, u32, u32, u64) + Send + Sync>>,
}

impl DurationInput {
    pub(crate) fn from_spec(spec: DurationInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_change: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_change(
        mut self,
        handler: Arc<dyn Fn(u32, u32, u32, u64) + Send + Sync>,
    ) -> Self {
        self.on_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::duration_input_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::DurationInputHandlers {
                on_change: self.on_change,
            },
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-duration-input-{id}"));
        }
        node
    }
}

impl IntoElement for DurationInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct NumberInput {
    spec: NumberInputSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    handlers: poodle_render::NumberInputHandlers,
}

impl NumberInput {
    pub(crate) fn from_spec(spec: NumberInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            handlers: poodle_render::NumberInputHandlers::default(),
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_value_change(
        mut self,
        handler: Arc<dyn Fn(Option<f64>) + Send + Sync>,
    ) -> Self {
        self.handlers.on_value_change = Some(handler);
        self
    }

    pub(crate) fn on_draft_value_change(
        mut self,
        handler: Arc<dyn Fn(Option<String>) + Send + Sync>,
    ) -> Self {
        self.handlers.on_draft_value_change = Some(handler);
        self
    }

    pub(crate) fn on_commit(mut self, handler: Arc<dyn Fn(Option<f64>) + Send + Sync>) -> Self {
        self.handlers.on_commit = Some(handler);
        self
    }

    pub(crate) fn on_selection_change(
        mut self,
        handler: Arc<dyn Fn(usize, usize) + Send + Sync>,
    ) -> Self {
        self.handlers.on_selection_change = Some(handler);
        self
    }

    pub(crate) fn on_focus_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_focus_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::number_input(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-number-input-{id}"));
        }
        node
    }
}

impl IntoElement for NumberInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

/// Preview bridge for the date-picker family. Open state and values remain
/// specimen-owned; the render node only reports interaction intent.
macro_rules! define_date_picker_compat {
    ($name:ident, $spec:ty, $render:path, $id_prefix:literal) => {
        pub(crate) struct $name {
            spec: $spec,
            theme: GpuiThemeProvider,
            id_suffix: Option<String>,
            on_toggle: Option<Arc<dyn Fn() + Send + Sync>>,
            on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
        }

        impl $name {
            pub(crate) fn from_spec(spec: $spec, theme: &GpuiThemeProvider) -> Self {
                Self {
                    spec,
                    theme: theme.clone(),
                    id_suffix: None,
                    on_toggle: None,
                    on_select: None,
                }
            }

            pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
                self.id_suffix = Some(id.into());
                self
            }

            pub(crate) fn size(mut self, size: ControlSize) -> Self {
                self.spec.size = Some(size);
                self
            }

            pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
                self.spec.density = Some(density);
                self
            }

            pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
                self.on_toggle = Some(handler);
                self
            }

            fn into_node(self) -> poodle_node::Node {
                let handlers = poodle_render::DatePickerHandlers {
                    on_toggle: self.on_toggle,
                    on_select: self.on_select,
                    on_navigate: None,
                };
                let mut node = $render(&self.spec, &RenderContext::new(&self.theme), handlers);
                if let Some(id) = self.id_suffix {
                    node.id = Some(format!(concat!($id_prefix, "{}"), id));
                }
                node
            }
        }

        impl IntoElement for $name {
            type Element = AnyElement;

            fn into_element(self) -> Self::Element {
                poodle_gpui_node_backend::to_gpui(&self.into_node())
            }
        }
    };
}

define_date_picker_compat!(
    DatePicker,
    DatePickerSpec,
    poodle_render::date_picker,
    "poodle-date-picker-"
);

impl DatePicker {
    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_select = Some(handler);
        self
    }
}

define_date_picker_compat!(
    DateRangePicker,
    DateRangePickerSpec,
    poodle_render::date_range_picker,
    "poodle-date-range-picker-"
);
define_date_picker_compat!(
    DateTimePicker,
    DateTimePickerSpec,
    poodle_render::date_time_picker,
    "poodle-datetime-picker-"
);
define_date_picker_compat!(
    DateTimeRangePicker,
    DateTimeRangePickerSpec,
    poodle_render::date_time_range_picker,
    "poodle-datetime-range-picker-"
);

pub(crate) struct Calendar {
    spec: CalendarSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_navigate: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_range_select: Option<Arc<dyn Fn(&DateRangeValue) + Send + Sync>>,
}

impl Calendar {
    pub(crate) fn from_spec(spec: CalendarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_select: None,
            on_navigate: None,
            on_range_select: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_select = Some(handler);
        self
    }

    pub(crate) fn on_navigate(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_navigate = Some(handler);
        self
    }

    pub(crate) fn on_range_select(
        mut self,
        handler: Arc<dyn Fn(&DateRangeValue) + Send + Sync>,
    ) -> Self {
        self.on_range_select = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::calendar(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::CalendarHandlers {
                on_select: self.on_select,
                on_range_select: self.on_range_select,
                on_navigate: self.on_navigate,
            },
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-calendar-{id}"));
        }
        node
    }
}

impl IntoElement for Calendar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct DateTimeZonePicker {
    spec: DateTimeZonePickerSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_toggle: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl DateTimeZonePicker {
    pub(crate) fn from_spec(
        spec: DateTimeZonePickerSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            on_toggle: None,
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_toggle = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::date_time_zone_picker(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::DateTimeZonePickerHandlers {
                on_toggle: self.on_toggle,
                ..poodle_render::DateTimeZonePickerHandlers::new(self.instance_id)
            },
        )
    }
}

impl IntoElement for DateTimeZonePicker {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct TimeInput {
    spec: TimeInputSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    live_context: Option<Arc<Mutex<poodle_headless::time_input::TimeInputContext>>>,
    on_context: Option<Arc<dyn Fn(poodle_headless::time_input::TimeInputContext) + Send + Sync>>,
}

impl TimeInput {
    pub(crate) fn from_spec(spec: TimeInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_change: None,
            live_context: None,
            on_context: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn with_context(
        mut self,
        live: Arc<Mutex<poodle_headless::time_input::TimeInputContext>>,
    ) -> Self {
        self.live_context = Some(live);
        self
    }

    pub(crate) fn on_context(
        mut self,
        handler: Arc<dyn Fn(poodle_headless::time_input::TimeInputContext) + Send + Sync>,
    ) -> Self {
        self.on_context = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let live = self
            .live_context
            .unwrap_or_else(|| Arc::new(Mutex::new(poodle_render::context_from_spec(&self.spec))));
        {
            let mut context = live.lock().expect("time input context");
            context.min = self.spec.min.clone();
            context.max = self.spec.max.clone();
            context.step = f64::from(self.spec.step);
            context.disabled = self.spec.is_disabled;
            context.default_value = self.spec.default_value.clone();
        }
        let mut node = poodle_render::time_input_with_persistent_context(
            &self.spec,
            &RenderContext::new(&self.theme),
            live,
            self.on_change,
            self.on_context,
        );
        if let Some(id) = self.id_suffix {
            node.id = Some(format!("poodle-time-input-{id}"));
        }
        node
    }
}

impl IntoElement for TimeInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct TimeZoneSelect {
    spec: TimeZoneSelectSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_toggle: Option<Arc<dyn Fn() + Send + Sync>>,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_query: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl TimeZoneSelect {
    pub(crate) fn from_spec(
        spec: TimeZoneSelectSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            on_toggle: None,
            on_change: None,
            on_query: None,
        }
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_toggle = Some(handler);
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn on_query(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_query = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::time_zone_select(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::TimeZoneSelectHandlers {
                on_toggle: self.on_toggle,
                on_change: self.on_change,
                on_query: self.on_query,
                ..poodle_render::TimeZoneSelectHandlers::new(self.instance_id)
            },
        )
    }
}

impl IntoElement for TimeZoneSelect {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct EmbedInput {
    spec: EmbedInputSpec,
    theme: GpuiThemeProvider,
}

impl EmbedInput {
    pub(crate) fn from_spec(spec: EmbedInputSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
        }
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        poodle_render::embed_input(&self.spec, ctx)
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }

    /// Deferred construction for a scoped slot (architecture 010): the
    /// boundary invokes the builder with its internal presentation scope.
    pub(crate) fn into_slot(self) -> SlotBuilder<'static> {
        std::boxed::Box::new(move |ctx| self.into_node_with(ctx))
    }
}

impl IntoElement for EmbedInput {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Field {
    spec: FieldSpec,
    theme: GpuiThemeProvider,
    control: Option<SlotBuilder<'static>>,
}

impl Field {
    pub(crate) fn new(
        id: impl Into<String>,
        label: impl Into<String>,
        theme: &GpuiThemeProvider,
    ) -> Self {
        Self::from_spec(FieldSpec::new(id, label), theme)
    }

    pub(crate) fn from_spec(spec: FieldSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            control: None,
        }
    }

    pub(crate) fn with_control(
        mut self,
        control: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.control = Some(std::boxed::Box::new(control));
        self
    }

    pub(crate) fn with_embed_control(
        self,
        control: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.with_control(control)
    }

    pub(crate) fn validation_state(mut self, state: poodle_specs::ValidationState) -> Self {
        self.spec.validation_state = state;
        self
    }

    pub(crate) fn error(mut self, error: impl Into<String>) -> Self {
        self.spec.error = Some(error.into());
        self
    }
}

impl IntoElement for Field {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::field(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.control,
        ))
    }
}

impl IntoCompatNode for Field {
    fn into_compat_node(self) -> poodle_node::Node {
        poodle_render::field(&self.spec, &RenderContext::new(&self.theme), self.control)
    }
}

pub(crate) struct Button {
    spec: ButtonSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_click: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl Button {
    pub(crate) fn from_spec(spec: ButtonSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_click: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_click(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_click = Some(handler);
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        let id = self
            .id_suffix
            .unwrap_or_else(|| self.spec.label.clone().unwrap_or_default());
        let mut node = poodle_render::button(&self.spec, ctx, self.on_click);
        node.id = Some(format!("poodle-btn-{id}"));
        node
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        self.into_node_with(&RenderContext::new(&theme))
    }

    /// Deferred construction for a scoped slot (architecture 010): the
    /// boundary invokes the builder with its internal presentation scope.
    pub(crate) fn into_slot(self) -> SlotBuilder<'static> {
        std::boxed::Box::new(move |ctx| self.into_node_with(ctx))
    }
}

impl IntoCompatNode for Button {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Button {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Accordion {
    spec: AccordionSpec,
    theme: GpuiThemeProvider,
    content: Vec<(String, poodle_node::Node)>,
    handlers: AccordionHandlers,
}

impl Accordion {
    pub(crate) fn from_spec(
        spec: AccordionSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            content: Vec::new(),
            handlers: AccordionHandlers::new(instance_id),
        }
    }

    pub(crate) fn on_value_change(
        mut self,
        handler: Arc<dyn Fn(AccordionSelectionValue) + Send + Sync>,
    ) -> Self {
        self.handlers.on_value_change = Some(handler);
        self
    }

    pub(crate) fn with_content(
        mut self,
        value: impl Into<String>,
        content: impl IntoCompatNode,
    ) -> Self {
        self.content
            .push((value.into(), content.into_compat_node()));
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for Accordion {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::accordion_with_content(
            &self.spec,
            &RenderContext::new(&self.theme),
            &self.content,
            self.handlers,
        ))
    }
}

pub(crate) struct Collapsible {
    spec: CollapsibleSpec,
    theme: GpuiThemeProvider,
    content: Option<poodle_node::Node>,
    on_toggle: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    instance_id: Option<String>,
}

impl Collapsible {
    pub(crate) fn from_spec(spec: CollapsibleSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            content: None,
            on_toggle: None,
            instance_id: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.instance_id = Some(id.into());
        self
    }

    pub(crate) fn on_toggle(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_toggle = Some(handler);
        self
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for Collapsible {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::collapsible_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.content,
            poodle_render::CollapsibleHandlers {
                on_open_change: self.on_toggle,
                instance_id: self.instance_id,
            },
        ))
    }
}

pub(crate) struct Menubar {
    spec: MenubarSpec,
    theme: GpuiThemeProvider,
    on_trigger: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl Menubar {
    pub(crate) fn from_spec(spec: MenubarSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_trigger: None,
            on_select: None,
        }
    }

    pub(crate) fn with_id(self, _id: impl Into<String>) -> Self {
        self
    }

    pub(crate) fn on_trigger(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_trigger = Some(handler);
        self
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_select = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for Menubar {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::menubar(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::MenubarHandlers {
                on_trigger: self.on_trigger,
                on_select: self.on_select,
                ..poodle_render::MenubarHandlers::default()
            },
        ))
    }
}

pub(crate) struct NavigationMenu {
    spec: NavigationMenuSpec,
    theme: GpuiThemeProvider,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl NavigationMenu {
    pub(crate) fn from_spec(spec: NavigationMenuSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            on_change: None,
        }
    }

    pub(crate) fn with_id(self, _id: impl Into<String>) -> Self {
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for NavigationMenu {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::navigation_menu(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::NavigationMenuHandlers {
                on_change: self.on_change,
                ..poodle_render::NavigationMenuHandlers::default()
            },
        ))
    }
}

pub(crate) struct AlertDialog {
    spec: AlertDialogSpec,
    theme: GpuiThemeProvider,
    working: bool,
    handlers: poodle_render::AlertDialogHandlers,
}

impl AlertDialog {
    pub(crate) fn from_spec(spec: AlertDialogSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            working: false,
            handlers: poodle_render::AlertDialogHandlers::default(),
        }
    }

    pub(crate) fn open(mut self, open: bool) -> Self {
        self.spec.open = Some(open);
        self
    }

    pub(crate) fn working(mut self, working: bool) -> Self {
        self.working = working;
        self
    }

    pub(crate) fn working_label(mut self, label: impl Into<String>) -> Self {
        self.spec.working_label = label.into();
        self
    }

    pub(crate) fn item_detail(
        mut self,
        label: impl Into<String>,
        value: impl Into<String>,
    ) -> Self {
        self.spec.item_label = Some(label.into());
        self.spec.item_value = Some(value.into());
        self
    }

    pub(crate) fn on_confirm(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.confirm = Some(handler);
        self
    }

    pub(crate) fn on_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.cancel = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::alert_dialog(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.working,
            self.handlers,
        );
        native_alert_dialog_spacing(
            &mut node,
            self.spec.item_label.is_some(),
            self.theme.resolve_space("typography.body.size"),
        );
        node
    }
}

impl IntoCompatNode for AlertDialog {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for AlertDialog {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ConfirmAction {
    spec: ConfirmActionSpec,
    theme: GpuiThemeProvider,
    instance_id: Option<String>,
    trigger: Option<poodle_node::Node>,
    content: Option<poodle_node::Node>,
    working: bool,
    working_label: String,
    on_trigger: Option<Arc<dyn Fn() + Send + Sync>>,
    confirm: Option<Arc<dyn Fn() + Send + Sync>>,
    cancel: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl ConfirmAction {
    pub(crate) fn from_spec(spec: ConfirmActionSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: None,
            trigger: None,
            content: None,
            working: false,
            working_label: poodle_render::alert_dialog::DEFAULT_WORKING_LABEL.to_string(),
            on_trigger: None,
            confirm: None,
            cancel: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.instance_id = Some(id.into());
        self
    }

    pub(crate) fn with_trigger(mut self, trigger: impl IntoCompatNode) -> Self {
        self.trigger = Some(trigger.into_compat_node());
        self
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn working(mut self, working: bool) -> Self {
        self.working = working;
        self
    }

    pub(crate) fn working_label(mut self, label: impl Into<String>) -> Self {
        self.working_label = label.into();
        self
    }

    pub(crate) fn on_trigger(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_trigger = Some(handler);
        self
    }

    pub(crate) fn on_confirm(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.confirm = Some(handler);
        self
    }

    pub(crate) fn on_cancel(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.cancel = Some(handler);
        self
    }
}

impl IntoElement for ConfirmAction {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let is_open = self.spec.is_open;
        let instance_id = self.instance_id.clone();
        let mut node = poodle_render::confirm_action::confirm_action_with_slots_state(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.trigger,
            self.content,
            self.working,
            &self.working_label,
            poodle_render::ConfirmActionHandlers {
                on_trigger: self.on_trigger,
                on_confirm: self.confirm,
                on_cancel: self.cancel,
            },
        );
        if let Some(instance_id) = instance_id {
            stamp_confirm_action_identity(&mut node, &instance_id, is_open);
        }
        if is_open {
            native_alert_dialog_spacing(
                &mut node,
                false,
                self.theme.resolve_space("typography.body.size"),
            );
        }
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

fn stamp_confirm_action_identity(node: &mut poodle_node::Node, instance_id: &str, is_open: bool) {
    fn stamp(node: &mut poodle_node::Node, id: String) {
        node.id = Some(id.clone());
        node.runtime_id = Some(id);
    }

    fn stamp_existing_id(node: &mut poodle_node::Node, current: &str, id: String) -> bool {
        if node.runtime_id.as_deref() == Some(current) || node.id.as_deref() == Some(current) {
            stamp(node, id);
            return true;
        }
        node.children
            .iter_mut()
            .any(|child| stamp_existing_id(child, current, id.clone()))
    }

    let scope = format!("confirm-action:{instance_id}");
    if !is_open {
        stamp(node, format!("{scope}:trigger"));
        return;
    }

    let dialog = if matches!(node.position, poodle_node::NodePosition::Absolute { .. }) {
        node
    } else {
        let trigger = node
            .children
            .first_mut()
            .expect("open ConfirmAction with a custom trigger keeps it first");
        stamp(trigger, format!("{scope}:trigger"));
        node.children
            .last_mut()
            .expect("open ConfirmAction keeps its Dialog last")
    };
    stamp(dialog, format!("{scope}:backdrop"));
    // The backdrop now carries its own dismiss button ahead of the surface.
    let surface = dialog
        .children
        .iter_mut()
        .find(|child| child.id.as_deref() == Some("poodle-dialog-surface"))
        .expect("ConfirmAction Dialog keeps a surface panel");
    stamp(surface, format!("{scope}:surface"));
    let _ = stamp_existing_id(surface, "poodle-dialog-close", format!("{scope}:close"));
    let actions = surface
        .children
        .last_mut()
        .expect("ConfirmAction Dialog keeps its actions last");
    let buttons = actions
        .children
        .first_mut()
        .expect("ConfirmAction actions keep their Button group");
    assert_eq!(
        buttons.children.len(),
        2,
        "ConfirmAction keeps exactly cancel and confirm Buttons"
    );
    stamp(&mut buttons.children[0], format!("{scope}:cancel"));
    stamp(&mut buttons.children[1], format!("{scope}:confirm"));
}

fn native_alert_dialog_spacing(
    root: &mut poodle_node::Node,
    stack_item_detail: bool,
    body_size: f32,
) {
    // ConfirmAction preserves its custom trigger beside the open dialog. Find
    // the backdrop before applying the preview-only legacy geometry shim.
    let dialog_root = if matches!(root.position, poodle_node::NodePosition::Absolute { .. }) {
        root
    } else {
        let Some(dialog_root) = root.children.last_mut() else {
            return;
        };
        dialog_root
    };
    let Some(panel) = dialog_root
        .children
        .iter_mut()
        .find(|child| child.id.as_deref() == Some("poodle-dialog-surface"))
    else {
        return;
    };
    // The outgoing native Dialog used a flat panel stack: header, description,
    // body, actions. Re-form the shared nested header into that paint tree so
    // overlapping preview dialogs retain the same GPUI draw order.
    let description = panel.children.first_mut().and_then(|header| {
        let header_copy = header.children.first_mut()?;
        let description = if header_copy.children.len() > 1 {
            Some(header_copy.children.remove(1))
        } else {
            None
        };
        if let Some(mut title) = header_copy.children.pop() {
            title.style.descriptor.layout.width = poodle_node::LayoutSizing::Grow;
            header.children[0] = title;
        }
        header.style.descriptor.layout.spacing.margin.bottom = 0.0;
        description
    });
    if let Some(description) = description {
        panel.children.insert(1, description);
    }
    panel.style.descriptor.layout.spacing.gap = 6.0;

    if let Some(actions) = panel.children.last_mut() {
        if let Some(button_group) = actions.children.first_mut() {
            button_group.style.descriptor.layout.spacing.gap = 0.0;
        }
    }
    if stack_item_detail {
        if let Some(body) = panel.children.iter_mut().find(|child| {
            child.children.len() == 1
                && matches!(child.children[0].kind, poodle_node::NodeKind::Container)
        }) {
            if let Some(detail) = body.children.first_mut() {
                detail.style.descriptor.layout.direction = poodle_node::LayoutDirection::Column;
                detail.style.descriptor.layout.alignment.cross =
                    poodle_node::CrossAxisAlignment::Start;
                detail.style.descriptor.layout.spacing.gap = 0.0;
                for text in &mut detail.children {
                    text.style.text_size = Some(body_size);
                }
            }
        }
    }
}

pub(crate) struct Menu {
    spec: MenuSpec,
    theme: GpuiThemeProvider,
    instance_id: Option<String>,
    trigger: Option<poodle_node::Node>,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_dismiss: Option<Arc<dyn Fn(poodle_node::DismissReason) + Send + Sync>>,
}

impl Menu {
    pub(crate) fn from_spec(spec: MenuSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: None,
            trigger: None,
            on_select: None,
            on_dismiss: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.instance_id = Some(id.into());
        self
    }

    pub(crate) fn with_trigger(mut self, trigger: impl IntoCompatNode) -> Self {
        self.trigger = Some(trigger.into_compat_node());
        self
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_select = Some(handler);
        self
    }

    pub(crate) fn on_dismiss(
        mut self,
        handler: Arc<dyn Fn(poodle_node::DismissReason) + Send + Sync>,
    ) -> Self {
        self.on_dismiss = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(mut self) -> poodle_node::Node {
        let mut wrapper = poodle_node::Node::container();
        wrapper.style.descriptor.layout.direction = poodle_node::LayoutDirection::Column;
        wrapper.style.descriptor.layout.spacing.gap = self.theme.resolve_space("space.inline.xs");
        wrapper.position = poodle_node::NodePosition::Relative;
        let has_trigger = self.trigger.is_some();
        let open = self.spec.current_open();
        let trigger_id = self
            .trigger
            .as_ref()
            .and_then(|node| node.runtime_id.clone().or_else(|| node.id.clone()));
        let on_dismiss = open.then_some(self.on_dismiss).flatten();
        if let Some(mut trigger) = self.trigger.take() {
            if on_dismiss.is_some() {
                let layer_id = format!(
                    "{}:layer",
                    self.instance_id
                        .as_deref()
                        .or(trigger_id.as_deref())
                        .unwrap_or("menu")
                );
                trigger.interaction.dismiss_layer = Some(layer_id);
            }
            wrapper = wrapper.child(trigger);
        }
        if open {
            let mut panel =
                poodle_render::menu(&self.spec, &RenderContext::new(&self.theme), self.on_select);
            if has_trigger {
                // Match the preview floating overlay anchor (36px trigger plus 4px gap).
                panel.position = poodle_node::NodePosition::Absolute {
                    top: Some(40.0),
                    left: Some(0.0),
                    right: None,
                    bottom: None,
                };
            }
            if let Some(on_dismiss) = on_dismiss {
                let layer_id = format!(
                    "{}:layer",
                    self.instance_id
                        .as_deref()
                        .or(trigger_id.as_deref())
                        .unwrap_or("menu")
                );
                panel.interaction.dismiss_layer = Some(layer_id);
                panel.interaction.on_dismiss = Some(Arc::new(move |reason| {
                    if reason == poodle_node::DismissReason::Escape {
                        if let Some(id) = &trigger_id {
                            poodle_gpui_node_backend::request_focus(id);
                        }
                    }
                    on_dismiss(reason);
                }));
            }
            wrapper = wrapper.child(panel);
        }
        wrapper
    }
}

impl IntoElement for Menu {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

#[derive(Clone)]
pub(crate) struct CommandPalette {
    spec: CommandPaletteSpec,
    theme: GpuiThemeProvider,
    instance_id: Option<String>,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_query_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_active_change: Option<Arc<dyn Fn(Option<&str>) + Send + Sync>>,
    on_close: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl CommandPalette {
    pub(crate) fn from_spec(spec: CommandPaletteSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: None,
            on_select: None,
            on_query_change: None,
            on_active_change: None,
            on_close: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.instance_id = Some(id.into());
        self
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_select = Some(handler);
        self
    }

    pub(crate) fn on_query_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_query_change = Some(handler);
        self
    }

    pub(crate) fn on_active_change(
        mut self,
        handler: Arc<dyn Fn(Option<&str>) + Send + Sync>,
    ) -> Self {
        self.on_active_change = Some(handler);
        self
    }

    pub(crate) fn on_close(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_close = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::command_palette_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            poodle_render::CommandPaletteHandlers {
                select: self.on_select,
                query_change: self.on_query_change,
                active_change: self.on_active_change,
                close: self.on_close,
                instance_id: self.instance_id,
            },
        )
    }
}

impl IntoCompatNode for CommandPalette {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for CommandPalette {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct ContextMenu {
    spec: ContextMenuSpec,
    theme: GpuiThemeProvider,
    trigger: Option<AnyElement>,
    on_select: Option<Arc<dyn Fn(&str) + Send + Sync>>,
}

impl ContextMenu {
    pub(crate) fn from_spec(spec: ContextMenuSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            trigger: None,
            on_select: None,
        }
    }

    pub(crate) fn with_id(self, _id: impl Into<String>) -> Self {
        self
    }

    pub(crate) fn with_trigger(mut self, trigger: impl IntoElement) -> Self {
        self.trigger = Some(trigger.into_any_element());
        self
    }

    pub(crate) fn anchor_point(mut self, point: (i32, i32)) -> Self {
        self.spec.anchor_point = Some(point);
        self
    }

    pub(crate) fn on_select(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_select = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for ContextMenu {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let menu = self.spec.current_open().then(|| {
            let mut node = poodle_render::context_menu(
                &self.spec,
                &RenderContext::new(&self.theme),
                poodle_render::ContextMenuHandlers {
                    on_action: self.on_select,
                    ..poodle_render::ContextMenuHandlers::default()
                },
            );
            // Match Svelte's fallback anchor offset (+16px from the root's
            // top-left) when no pointer anchor point is supplied.
            let (x, y) = self.spec.anchor_point.unwrap_or((16, 16));
            node.position = poodle_node::NodePosition::Absolute {
                top: Some(y as f32),
                left: Some(x as f32),
                right: None,
                bottom: None,
            };
            poodle_gpui_node_backend::to_gpui(&node)
        });
        if let Some(trigger) = self.trigger {
            let mut host = div().relative().child(trigger);
            if let Some(menu) = menu {
                host = host.child(menu);
            }
            host.into_any_element()
        } else {
            menu.unwrap_or_else(|| div().absolute().size_0().into_any_element())
        }
    }
}

pub(crate) struct HoverCard {
    spec: HoverCardSpec,
    theme: GpuiThemeProvider,
    trigger: Option<AnyElement>,
    content: Option<poodle_node::Node>,
    on_open_change: Option<OpenChangeHandler>,
}

impl HoverCard {
    pub(crate) fn from_spec(spec: HoverCardSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            trigger: None,
            content: None,
            on_open_change: None,
        }
    }

    pub(crate) fn with_trigger(mut self, trigger: impl IntoElement) -> Self {
        self.trigger = Some(trigger.into_any_element());
        self
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn on_open_change(
        mut self,
        handler: impl Fn(bool, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.on_open_change = Some(Rc::new(handler));
        self
    }
}

impl IntoElement for HoverCard {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let mut trigger = div()
            .id((
                "poodle-hover-card-trigger",
                placement_index(self.spec.placement),
            ))
            .child(self.trigger.unwrap_or_else(|| div().into_any_element()));
        if let Some(handler) = self.on_open_change {
            trigger = trigger.on_hover(move |hovered, window, cx| {
                handler(*hovered, window, cx);
            });
        }
        let surface = self.spec.current_open().then(|| {
            poodle_gpui_node_backend::to_gpui(&poodle_render::hover_card(
                &self.spec,
                &RenderContext::new(&self.theme),
                self.content,
            ))
        });
        floating_overlay(trigger.into_any_element(), surface, self.spec.placement)
    }
}

pub(crate) struct Tooltip {
    spec: TooltipSpec,
    theme: GpuiThemeProvider,
    trigger: Option<AnyElement>,
    on_open_change: Option<OpenChangeHandler>,
}

impl Tooltip {
    pub(crate) fn from_spec(spec: TooltipSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            trigger: None,
            on_open_change: None,
        }
    }

    pub(crate) fn with_trigger(mut self, trigger: impl IntoElement) -> Self {
        self.trigger = Some(trigger.into_any_element());
        self
    }

    pub(crate) fn on_open_change(
        mut self,
        handler: impl Fn(bool, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.on_open_change = Some(Rc::new(handler));
        self
    }
}

impl IntoElement for Tooltip {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let mut trigger = div()
            .id((
                "poodle-tooltip-trigger",
                placement_index(self.spec.placement),
            ))
            .child(self.trigger.unwrap_or_else(|| div().into_any_element()));
        let on_open_change = self.on_open_change.or_else(|| {
            self.spec.on_open_change.clone().map(|handler| {
                Rc::new(move |open, _window: &mut Window, _cx: &mut App| handler(open))
                    as OpenChangeHandler
            })
        });
        if let Some(handler) = on_open_change {
            let hover_handler = handler.clone();
            trigger = trigger.on_hover(move |hovered, window, cx| {
                hover_handler(*hovered, window, cx);
            });
            trigger = trigger.on_key_down(move |event, window, cx| {
                if event.keystroke.key.as_str() == "escape" {
                    handler(false, window, cx);
                }
            });
        }
        let bubble = (self.spec.current_open() && self.spec.has_content()).then(|| {
            poodle_gpui_node_backend::to_gpui(&poodle_render::tooltip(
                &self.spec,
                &RenderContext::new(&self.theme),
            ))
        });
        floating_overlay(trigger.into_any_element(), bubble, self.spec.placement)
    }
}

pub(crate) struct Popover {
    spec: PopoverSpec,
    theme: GpuiThemeProvider,
    trigger: Option<poodle_node::Node>,
    content: Option<poodle_node::Node>,
    /// Context-free toggle handler: the shared composition's activation is a
    /// node handler without a window, so the preview delivers through its
    /// node-event queue instead.
    on_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    /// Stable per-instance scope for backend state (focus, bounds, layers).
    /// Distinct instances on one page must not collide.
    instance_id: Option<String>,
}

impl Popover {
    pub(crate) fn from_spec(spec: PopoverSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            trigger: None,
            content: None,
            on_open_change: None,
            instance_id: None,
        }
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn with_trigger(mut self, trigger: impl IntoCompatNode) -> Self {
        self.trigger = Some(trigger.into_compat_node());
        self
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn on_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_open_change = Some(handler);
        self
    }
}

impl IntoElement for Popover {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let instance_id = self.instance_id.clone();
        let spec = self.spec.clone();
        let trigger = self.trigger.clone();
        let content = self.content.clone();
        let on_open_change = self.on_open_change.clone();
        let theme = self.theme.clone();
        let surface_id = format!(
            "{}:popover-surface",
            instance_id.as_deref().unwrap_or_default()
        );
        let trigger_id = format!(
            "{}:popover-trigger",
            instance_id.as_deref().unwrap_or_default()
        );

        // The production host runs the same machine the web shells and the
        // headless adapter run: the trigger and the dismiss routes emit
        // `openChange` through the preview's node-event queue, and the focus
        // effects (entry and restore) are queued for the overlay host's
        // paint-time focus application.
        let context = poodle_headless::popover::PopoverContext {
            disabled: spec.disabled,
            dismiss_on_outside_interact: spec.dismiss_on_outside_interact,
            initial_focus: match spec.initial_focus {
                poodle_specs::PopoverInitialFocus::Content => {
                    poodle_headless::popover::PopoverInitialFocus::Content
                }
                poodle_specs::PopoverInitialFocus::None => {
                    poodle_headless::popover::PopoverInitialFocus::None
                }
                poodle_specs::PopoverInitialFocus::FirstFocusable => {
                    poodle_headless::popover::PopoverInitialFocus::FirstFocusable
                }
            },
        };
        let run_machine = {
            use poodle_headless::popover::{popover_transition, PopoverEffect, PopoverState};
            let context = context;
            let handler = on_open_change.clone();
            let content = content.clone();
            let surface_id = surface_id.clone();
            let trigger_id = trigger_id.clone();
            let current_open = spec.current_open();
            move |event: poodle_headless::popover::PopoverEvent| {
                let (_, effects) = popover_transition(
                    if current_open {
                        PopoverState::Open
                    } else {
                        PopoverState::Closed
                    },
                    context,
                    event,
                );
                for effect in effects {
                    match effect {
                        PopoverEffect::EmitOpenChange { open } => {
                            if let Some(handler) = &handler {
                                handler(open);
                            }
                        }
                        PopoverEffect::FocusOnOpen { strategy } => match strategy {
                            poodle_headless::popover::PopoverInitialFocus::Content => {
                                poodle_gpui_node_backend::request_focus(&surface_id);
                            }
                            poodle_headless::popover::PopoverInitialFocus::FirstFocusable => {
                                let target = content
                                    .as_ref()
                                    .and_then(|content| content.find(&|n| n.interaction.focusable));
                                if let Some(target) = target {
                                    let id = target
                                        .runtime_id
                                        .clone()
                                        .or_else(|| target.id.clone())
                                        .unwrap_or_default();
                                    if !id.is_empty() {
                                        poodle_gpui_node_backend::request_focus(&id);
                                    }
                                }
                            }
                            poodle_headless::popover::PopoverInitialFocus::None => {}
                        },
                        PopoverEffect::RestoreTriggerFocus => {
                            poodle_gpui_node_backend::request_focus(&trigger_id);
                        }
                    }
                }
            }
        };

        // The shared poodle-render composition owns trigger, surface,
        // placement, accessibility metadata, and the layer/dismiss intent;
        // the specimen host supplies the trigger/content nodes, the toggle
        // handler, and the dismissal route (Escape/outside through the
        // overlay host's layer registry).
        let on_activate = on_open_change.as_ref().map(|_| {
            let run = run_machine.clone();
            Arc::new(move || run(poodle_headless::popover::PopoverEvent::Toggle))
                as Arc<dyn Fn() + Send + Sync>
        });
        let on_dismiss = on_open_change.as_ref().map(|_| {
            let run = run_machine.clone();
            Arc::new(move |reason| {
                run(match reason {
                    poodle_node::DismissReason::Escape => {
                        poodle_headless::popover::PopoverEvent::Escape
                    }
                    poodle_node::DismissReason::Outside => {
                        poodle_headless::popover::PopoverEvent::OutsideInteract
                    }
                })
            }) as poodle_node::DismissHandler
        });
        let node = poodle_render::popover(
            &spec,
            &RenderContext::new(&theme),
            &poodle_render::PopoverHandlers {
                on_activate,
                on_dismiss,
                instance_id,
            },
            trigger,
            content,
        );
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

fn floating_overlay(
    trigger: AnyElement,
    surface: Option<AnyElement>,
    placement: OverlayPlacement,
) -> AnyElement {
    let anchor = px(36.0);
    let gap = px(4.0);
    let mut wrapper = div().relative().flex_shrink_0().child(trigger);
    if let Some(surface) = surface {
        let positioned = match placement {
            OverlayPlacement::Bottom | OverlayPlacement::BottomStart => div()
                .absolute()
                .top(anchor + gap)
                .left(px(0.0))
                .child(surface),
            OverlayPlacement::BottomEnd => div()
                .absolute()
                .top(anchor + gap)
                .right(px(0.0))
                .child(surface),
            OverlayPlacement::Top | OverlayPlacement::TopStart => div()
                .absolute()
                .bottom(anchor + gap)
                .left(px(0.0))
                .child(surface),
            OverlayPlacement::TopEnd => div()
                .absolute()
                .bottom(anchor + gap)
                .right(px(0.0))
                .child(surface),
            OverlayPlacement::Right | OverlayPlacement::RightStart => div()
                .absolute()
                .left(anchor + gap)
                .top(px(0.0))
                .child(surface),
            OverlayPlacement::RightEnd => div()
                .absolute()
                .left(anchor + gap)
                .bottom(px(0.0))
                .child(surface),
            OverlayPlacement::Left | OverlayPlacement::LeftStart => div()
                .absolute()
                .right(anchor + gap)
                .top(px(0.0))
                .child(surface),
            OverlayPlacement::LeftEnd => div()
                .absolute()
                .right(anchor + gap)
                .bottom(px(0.0))
                .child(surface),
        };
        wrapper = wrapper.child(positioned);
    }
    wrapper.into_any_element()
}

fn placement_index(placement: OverlayPlacement) -> usize {
    match placement {
        OverlayPlacement::Top => 0,
        OverlayPlacement::TopStart => 1,
        OverlayPlacement::TopEnd => 2,
        OverlayPlacement::Right => 3,
        OverlayPlacement::RightStart => 4,
        OverlayPlacement::RightEnd => 5,
        OverlayPlacement::Bottom => 6,
        OverlayPlacement::BottomStart => 7,
        OverlayPlacement::BottomEnd => 8,
        OverlayPlacement::Left => 9,
        OverlayPlacement::LeftStart => 10,
        OverlayPlacement::LeftEnd => 11,
    }
}

pub(crate) struct DetailItem {
    spec: DetailItemSpec,
    theme: GpuiThemeProvider,
    instance_id: Option<String>,
    value_content: Option<poodle_node::Node>,
    action: Option<poodle_node::Node>,
}

impl DetailItem {
    pub(crate) fn from_spec(spec: DetailItemSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: None,
            value_content: None,
            action: None,
        }
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn with_value_content(mut self, content: impl IntoCompatNode) -> Self {
        self.value_content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn with_action(mut self, action: impl IntoCompatNode) -> Self {
        self.action = Some(action.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut node = poodle_render::detail_item_with_slots(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.value_content,
            self.action,
        );
        if let Some(instance_id) = self.instance_id {
            stamp_detail_item_identity(&mut node, &instance_id);
        }
        node
    }
}

fn stamp_detail_item_identity(node: &mut poodle_node::Node, instance_id: &str) {
    fn stamp(node: &mut poodle_node::Node, id: String) {
        node.id = Some(id.clone());
        node.runtime_id = Some(id);
    }

    fn stamp_parts(node: &mut poodle_node::Node, root_id: &str) {
        if let Some(part) = node.roles.get("part").cloned() {
            stamp(node, format!("{root_id}:{part}"));
        }
        for child in &mut node.children {
            stamp_parts(child, root_id);
        }
    }

    let root_id = format!("detail-item:{instance_id}");
    stamp(node, root_id.clone());
    stamp_parts(node, &root_id);
}

impl IntoCompatNode for DetailItem {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for DetailItem {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct DetailSection {
    spec: DetailSectionSpec,
    theme: GpuiThemeProvider,
    body: Vec<poodle_node::Node>,
    actions: Option<poodle_node::Node>,
}

impl DetailSection {
    pub(crate) fn from_spec(spec: DetailSectionSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            body: Vec::new(),
            actions: None,
        }
    }

    pub(crate) fn with_body(mut self, body: impl IntoCompatNode) -> Self {
        self.body = vec![body.into_compat_node()];
        self
    }

    pub(crate) fn with_body_rows(mut self, rows: Vec<poodle_node::Node>) -> Self {
        self.body = rows;
        self
    }

    pub(crate) fn with_actions(mut self, actions: impl IntoCompatNode) -> Self {
        self.actions = Some(actions.into_compat_node());
        self
    }

    fn into_node(self, scope: Option<&SharedRenderContext<'_>>) -> poodle_node::Node {
        let ctx = RenderContext::new(&self.theme);
        poodle_render::detail_section(&self.spec, scope.unwrap_or(&ctx), self.body, self.actions)
    }
}

impl IntoCompatNode for DetailSection {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node(None)
    }
}

impl IntoElement for DetailSection {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node(None))
    }
}

pub(crate) struct DetailSectionGroup {
    spec: DetailSectionGroupSpec,
    theme: GpuiThemeProvider,
    children: Vec<DetailSection>,
}

impl DetailSectionGroup {
    pub(crate) fn from_spec(spec: DetailSectionGroupSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
        }
    }

    pub(crate) fn child(mut self, child: DetailSection) -> Self {
        self.children.push(child);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::detail_section_group(&self.spec, &RenderContext::new(&self.theme), |scope| {
            self.children
                .into_iter()
                .map(|child| child.into_node(Some(scope)))
                .collect()
        })
    }
}

impl IntoElement for DetailSectionGroup {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct DetailShell {
    spec: DetailShellSpec,
    theme: GpuiThemeProvider,
    header: Option<poodle_node::Node>,
    content: Option<poodle_node::Node>,
    state_content: Option<poodle_node::Node>,
}

impl DetailShell {
    pub(crate) fn from_spec(spec: DetailShellSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            header: None,
            content: None,
            state_content: None,
        }
    }

    pub(crate) fn with_header(mut self, header: impl IntoCompatNode) -> Self {
        self.header = Some(header.into_compat_node());
        self
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    #[expect(
        dead_code,
        reason = "retained for parity with the state-content compatibility contract"
    )]
    pub(crate) fn with_state_content(mut self, content: impl IntoCompatNode) -> Self {
        self.state_content = Some(content.into_compat_node());
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let id = self
            .spec
            .title
            .clone()
            .unwrap_or_else(|| format!("{:?}", self.spec.state));
        let mut node = poodle_render::detail_shell(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.header,
            self.content,
            self.state_content,
        );
        // Repeated stateful ids alias GPUI's element cache when several shell
        // specimens share one page. Keep the old prefix but disambiguate the
        // preview instances.
        node.id = Some(format!("poodle-detail-shell-{id}"));
        node
    }
}

impl IntoElement for DetailShell {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Checkbox {
    spec: CheckboxSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

impl Checkbox {
    pub(crate) fn from_spec(spec: CheckboxSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_change: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let id = self.id_suffix.unwrap_or_else(|| {
            self.spec
                .label
                .clone()
                .unwrap_or_else(|| "anon".to_string())
        });
        let mut node =
            poodle_render::checkbox(&self.spec, &RenderContext::new(&self.theme), self.on_change);
        node.id = Some(format!("poodle-checkbox-{id}"));
        node
    }
}

impl IntoCompatNode for Checkbox {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Checkbox {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

pub(crate) struct Switch {
    spec: SwitchSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

impl Switch {
    pub(crate) fn from_spec(spec: SwitchSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_change: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }
}

impl IntoElement for Switch {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let id = self.id_suffix.unwrap_or_else(|| {
            self.spec
                .label
                .clone()
                .unwrap_or_else(|| "anon".to_string())
        });
        let mut node =
            poodle_render::switch(&self.spec, &RenderContext::new(&self.theme), self.on_change);
        node.id = Some(format!("poodle-switch-{id}"));
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

pub(crate) struct TriStateSwitch {
    spec: TriStateSwitchSpec,
    theme: GpuiThemeProvider,
    id: Option<String>,
    handlers: poodle_render::TriStateSwitchHandlers,
}

impl TriStateSwitch {
    pub(crate) fn from_spec(
        spec: TriStateSwitchSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        let instance_id = instance_id.into();
        Self {
            spec,
            theme: theme.clone(),
            id: Some(instance_id.clone()),
            handlers: poodle_render::TriStateSwitchHandlers::new(instance_id),
        }
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(TriStateValue) + Send + Sync>) -> Self {
        self.handlers.on_value_change = Some(handler);
        self
    }
}

impl IntoElement for TriStateSwitch {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let mut node = poodle_render::tri_state_switch(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        );
        if let Some(id) = self.id {
            node.id = Some(id);
        }
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

pub(crate) struct Slider {
    spec: SliderSpec,
    theme: GpuiThemeProvider,
    id: Option<String>,
    on_change: Option<Arc<dyn Fn(f64) + Send + Sync>>,
}

impl Slider {
    pub(crate) fn from_spec(spec: SliderSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id: None,
            on_change: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id = Some(id.into());
        self
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(f64) + Send + Sync>) -> Self {
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn aria_label(mut self, label: impl Into<String>) -> Self {
        self.spec.aria_label = Some(label.into());
        self
    }
}

impl IntoElement for Slider {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let handlers = poodle_render::SliderHandlers {
            on_change: self.on_change,
            on_value_commit: None,
        };
        if self.spec.variant == poodle_specs::SliderVariant::Block {
            return crate::block_slider_host::slider_element(
                self.spec, self.theme, handlers, self.id,
            );
        }
        let mut node =
            poodle_render::slider(&self.spec, &RenderContext::new(&self.theme), &handlers);
        if let Some(id) = self.id {
            fn stamp(node: &mut poodle_node::Node, id: &str) {
                if node.a11y.role == Some(poodle_node::NodeRole::Slider) {
                    node.id = Some(id.to_owned());
                    return;
                }
                for child in &mut node.children {
                    stamp(child, id);
                }
            }
            stamp(&mut node, &id);
        }
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

pub(crate) struct RangeSlider {
    spec: RangeSliderSpec,
    theme: GpuiThemeProvider,
    id: Option<String>,
    on_change: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
}

impl RangeSlider {
    pub(crate) fn from_spec(spec: RangeSliderSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id: None,
            on_change: None,
        }
    }

    pub(crate) fn on_change(
        mut self,
        interaction_key: impl Into<String>,
        handler: Arc<dyn Fn(f64, f64) + Send + Sync>,
    ) -> Self {
        self.id = Some(format!("poodle-range-slider-{}", interaction_key.into()));
        self.on_change = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for RangeSlider {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let handlers = poodle_render::RangeSliderHandlers {
            on_change: self.on_change,
            on_value_commit: None,
        };
        if self.spec.variant == poodle_specs::SliderVariant::Block {
            return crate::block_slider_host::range_slider_element(
                self.spec, self.theme, handlers, self.id,
            );
        }
        let mut node =
            poodle_render::range_slider(&self.spec, &RenderContext::new(&self.theme), handlers);
        if let Some(id) = self.id {
            node.id = Some(id);
        }
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

pub(crate) struct RadioGroup {
    spec: RadioGroupSpec,
    theme: GpuiThemeProvider,
    id: Option<String>,
    handlers: poodle_render::RadioGroupHandlers,
}

impl RadioGroup {
    pub(crate) fn from_spec(
        spec: RadioGroupSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        let instance_id = instance_id.into();
        Self {
            spec,
            theme: theme.clone(),
            id: Some(instance_id.clone()),
            handlers: poodle_render::RadioGroupHandlers::new(instance_id),
        }
    }

    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_change = Some(handler);
        self
    }
}

impl IntoElement for RadioGroup {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let mut node =
            poodle_render::radio_group(&self.spec, &RenderContext::new(&self.theme), self.handlers);
        if let Some(id) = self.id {
            node.id = Some(id);
        }
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

pub(crate) struct Radio {
    spec: RadioSpec,
    theme: GpuiThemeProvider,
    id: Option<String>,
    on_checked_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

impl Radio {
    pub(crate) fn from_spec(spec: RadioSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            id: None,
            on_checked_change: None,
        }
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id = Some(id.into());
        self
    }

    pub(crate) fn on_checked_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_checked_change = Some(handler);
        self
    }
}

impl IntoElement for Radio {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let mut node = poodle_render::radio(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.on_checked_change,
        );
        if let Some(id) = self.id {
            node.id = Some(id);
        }
        poodle_gpui_node_backend::to_gpui(&node)
    }
}

pub(crate) struct Pagination {
    spec: PaginationSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    on_page_change: Option<Arc<dyn Fn(usize) + Send + Sync>>,
    limit_open: bool,
    on_limit_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    on_page_size_change: Option<Arc<dyn Fn(usize) + Send + Sync>>,
}

impl Pagination {
    pub(crate) fn from_spec(
        spec: PaginationSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            on_page_change: None,
            limit_open: false,
            on_limit_open_change: None,
            on_page_size_change: None,
        }
    }

    pub(crate) fn on_page_change(mut self, handler: Arc<dyn Fn(usize) + Send + Sync>) -> Self {
        self.on_page_change = Some(handler);
        self
    }

    pub(crate) fn limit_selector_open(mut self, open: bool) -> Self {
        self.limit_open = open;
        self
    }

    pub(crate) fn on_limit_open_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_limit_open_change = Some(handler);
        self
    }

    pub(crate) fn on_page_size_change(mut self, handler: Arc<dyn Fn(usize) + Send + Sync>) -> Self {
        self.on_page_size_change = Some(handler);
        self
    }

    pub(crate) fn size(mut self, size: ControlSize) -> Self {
        self.spec.size = Some(size);
        self
    }

    pub(crate) fn with_density(mut self, density: ControlDensity) -> Self {
        self.spec.density = Some(density);
        self
    }
}

impl IntoElement for Pagination {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        let handlers = poodle_render::PaginationHandlers {
            page_change: self.on_page_change,
            limit_open: self.limit_open,
            limit_open_change: self.on_limit_open_change,
            page_size_change: self.on_page_size_change,
            ..poodle_render::PaginationHandlers::new(self.instance_id)
        };
        poodle_gpui_node_backend::to_gpui(&poodle_render::pagination_with_handlers(
            &self.spec,
            &RenderContext::new(&self.theme),
            &handlers,
        ))
    }
}

pub(crate) struct Stepper {
    spec: StepperSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::StepperHandlers,
}

impl Stepper {
    pub(crate) fn from_spec(spec: StepperSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::StepperHandlers::default(),
        }
    }

    /// Selection. The trigger navigates and nothing else — see `stepper.md`
    /// §2 for why this is not the same control as re-run.
    pub(crate) fn on_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_change = Some(handler);
        self
    }

    /// Re-run of one completed step. Separate from `on_change` because a
    /// re-run spends whatever the step costs and must never also select.
    pub(crate) fn on_rerun(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_rerun = Some(handler);
        self
    }

    pub(crate) fn on_collapsed_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.handlers.on_collapsed_change = Some(handler);
        self
    }
}

impl IntoElement for Stepper {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&poodle_render::stepper(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.handlers,
        ))
    }
}

pub(crate) struct IconButton {
    spec: IconButtonSpec,
    theme: GpuiThemeProvider,
    id_suffix: Option<String>,
    on_click: Option<Arc<dyn Fn() + Send + Sync>>,
    on_pressed_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    motion_policy: MotionPolicy,
    first_frame_committed: bool,
}

impl IconButton {
    pub(crate) fn from_spec(spec: IconButtonSpec, theme: &GpuiThemeProvider) -> Self {
        let motion = PreviewMotionState::current();
        Self {
            spec,
            theme: theme.clone(),
            id_suffix: None,
            on_click: None,
            on_pressed_change: None,
            motion_policy: motion.motion_policy,
            first_frame_committed: motion.first_frame_committed,
        }
    }

    pub(crate) fn from_spec_with_context(
        spec: IconButtonSpec,
        theme: &GpuiThemeProvider,
        context: &SharedRenderContext<'_>,
    ) -> Self {
        let mut button = Self::from_spec(spec, theme);
        button.motion_policy = context.motion_policy();
        button.first_frame_committed = context.first_frame_committed();
        button
    }

    pub(crate) fn with_id(mut self, id: impl Into<String>) -> Self {
        self.id_suffix = Some(id.into());
        self
    }

    pub(crate) fn on_click(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.on_click = Some(handler);
        self
    }

    pub(crate) fn on_pressed_change(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_pressed_change = Some(handler);
        self
    }

    pub(crate) fn into_node_with(self, ctx: &SharedRenderContext<'_>) -> poodle_node::Node {
        let id = self
            .id_suffix
            .unwrap_or_else(|| self.spec.icon.clone().unwrap_or_default());
        let mut node = poodle_render::icon_button_with_handlers(
            &self.spec,
            ctx,
            poodle_render::IconButtonHandlers {
                on_click: self.on_click,
                on_pressed_change: self.on_pressed_change,
            },
        );
        node.id = Some(format!("poodle-icon-btn-{id}"));
        node
    }

    fn into_node(self) -> poodle_node::Node {
        let theme = self.theme.clone();
        let context = RenderContext::new_with_motion_policy(
            &theme,
            self.motion_policy,
            self.first_frame_committed,
        );
        self.into_node_with(&context)
    }

    /// Deferred construction for a scoped slot (architecture 010): the
    /// boundary invokes the builder with its internal presentation scope.
    pub(crate) fn into_slot(self) -> SlotBuilder<'static> {
        std::boxed::Box::new(move |ctx| self.into_node_with(ctx))
    }
}

impl IntoCompatNode for IconButton {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for IconButton {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

// ── Media and relative-time leaves (g12.019 Wave 41) ────────────────────────
//
// AudioPlayer has an optional native media-action bridge; VideoPlayer and
// TimeAgo stay plain `Spec + Theme -> Node` recipes. The native visual gate
// skips these slugs as non-deterministic (media playhead, wall-clock copy), so
// their proof is the shared render recipe plus the preview build, not a pixel
// capture.

pub(crate) struct AudioPlayer;

impl AudioPlayer {
    pub(crate) fn from_spec(spec: AudioPlayerSpec, theme: &GpuiThemeProvider) -> AnyElement {
        Self::from_spec_with_handlers(spec, theme, &poodle_render::AudioPlayerHandlers::default())
    }

    pub(crate) fn from_spec_with_handlers(
        spec: AudioPlayerSpec,
        theme: &GpuiThemeProvider,
        handlers: &poodle_render::AudioPlayerHandlers,
    ) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::audio_player_with_handlers(
            &spec,
            &RenderContext::new(theme),
            handlers,
        ))
    }
}

pub(crate) struct VideoPlayer;

impl VideoPlayer {
    pub(crate) fn from_spec(spec: VideoPlayerSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::video_player(
            &spec,
            &RenderContext::new(theme),
        ))
    }
}

pub(crate) struct TimeAgo;

impl TimeAgo {
    pub(crate) fn from_spec(spec: TimeAgoSpec, theme: &GpuiThemeProvider) -> AnyElement {
        poodle_gpui_node_backend::to_gpui(&poodle_render::time_ago(
            &spec,
            &RenderContext::new(theme),
        ))
    }
}

// ── SplitView (g12.019 Wave 42) ────────────────────────────────────────────

pub(crate) struct SplitView {
    spec: SplitViewSpec,
    theme: GpuiThemeProvider,
    primary: Option<poodle_node::Node>,
    secondary: Option<poodle_node::Node>,
    extent_px: f32,
    on_ratio_change: Option<Arc<dyn Fn(f32) + Send + Sync>>,
}

impl SplitView {
    /// Fallback split extent when a caller does not declare one, matching the
    /// preview's usual content-column width.
    const DEFAULT_EXTENT_PX: f32 = 640.0;

    pub(crate) fn from_spec(spec: SplitViewSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            primary: None,
            secondary: None,
            extent_px: Self::DEFAULT_EXTENT_PX,
            on_ratio_change: None,
        }
    }

    pub(crate) fn with_primary(mut self, child: impl IntoCompatNode) -> Self {
        self.primary = Some(child.into_compat_node());
        self
    }

    pub(crate) fn with_secondary(mut self, child: impl IntoCompatNode) -> Self {
        self.secondary = Some(child.into_compat_node());
        self
    }

    /// Declare the split's axis extent in logical px.
    ///
    /// The node vocabulary carries per-frame drag deltas only — absolute
    /// positions depend on layout, which a component never sees — so turning
    /// the divider's gesture back into a ratio needs the axis length from the
    /// caller. This is the same trade `poodle_render::slider` makes with its
    /// fixed track basis; the old tier read it from the drag event's container
    /// bounds instead.
    pub(crate) fn with_extent_px(mut self, extent: f32) -> Self {
        self.extent_px = extent.max(1.0);
        self
    }

    pub(crate) fn on_ratio_change(mut self, handler: Arc<dyn Fn(f32) + Send + Sync>) -> Self {
        self.on_ratio_change = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let mut handlers = poodle_render::SplitViewHandlers::default();

        if let Some(on_ratio) = self.on_ratio_change {
            if !self.spec.is_disabled {
                let is_horizontal = self.spec.orientation == Orientation::Horizontal;
                let extent = self.extent_px;
                // The gesture streams deltas, so the running ratio lives across
                // frames next to the handler rather than in specimen state.
                let live = Arc::new(std::sync::atomic::AtomicU32::new(
                    self.spec.current_ratio().to_bits(),
                ));
                let seed = self.spec.current_ratio();
                handlers.on_resize = Some(Arc::new(move |phase, delta| {
                    use std::sync::atomic::Ordering;
                    match phase {
                        poodle_render::ResizePhase::Start => {
                            live.store(seed.to_bits(), Ordering::SeqCst);
                        }
                        poodle_render::ResizePhase::Move => {
                            // `delta` is already the axis delta the orientation
                            // selects, so both orientations divide by the same
                            // declared extent.
                            let _ = is_horizontal;
                            let current = f32::from_bits(live.load(Ordering::SeqCst));
                            let next = (current + delta / extent).clamp(0.05, 0.95);
                            live.store(next.to_bits(), Ordering::SeqCst);
                            on_ratio(next);
                        }
                        poodle_render::ResizePhase::End => {}
                    }
                }));
            }
        }

        poodle_render::split_view(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.primary,
            self.secondary,
            handlers,
        )
    }
}

impl IntoCompatNode for SplitView {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for SplitView {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

// ── DockRegion (g12.019 Wave 42) ───────────────────────────────────────────

pub(crate) struct DockRegion {
    spec: DockRegionSpec,
    theme: GpuiThemeProvider,
    content: Option<poodle_node::Node>,
    on_tab_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    on_collapse_toggle: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    instance_id: Option<String>,
    on_panel_drop: Option<Arc<dyn Fn(&poodle_render::DockPanelDrop) + Send + Sync>>,
    on_reorder: Option<Arc<dyn Fn(&[String]) + Send + Sync>>,
    accept_panel: Option<Arc<dyn Fn(&str, &str) -> bool + Send + Sync>>,
    cross_window_drag_source: Option<Arc<dyn poodle_node::CrossWindowDragSourceBridge>>,
}

impl DockRegion {
    pub(crate) fn from_spec(spec: DockRegionSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            content: None,
            on_panel_drop: None,
            on_reorder: None,
            accept_panel: None,
            cross_window_drag_source: None,
            on_tab_change: None,
            on_collapse_toggle: None,
            instance_id: None,
        }
    }

    pub(crate) fn with_content(mut self, content: impl IntoCompatNode) -> Self {
        self.content = Some(content.into_compat_node());
        self
    }

    pub(crate) fn on_tab_change(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.on_tab_change = Some(handler);
        self
    }

    pub(crate) fn on_collapse_toggle(mut self, handler: Arc<dyn Fn(bool) + Send + Sync>) -> Self {
        self.on_collapse_toggle = Some(handler);
        self
    }

    pub(crate) fn with_instance_id(mut self, instance_id: impl Into<String>) -> Self {
        self.instance_id = Some(instance_id.into());
        self
    }

    pub(crate) fn cross_window_drag_source(
        mut self,
        bridge: Arc<dyn poodle_node::CrossWindowDragSourceBridge>,
    ) -> Self {
        self.cross_window_drag_source = Some(bridge);
        self
    }

    pub(crate) fn on_panel_drop(
        mut self,
        handler: Arc<dyn Fn(&poodle_render::DockPanelDrop) + Send + Sync>,
    ) -> Self {
        self.on_panel_drop = Some(handler);
        self
    }

    pub(crate) fn on_reorder(mut self, handler: Arc<dyn Fn(&[String]) + Send + Sync>) -> Self {
        self.on_reorder = Some(handler);
        self
    }

    pub(crate) fn accept_panel(
        mut self,
        handler: Arc<dyn Fn(&str, &str) -> bool + Send + Sync>,
    ) -> Self {
        self.accept_panel = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        let handlers = poodle_render::DockRegionHandlers {
            on_tab_change: self.on_tab_change,
            on_collapse_toggle: self.on_collapse_toggle,
            instance_id: self.instance_id,
            on_panel_drop: self.on_panel_drop,
            on_reorder: self.on_reorder,
            accept_panel: self.accept_panel,
            cross_window_drag_source: self.cross_window_drag_source,
        };
        poodle_render::dock_region(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.content,
            handlers,
        )
    }
}

impl IntoCompatNode for DockRegion {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for DockRegion {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

// ── BlockEditor (g12.019 Wave 44) ──────────────────────────────────────────

pub(crate) struct BlockEditor {
    spec: BlockEditorSpec,
    theme: GpuiThemeProvider,
    children: Vec<SlotBuilder<'static>>,
    handlers: poodle_render::BlockEditorHandlers,
}

impl BlockEditor {
    pub(crate) fn from_spec(
        spec: BlockEditorSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            children: Vec::new(),
            handlers: poodle_render::BlockEditorHandlers::new(instance_id),
        }
    }

    /// Caller-owned block bodies, for consumers that own the block vocabulary
    /// instead of driving it through `spec.blocks`.
    pub(crate) fn with_child(
        mut self,
        child: impl FnOnce(&SharedRenderContext<'_>) -> poodle_node::Node + 'static,
    ) -> Self {
        self.children.push(std::boxed::Box::new(child));
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::block_editor_with_children(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.children,
            self.handlers,
        )
    }
}

impl IntoCompatNode for BlockEditor {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for BlockEditor {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

// ── LogList (g12.019 Wave 45) ──────────────────────────────────────────────

pub(crate) struct LogList {
    spec: LogListSpec,
    theme: GpuiThemeProvider,
    instance_id: String,
    handlers: poodle_render::LogListHandlers,
}

impl LogList {
    pub(crate) fn from_spec(
        spec: LogListSpec,
        theme: &GpuiThemeProvider,
        instance_id: impl Into<String>,
    ) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            instance_id: instance_id.into(),
            handlers: poodle_render::LogListHandlers::default(),
        }
    }

    pub(crate) fn on_clear_filters(mut self, handler: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.handlers.on_clear_filters = Some(handler);
        self
    }

    pub(crate) fn on_navigate(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_navigate = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::log_list(
            &self.spec,
            &RenderContext::new(&self.theme),
            self.instance_id,
            self.handlers,
        )
    }
}

impl IntoCompatNode for LogList {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for LogList {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}

// ── Tree (g12.019 Wave 46) ─────────────────────────────────────────────────
//
// Tree is the only specimen that needed the interaction vocabulary widened.
// The four channels it added — modifier-aware activation, secondary
// activation with an anchor, navigation keys, and payload/zone drag — now
// live on `poodle_node::Interaction`, so this bridge only names handlers.

pub(crate) struct Tree {
    spec: TreeSpec,
    theme: GpuiThemeProvider,
    handlers: poodle_render::TreeHandlers,
}

impl Tree {
    pub(crate) fn from_spec(spec: TreeSpec, theme: &GpuiThemeProvider) -> Self {
        Self {
            spec,
            theme: theme.clone(),
            handlers: poodle_render::TreeHandlers::default(),
        }
    }

    pub(crate) fn focused_value(mut self, value: impl Into<String>) -> Self {
        self.spec.focused_value = Some(value.into());
        self
    }

    pub(crate) fn on_toggle_expand(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_toggle_expand = Some(handler);
        self
    }

    pub(crate) fn on_check(mut self, handler: Arc<dyn Fn(&str) + Send + Sync>) -> Self {
        self.handlers.on_check = Some(handler);
        self
    }

    pub(crate) fn on_select_modified(
        mut self,
        handler: Arc<dyn Fn(&str, poodle_node::NodeModifiers) + Send + Sync>,
    ) -> Self {
        self.handlers.on_select_modified = Some(handler);
        self
    }

    pub(crate) fn on_context_menu(
        mut self,
        handler: Arc<dyn Fn(&str, poodle_node::NodePoint) + Send + Sync>,
    ) -> Self {
        self.handlers.on_context_menu = Some(handler);
        self
    }

    pub(crate) fn on_key(
        mut self,
        handler: Arc<dyn Fn(&str, poodle_node::NodeKey, poodle_node::NodeModifiers) + Send + Sync>,
    ) -> Self {
        self.handlers.on_key = Some(handler);
        self
    }

    pub(crate) fn on_drag_over(
        mut self,
        handler: Arc<dyn Fn(&str, &str, poodle_node::DropEdge) + Send + Sync>,
    ) -> Self {
        self.handlers.on_drag_over = Some(handler);
        self
    }

    pub(crate) fn on_reorder(
        mut self,
        handler: Arc<dyn Fn(&str, &str, poodle_node::DropEdge) + Send + Sync>,
    ) -> Self {
        self.handlers.on_reorder = Some(handler);
        self
    }

    fn into_node(self) -> poodle_node::Node {
        poodle_render::tree(&self.spec, &RenderContext::new(&self.theme), self.handlers)
    }
}

impl IntoCompatNode for Tree {
    fn into_compat_node(self) -> poodle_node::Node {
        self.into_node()
    }
}

impl IntoElement for Tree {
    type Element = AnyElement;

    fn into_element(self) -> Self::Element {
        poodle_gpui_node_backend::to_gpui(&self.into_node())
    }
}
