//! Embeddable GPUI preview for the Poodle design system.
//!
//! The library exposes the same catalogue root and assets used by the standalone preview app.
#![recursion_limit = "512"]

mod app_state;
mod block_slider_host;
mod component_registry;
mod contract_usage_docs;
#[allow(dead_code)]
mod icon_geometry_host;
mod node_compat;
mod presentation_axes;
mod providers;
mod specimen_capture;
#[cfg(all(test, feature = "native-preview", target_os = "macos"))]
mod specimen_probe;
mod specimens;
mod style_bridge;
mod token_view;
mod usage_docs_view;

/// The scene's generated Rust artifact (card 036): plain data, no Poodle
/// crate imports — pulled in via the `poodle-tokens` `#[path]` mechanism
/// (g13-b003 R1 names it as the shape g13 follows).
#[path = "generated/preview-shell.rs"]
mod generated_shell;

use std::borrow::Cow;
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
#[cfg(all(feature = "native-preview", target_os = "macos"))]
use std::sync::mpsc;
#[cfg(all(feature = "native-preview", target_os = "macos"))]
use std::sync::mpsc::Sender;
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::OnceLock;
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
use std::time::Duration;

use gpui::prelude::FluentBuilder;
use gpui::*;
use poodle_adapter::ThemeProvider;
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
use poodle_headless::motion_policy::MotionPolicy;
use poodle_specs::{
    CodeSpec, ControlDensity as SpecControlDensity, ControlSize as SpecControlSize,
    SemanticControlSizeRole, SidebarNavGroup, SidebarNavItem, SidebarNavSpec, SliderSpec,
    TabDefinition, TabVariant, TabsSpec, TextInputSpec, ThemeSelectSpec,
};
use serde::Deserialize;

/// Assets loaded by the standalone preview and embedders.
#[derive(Clone, Debug)]
pub struct PreviewAssets {
    base: PathBuf,
}

impl PreviewAssets {
    /// Uses the preview crate's manifest directory as the asset root.
    pub fn from_preview_manifest_dir() -> Self {
        Self::new(PathBuf::from(env!("CARGO_MANIFEST_DIR")))
    }

    /// Loads assets relative to `base`, which should be the preview crate directory.
    pub fn new(base: PathBuf) -> Self {
        Self { base }
    }
}

impl AssetSource for PreviewAssets {
    fn load(&self, path: &str) -> anyhow::Result<Option<Cow<'static, [u8]>>> {
        let full_path = path.strip_prefix("assets/icons/").map_or_else(
            || self.base.join(path),
            |name| self.base.join("../../render/assets/icons").join(name),
        );
        match std::fs::read(&full_path) {
            Ok(data) => Ok(Some(Cow::Owned(data))),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    fn list(&self, path: &str) -> anyhow::Result<Vec<SharedString>> {
        let full_path = if path == "assets/icons" {
            self.base.join("../../render/assets/icons")
        } else {
            self.base.join(path)
        };
        match std::fs::read_dir(&full_path) {
            Ok(entries) => Ok(entries
                .filter_map(|entry| {
                    entry
                        .ok()
                        .and_then(|e| e.file_name().into_string().ok())
                        .map(SharedString::from)
                })
                .collect()),
            Err(_) => Ok(vec![]),
        }
    }
}

/// Loads the Inter static font weights bundled with the preview crate.
pub fn load_preview_fonts(cx: &mut App) {
    let font_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("assets/fonts");
    let fonts_to_load: Vec<Cow<'static, [u8]>> = [
        "Inter-Regular.ttf",  // 400
        "Inter-Medium.ttf",   // 500
        "Inter-SemiBold.ttf", // 600
        "Inter-Bold.ttf",     // 700
    ]
    .iter()
    .filter_map(|name| std::fs::read(font_dir.join(name)).ok().map(Cow::Owned))
    .collect();

    if !fonts_to_load.is_empty() {
        cx.text_system().add_fonts(fonts_to_load).ok();
    }
}

use crate::node_compat::{Code, SidebarNav, Slider, Tabs, TextInput, ThemeSelect};
use app_state::{
    AppState, ChromeEvent, ControlSize, Density, NodeSpecimenEvent, Section, ThemePreset,
    TokenPanel, CONTRAST_MAX, CONTRAST_MIN,
};
use component_registry::{
    family_by_id, family_is_disclosed, find_component, grouped_sections, package_name,
    search_components,
};
use contract_usage_docs::load_contract_usage_docs;
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
use specimen_capture::CaptureState;
use style_bridge::color_to_hsla;

// Global keyboard actions
actions!(poodle_preview, [Quit, CloseWindow]);

/// Root view for the preview application.
pub struct PreviewRoot {
    state: AppState,
    first_frame_commit_scheduled: bool,
    catalogue_sidebar: Entity<CatalogueSidebar>,
    component_page_list: ListState,
    component_page_key: Option<ComponentPageKey>,
    /// This window's drag-and-drop controller. The preview app is one
    /// provider, so every reorderable specimen on the page shares one session
    /// and none of them can start a second while the first is open.
    drag: poodle_gpui_node_backend::DragDropController,
    /// This window's provider census. It is what notices a provider that
    /// stopped rendering, and it is the only place GPUI's own drag can be
    /// stopped when the controller that owned it is gone.
    drag_host: poodle_gpui_node_backend::DragDropWindowHost,
}

/// Initial navigation and display overrides for an embedded preview.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct PreviewEmbedOptions {
    /// Component catalogue slug to open initially.
    pub component: Option<String>,
    /// Theme label, such as `eclipse` or `graphite`.
    pub theme: Option<String>,
    /// Control-size label: `xs`, `sm`, `md`, `lg`, or `xl`.
    pub size: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct ComponentPageKey {
    slug: &'static str,
    theme: ThemePreset,
    density: Density,
    control_size: ControlSize,
    contrast: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct CatalogueSidebarKey {
    theme: ThemePreset,
    density: Density,
    control_size: ControlSize,
    contrast: u32,
    component_search: String,
    active_component_slug: Option<String>,
}

struct CatalogueSidebar {
    key: CatalogueSidebarKey,
    theme: poodle_gpui::GpuiThemeProvider,
    node_events: std::sync::Arc<std::sync::Mutex<Vec<NodeSpecimenEvent>>>,
    user_disclosure: HashMap<String, bool>,
}

impl CatalogueSidebarKey {
    fn from_state(state: &AppState) -> Self {
        Self {
            theme: state.theme_preset,
            density: state.density,
            control_size: state.control_size,
            contrast: state.contrast.to_bits(),
            component_search: state.component_search.clone(),
            active_component_slug: state.active_component_slug.clone(),
        }
    }
}

impl CatalogueSidebar {
    fn new(state: &AppState) -> Self {
        Self {
            key: CatalogueSidebarKey::from_state(state),
            theme: state.theme.clone(),
            node_events: std::sync::Arc::clone(&state.node_events),
            user_disclosure: HashMap::new(),
        }
    }

    fn sync(&mut self, state: &AppState, cx: &mut Context<Self>) {
        let key = CatalogueSidebarKey::from_state(state);
        if self.key != key {
            if self.key.active_component_slug != key.active_component_slug {
                if let Some(active) = key
                    .active_component_slug
                    .as_deref()
                    .and_then(find_component)
                {
                    self.user_disclosure.remove(active.family.id());
                }
            }
            self.key = key;
            self.theme = state.theme.clone();
            cx.notify();
        }
    }
}

impl Render for CatalogueSidebar {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let border_subtle = self.theme.resolve_color("color.border.subtle");
        let selected = self.theme.resolve_color("color.select.neutral");
        let text_primary = self.theme.resolve_color("color.text.primary");
        let text_secondary = self.theme.resolve_color("color.text.secondary");
        let query = self.key.component_search.trim();
        let active_slug = self.key.active_component_slug.as_deref();
        let density = sidebar_nav_density(self.key.density);
        let size = sidebar_nav_size(self.key.control_size);
        let queue = std::sync::Arc::clone(&self.node_events);

        let mut sidebar = div()
            .id("catalogue-sidebar")
            .debug_selector(|| "preview-shell-sidebar".to_string())
            .size_full()
            .overflow_y_scroll()
            .border_r_1()
            .border_color(color_to_hsla(border_subtle).opacity(0.6))
            .px(px(6.0))
            .py(px(10.0))
            .flex()
            .flex_col()
            .gap(px(12.0));

        if !query.is_empty() {
            let results = search_components(query);
            if results.is_empty() {
                sidebar = sidebar.child(
                    div()
                        .px(px(8.0))
                        .py(px(8.0))
                        .text_sm()
                        .text_color(color_to_hsla(text_secondary))
                        .child("No matching components."),
                );
            }
            for component in results {
                let slug = component.slug;
                let family = family_by_id(component.family);
                let crumb = format!("{} · {}", family.label, component.kind.label());
                sidebar = sidebar.child(
                    div()
                        .id(SharedString::from(format!("catalogue-result-{slug}")))
                        .px(px(8.0))
                        .py(px(6.0))
                        .rounded(px(6.0))
                        .cursor_pointer()
                        .when(active_slug == Some(slug), |el| {
                            el.bg(color_to_hsla(selected))
                        })
                        .child(
                            div()
                                .text_sm()
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(color_to_hsla(text_primary))
                                .child(component.display_name),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(color_to_hsla(text_secondary))
                                .child(crumb),
                        )
                        .on_click({
                            let queue = std::sync::Arc::clone(&queue);
                            move |_event: &ClickEvent, _window, _cx| {
                                queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                    ChromeEvent::ActiveComponent(slug.to_string()),
                                ));
                            }
                        }),
                );
            }
            return sidebar;
        }

        for section in grouped_sections("") {
            let mut section_el = div()
                .id(SharedString::from(format!(
                    "catalogue-section-{}",
                    section.section.id()
                )))
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(
                    div()
                        .px(px(8.0))
                        .text_size(px(11.0))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(color_to_hsla(text_secondary))
                        .child(section.label.to_ascii_uppercase()),
                );

            for family in section.families {
                let family_id = family.family.id().to_string();
                let open = family_is_disclosed(family.family, active_slug, &self.user_disclosure);
                let count = family.items.len();
                let chevron = if open { "▾" } else { "▸" };
                let mut family_el = div()
                    .id(SharedString::from(format!("catalogue-family-{family_id}")))
                    .flex()
                    .flex_col()
                    .child(
                        div()
                            .id(SharedString::from(format!(
                                "catalogue-family-toggle-{family_id}"
                            )))
                            .px(px(8.0))
                            .py(px(5.0))
                            .rounded(px(6.0))
                            .cursor_pointer()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(color_to_hsla(text_secondary))
                                    .child(chevron),
                            )
                            .child(
                                div()
                                    .flex_1()
                                    .text_sm()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(color_to_hsla(text_primary))
                                    .child(family.label),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(color_to_hsla(text_secondary))
                                    .child(format!("{count}")),
                            )
                            .on_click(cx.listener(
                                move |this, _event: &ClickEvent, _window, cx| {
                                    this.user_disclosure.insert(family_id.clone(), !open);
                                    cx.notify();
                                },
                            )),
                    );

                if open {
                    let items = family
                        .items
                        .iter()
                        .map(|component| {
                            SidebarNavItem::new(component.slug, component.display_name)
                        })
                        .collect();
                    let mut spec =
                        SidebarNavSpec::new(vec![SidebarNavGroup::new(family.family.id(), items)])
                            .with_aria_label(family.label)
                            .with_density(density)
                            .with_size(size)
                            .with_size_role(SemanticControlSizeRole::Chrome);
                    if let Some(active) = active_slug {
                        spec = spec.with_value(active);
                    }
                    family_el =
                        family_el.child(SidebarNav::from_spec(spec, &self.theme).on_change({
                            let queue = std::sync::Arc::clone(&queue);
                            std::sync::Arc::new(move |val: &str| {
                                queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                    ChromeEvent::ActiveComponent(val.to_string()),
                                ));
                            })
                        }));
                }

                section_el = section_el.child(family_el);
            }

            sidebar = sidebar.child(section_el);
        }

        sidebar
    }
}

impl PreviewRoot {
    fn new(cx: &mut Context<Self>) -> Self {
        Self::new_embedded(PreviewEmbedOptions::default(), cx)
    }

    /// Builds the production catalogue root with optional component and display overrides.
    pub fn new_embedded(options: PreviewEmbedOptions, cx: &mut Context<Self>) -> Self {
        let mut state = AppState::new();
        if let Some(theme) = options.theme.as_deref().and_then(parse_theme_preset) {
            state.theme_preset = theme;
        }
        if let Some(size) = options.size.as_deref().and_then(parse_control_size) {
            state.control_size = size;
        }
        state.rebuild_theme();
        if let Some(component) = options.component.as_deref().and_then(find_component) {
            state.active_component_slug = Some(component.slug.to_owned());
        }
        let catalogue_sidebar = cx.new(|_| CatalogueSidebar::new(&state));
        Self {
            state,
            first_frame_commit_scheduled: false,
            catalogue_sidebar,
            component_page_list: ListState::new(3, ListAlignment::Top, px(256.0)),
            component_page_key: None,
            drag: poodle_gpui_node_backend::DragDropController::new(),
            drag_host: poodle_gpui_node_backend::DragDropWindowHost::new(),
        }
    }

    /// Navigates to a catalogue component, or shows the overview for a missing or unknown slug.
    pub fn set_component(&mut self, slug: Option<&str>, cx: &mut Context<Self>) {
        let active = slug.and_then(find_component);
        self.state.section = Section::Components;
        self.state.active_component_slug = active.map(|component| component.slug.to_owned());
        if self.state.active_component_slug.is_none() {
            self.state.component_search.clear();
        }
        self.component_page_key = None;
        self.component_page_list.reset(3);
        cx.notify();
    }

    /// Returns the selected component slug for synchronizing another preview pane.
    pub fn active_component_slug(&self) -> Option<&str> {
        self.state.active_component_slug.as_deref()
    }

    /// Applies theme and control-size labels, using the preview defaults for missing or unknown values.
    pub fn set_theme_and_size(
        &mut self,
        theme: Option<&str>,
        size: Option<&str>,
        cx: &mut Context<Self>,
    ) {
        self.state.theme_preset = theme
            .and_then(parse_theme_preset)
            .unwrap_or(app_state::DEFAULT_THEME_PRESET);
        self.state.control_size = size
            .and_then(parse_control_size)
            .unwrap_or(app_state::DEFAULT_CONTROL_SIZE);
        self.state.rebuild_theme();
        self.component_page_key = None;
        self.component_page_list.reset(3);
        cx.notify();
    }

    fn commit_first_frame(&mut self, cx: &mut Context<Self>) {
        self.state.first_frame_committed = true;
        self.first_frame_commit_scheduled = false;
        cx.notify();
    }

    /// Generation-guarded copy-feedback clear for [`AppState::start_copy_resets`].
    fn apply_copy_reset(&mut self, key: &str, generation: u64) -> bool {
        self.state.clear_copy_if_current(key, generation)
    }
}

fn sidebar_nav_density(density: Density) -> SpecControlDensity {
    match density {
        Density::Compact => SpecControlDensity::Compact,
        Density::Default => SpecControlDensity::Default,
        Density::Comfortable => SpecControlDensity::Comfortable,
    }
}

fn parse_theme_preset(value: &str) -> Option<ThemePreset> {
    ThemePreset::parse(value)
}

fn parse_control_size(value: &str) -> Option<ControlSize> {
    ControlSize::parse(value)
}

fn sidebar_nav_size(size: ControlSize) -> SpecControlSize {
    match size {
        ControlSize::Xs => SpecControlSize::Xs,
        ControlSize::Sm => SpecControlSize::Sm,
        ControlSize::Md => SpecControlSize::Md,
        ControlSize::Lg => SpecControlSize::Lg,
        ControlSize::Xl => SpecControlSize::Xl,
    }
}

impl Render for PreviewRoot {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let _root_context_scope = node_compat::PreviewRootContextScope::enter_state(
            self.state.motion_policy,
            self.state.first_frame_committed,
        );
        if !self.state.first_frame_committed && !self.first_frame_commit_scheduled {
            self.first_frame_commit_scheduled = true;
            cx.on_next_frame(window, |root, _window, cx| {
                root.commit_first_frame(cx);
            });
        }
        // The overlay host's frame boundary: the layer registry, bounds, and
        // focus queue are rebuilt once per rendered frame, not per converted
        // component — the same boundary the headless test driver uses.
        // overlay_frame_end_for is deferred to the end of this effect cycle so a
        // removed continuous-value host cancels in the same frame. Tooltip
        // prepare/sweep bind to this window's handle.
        let window_handle = window.window_handle();
        poodle_gpui_node_backend::overlay_frame_begin_for(window_handle, cx);
        cx.defer(move |_cx| {
            poodle_gpui_node_backend::overlay_frame_end_for(window_handle);
        });
        // Apply interactions node-backed specimens reported since the last frame.
        let specimen_changed = self.state.drain_node_events();
        if specimen_changed {
            self.component_page_list.reset(3);
        }
        // Open the OS prompts for any pending single-file picks and await
        // them in tasks (g15.007): dialog completion drives the render, and
        // a route change makes a late result stale so it cannot land.
        let root_weak = cx.entity().downgrade();
        self.state.start_file_picks(window, cx, &root_weak);
        // Latch-clearing timers for code-copy feedback (contract §4). Like
        // the file-pick tasks above, each press schedules its own reset.
        self.state
            .start_copy_resets(window, cx, &root_weak, PreviewRoot::apply_copy_reset);
        // Restart the backend's generated-id counter so a node that declares no
        // id keeps the same ElementId between frames. gpui keys a click's
        // pending mouse-down by element id, and a real click spans frames.
        poodle_gpui_node_backend::reset_element_ids();
        let theme = &self.state.theme;

        if self.state.specimen_capture {
            let frame = specimen_capture_frame();
            let canvas_bg = theme.resolve_color("color.background.canvas");
            let text_primary = theme.resolve_color("color.text.primary");
            let slug = self
                .state
                .active_component_slug
                .as_deref()
                .expect("specimen capture requires a selected component");
            let capture = div()
                .w(px(frame.logical_width))
                .h(px(frame.logical_height))
                .p(px(frame.padding))
                .flex()
                .flex_col()
                .font_family("Inter")
                .bg(color_to_hsla(canvas_bg))
                .text_color(color_to_hsla(text_primary))
                .child(self.render_component_specimen(slug, cx))
                .debug_selector(|| "specimen-capture-frame".to_string());
            let drag = self.drag.clone();
            let drag_host = self.drag_host.clone();
            return poodle_gpui_node_backend::drag_drop_window_host(&drag_host, || {
                poodle_gpui_node_backend::drag_drop_provider(&drag, || {
                    poodle_gpui_node_backend::attach_overlay_host(capture, window_handle)
                })
            });
        }

        let canvas_bg = theme.resolve_color("color.background.canvas");
        let elevated_bg = theme.resolve_color("color.background.elevated");
        let panel_bg = theme.resolve_color("color.background.panel");
        let text_primary = theme.resolve_color("color.text.primary");
        let text_secondary = theme.resolve_color("color.text.secondary");
        let accent = theme.resolve_color("color.accent.base");
        let border_subtle = theme.resolve_color("color.border.subtle");
        let border = theme.resolve_color("color.border.default");

        let top_bar_h = px(55.0);
        let controls_h = px(80.0);

        // The window-level host: every pointer-down and Escape is routed
        // through the node backend's layer registry, and Tab and Shift+Tab
        // reach gpui's own sequential focus traversal (the same wiring the
        // headless mount host uses), so production dismissal and keyboard
        // traversal execute through the real event tree.
        //
        // The drag provider wraps it: every drag source and drop target built
        // below registers with this window's own controller, and the
        // controller — not a backend global — owns capture, hit testing,
        // release, and cancellation.
        let drag = self.drag.clone();
        let drag_host = self.drag_host.clone();
        poodle_gpui_node_backend::drag_drop_window_host(&drag_host, || {
            poodle_gpui_node_backend::drag_drop_provider(&drag, || {
                poodle_gpui_node_backend::attach_overlay_host(
                    div()
                        .size_full()
                        .flex()
                        .flex_col()
                        .debug_selector(|| "preview-shell-root".to_string())
                        .font_family("Inter")
                        .bg(color_to_hsla(canvas_bg))
                        .text_color(color_to_hsla(text_primary))
                        // ── Top bar ──────────────────────────────────────────────
                        .child(
                            div()
                                .w_full()
                                .h(top_bar_h)
                                .debug_selector(|| "preview-shell-topbar".to_string())
                                .flex()
                                .items_center()
                                .gap(px(16.0))
                                .px(px(16.0))
                                .py(px(8.0))
                                .flex_shrink_0()
                                .bg(color_to_hsla(elevated_bg))
                                .border_b_1()
                                .border_color(color_to_hsla(border_subtle))
                                // Title — bold, 16px
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(6.0))
                                        .text_size(px(16.0))
                                        .font_weight(FontWeight::BOLD)
                                        .child("Poodle")
                                        .child(
                                            div()
                                                .text_size(px(10.0))
                                                .font_weight(FontWeight::SEMIBOLD)
                                                .text_color(color_to_hsla(text_secondary))
                                                .child("GPUI"),
                                        ),
                                )
                                // Nav tabs (pill style)
                                .child(self.render_nav_tabs(text_secondary, accent, cx))
                                // Spacer
                                .child(div().flex_1())
                                // Right pills showing current settings
                                .child(self.render_status_pills(text_secondary, border)),
                        )
                        // ── Display controls bar ─────────────────────────────────
                        .child(
                            self.render_display_controls(
                                text_secondary,
                                accent,
                                border,
                                border_subtle,
                                panel_bg,
                                controls_h,
                                cx,
                            )
                            .debug_selector(|| "preview-shell-controls".to_string()),
                        )
                        // ── Main content area ────────────────────────────────────
                        // Flex sizing keeps the scroll viewport inside this root's
                        // allocated cell, even when it is smaller than the window.
                        .child(self.render_section_content(cx)),
                    window_handle,
                )
            })
        })
    }
}

impl PreviewRoot {
    /// Pill-style nav tabs using Tabs with the Pill variant.
    fn render_nav_tabs(
        &self,
        _text_secondary: poodle_tokens::typed::ColorValue,
        _accent: poodle_tokens::typed::ColorValue,
        _cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let active_value = self.state.section.label();
        let nav_sections = [Section::Components, Section::Tokens];
        let tab_defs: Vec<TabDefinition> = nav_sections
            .iter()
            .map(|s| TabDefinition::new(s.label(), s.label()))
            .collect();

        let spec = TabsSpec::new(tab_defs)
            .with_variant(TabVariant::Pill)
            .with_value(active_value);

        let queue = std::sync::Arc::clone(&self.state.node_events);
        Tabs::from_spec(spec, &self.state.theme)
            .with_id("nav-tabs")
            .on_change(std::sync::Arc::new(move |val: &str| {
                let section = match val {
                    "Components" => Section::Components,
                    "Tokens" => Section::Tokens,
                    _ => return,
                };
                queue
                    .lock()
                    .unwrap()
                    .push(NodeSpecimenEvent::Chrome(ChromeEvent::Section(section)));
            }))
    }

    /// Right-aligned pills showing current theme, density, and size.
    /// Matches Svelte: 11px text, 999px radius, 1px subtle border, 3px 8px padding.
    fn render_status_pills(
        &self,
        text_secondary: poodle_tokens::typed::ColorValue,
        border: poodle_tokens::typed::ColorValue,
    ) -> Div {
        // Svelte computed: bg srgb(0.094, 0.094, 0.094 / 0.9), border srgb(0.776, 0.776, 0.776 / 0.116)
        let canvas_bg = self.state.theme.resolve_color("color.background.canvas");

        let pill = |text: &str| {
            div()
                .px(px(8.0))
                .py(px(3.0))
                .rounded(px(999.0))
                .border_1()
                .border_color(color_to_hsla(border))
                .bg(color_to_hsla(canvas_bg).opacity(0.9))
                .text_size(px(11.0))
                .text_color(color_to_hsla(text_secondary))
                .child(text.to_string())
        };

        div()
            .flex()
            .items_center()
            .gap(px(6.0))
            .child(pill(self.state.theme_preset.label()))
            .child(pill(self.state.density.label()))
            .child(pill(self.state.control_size.label()))
    }

    /// Display controls bar — theme, density, size, contrast, and catalogue
    /// search. Matches Svelte: 80px minimum height, panel bg, 12px 16px padding,
    /// 20px/32px gap.
    ///
    /// The control surface is the scene's (card 036 R4): which controls
    /// exist and their label text come from the generated artifact
    /// (`generated/preview-shell.rs` — plain data, no Poodle crate imports,
    /// per card 036 R1); widget mechanics, value sets, and runtime state
    /// stay host-owned. Kinds are compared as plain strings so deleting an
    /// axis or search from the scene removes the control cleanly instead of
    /// becoming a compile error (the card-035 R3 removal property, repeated
    /// for the natives). Casing is presentation (R3): this shell renders
    /// eyebrows uppercase as its house look.
    #[expect(
        clippy::too_many_arguments,
        reason = "the preview control bar keeps resolved theme values explicit"
    )]
    fn render_display_controls(
        &self,
        text_secondary: poodle_tokens::typed::ColorValue,
        accent: poodle_tokens::typed::ColorValue,
        border: poodle_tokens::typed::ColorValue,
        border_subtle: poodle_tokens::typed::ColorValue,
        panel_bg: poodle_tokens::typed::ColorValue,
        h: Pixels,
        cx: &mut Context<Self>,
    ) -> Div {
        let scene = &generated_shell::PREVIEW_SHELL;
        let find_control = |kind: &str| scene.controls.iter().find(|c| c.kind == kind);

        let mut bar = div()
            .w_full()
            .min_h(h)
            .flex()
            .flex_wrap()
            .items_start()
            .gap_x(px(32.0))
            .gap_y(px(20.0))
            .px(px(16.0))
            .py(px(12.0))
            .bg(color_to_hsla(panel_bg))
            .border_b_1()
            .border_color(color_to_hsla(border_subtle))
            .flex_shrink_0();
        // No `overflow_hidden` here: the ThemeSelect panel paints outside
        // this bar when open, and clipping it left the swatch grid cut in
        // half. See the placement note in the g12.019 card — the shared
        // recipe lays the panel out beside the trigger rather than
        // portalling it, which the contract asks for.

        // Theme group — the real ThemeSelect, as the Svelte preview uses,
        // rather than a row of one button per theme. Label from the scene.
        if let Some(control) = find_control("theme") {
            bar = bar.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(6.0))
                    .child(
                        div()
                            .text_size(px(10.0))
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(color_to_hsla(text_secondary))
                            .child(control.label.to_uppercase()),
                    )
                    .child(deferred(
                        ThemeSelect::from_spec(
                            ThemeSelectSpec::new()
                                .with_themes(self.state.theme_options.clone())
                                .with_value(self.state.theme_preset.label())
                                .with_open(self.state.theme_select_open),
                            &self.state.theme,
                        )
                        .on_open_change({
                            let queue = std::sync::Arc::clone(&self.state.node_events);
                            std::sync::Arc::new(move |open: bool| {
                                queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                    ChromeEvent::ThemeSelectOpen(open),
                                ));
                            })
                        })
                        .on_change({
                            let queue = std::sync::Arc::clone(&self.state.node_events);
                            std::sync::Arc::new(move |value: &str| {
                                let Some(preset) = ThemePreset::ALL
                                    .iter()
                                    .copied()
                                    .find(|p| p.label() == value)
                                else {
                                    return;
                                };
                                queue
                                    .lock()
                                    .unwrap()
                                    .push(NodeSpecimenEvent::Chrome(ChromeEvent::Theme(preset)));
                            })
                        }),
                    )),
            );
        }

        // Density group
        if let Some(control) = find_control("density") {
            let opts: Vec<(&str, bool)> = Density::ALL
                .iter()
                .map(|d| (d.label(), self.state.density == *d))
                .collect();
            bar = bar.child(self.render_toggle_group(
                control.label,
                text_secondary,
                &opts,
                accent,
                border,
                "density",
                cx,
            ));
        }

        // Size group
        if let Some(control) = find_control("size") {
            let opts: Vec<(&str, bool)> = ControlSize::ALL
                .iter()
                .map(|s| (s.label(), self.state.control_size == *s))
                .collect();
            bar = bar.child(self.render_toggle_group(
                control.label,
                text_secondary,
                &opts,
                accent,
                border,
                "size",
                cx,
            ));
        }

        // Contrast — a real Slider over the continuous neutral-ramp axis,
        // matching the web preview's range input.
        // Four preset buttons could not express the values between them.
        // Header text is the scene's label, uppercased as house style; the
        // accessibility label is the scene's word, not a second copy (R3).
        if let Some(control) = find_control("contrast") {
            bar = bar.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(6.0))
                    .child(
                        div()
                            .text_size(px(10.0))
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(color_to_hsla(text_secondary))
                            .child(control.label.to_uppercase()),
                    )
                    .child(
                        // The slider fills its host's width, so the header has
                        // to give it one — unsized it collapsed to a stub. The
                        // box is the same 32px the toggle buttons beside it
                        // use, with the 6px track centred in it, so the row
                        // lines up on one baseline instead of the slider
                        // floating above it.
                        div().w(px(160.0)).h(px(32.0)).flex().items_center().child(
                            Slider::from_spec(
                                SliderSpec {
                                    // The default step is 1.0, which over a 0..1
                                    // range can only ever snap to the endpoints —
                                    // the axis is continuous, so it needs a fine
                                    // one.
                                    step: 0.05,
                                    visible_value_text: Some(format!(
                                        "{:.2}x",
                                        self.state.contrast
                                    )),
                                    ..SliderSpec::new(self.state.contrast as f64)
                                        .with_bounds(CONTRAST_MIN as f64, CONTRAST_MAX as f64)
                                },
                                &self.state.theme,
                            )
                            .with_id("contrast")
                            .aria_label(control.label)
                            .on_change({
                                let queue = std::sync::Arc::clone(&self.state.node_events);
                                std::sync::Arc::new(move |value: f64| {
                                    queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                        ChromeEvent::Contrast(value as f32),
                                    ));
                                })
                            }),
                        ),
                    ),
            );
        }

        // Search group — filters the component catalogue by name.
        if let Some(control) = find_control("search") {
            bar = bar.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(6.0))
                    .min_w(px(160.0))
                    .flex_1()
                    .child(
                        div()
                            .text_size(px(11.0))
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(color_to_hsla(text_secondary))
                            .child(control.label.to_uppercase()),
                    )
                    .child(
                        TextInput::from_spec(
                            TextInputSpec::new()
                                .with_id("component-search")
                                .with_type(poodle_specs::TextInputType::Search)
                                .with_placeholder(
                                    control.placeholder.unwrap_or("Find component..."),
                                )
                                .with_value(&self.state.component_search)
                                .with_selection(
                                    self.state.search_selection.0,
                                    self.state.search_selection.1,
                                )
                                .with_is_focused(self.state.search_focused)
                                .with_aria_label("Search components"),
                            &self.state.theme,
                        )
                        .with_id("component-search")
                        .on_focus_change({
                            let queue = std::sync::Arc::clone(&self.state.node_events);
                            std::sync::Arc::new(move |focused: bool| {
                                queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                    ChromeEvent::SearchFocused(focused),
                                ));
                            })
                        })
                        .on_selection_change({
                            let queue = std::sync::Arc::clone(&self.state.node_events);
                            std::sync::Arc::new(move |start: usize, end: usize| {
                                queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                    ChromeEvent::SearchSelection(start, end),
                                ));
                            })
                        })
                        .on_change({
                            let queue = std::sync::Arc::clone(&self.state.node_events);
                            move |val: &str| {
                                let mut events = queue.lock().unwrap();
                                events.push(NodeSpecimenEvent::Chrome(
                                    ChromeEvent::ComponentSearch(val.to_string()),
                                ));
                                events.push(NodeSpecimenEvent::Chrome(ChromeEvent::Section(
                                    Section::Components,
                                )));
                            }
                        }),
                    ),
            );
        }

        bar
    }

    /// A labelled toggle group (uppercase eyebrow + row of individual toggle buttons).
    /// Matches Svelte: each button is a separate pill with its own border.
    #[expect(
        clippy::too_many_arguments,
        reason = "toggle groups keep preview state and resolved theme values explicit"
    )]
    fn render_toggle_group(
        &self,
        label: &'static str,
        text_secondary: poodle_tokens::typed::ColorValue,
        options: &[(&str, bool)],
        _accent: poodle_tokens::typed::ColorValue,
        _border: poodle_tokens::typed::ColorValue,
        group_id: &'static str,
        cx: &mut Context<Self>,
    ) -> Div {
        let text_primary = self.state.theme.resolve_color("color.text.primary");
        let selected = self.state.theme.resolve_color("color.select.neutral");
        let border_default = self.state.theme.resolve_color("color.border.default");
        let canvas_bg = self.state.theme.resolve_color("color.fill.rest");

        let mut toggle_row = div().flex().gap(px(4.0));

        for (i, &(opt_label, is_active)) in options.iter().enumerate() {
            let mut btn = div()
                .id(SharedString::from(format!("{}-{}", group_id, opt_label)))
                .h(px(32.0))
                .px(px(12.0))
                .flex()
                .items_center()
                .rounded(px(6.0))
                .border_1()
                .text_size(px(12.0))
                .font_weight(FontWeight::SEMIBOLD)
                .cursor_pointer()
                .child(opt_label.to_string());

            btn = if is_active {
                btn.bg(color_to_hsla(selected))
                    .border_color(gpui::transparent_black())
                    .text_color(color_to_hsla(text_primary))
            } else {
                btn.bg(color_to_hsla(canvas_bg))
                    .border_color(color_to_hsla(border_default))
                    .text_color(color_to_hsla(text_primary))
            };

            btn = btn.on_click(cx.listener(move |this, _event: &ClickEvent, _window, cx| {
                match group_id {
                    "theme" => {
                        this.state.set_theme(ThemePreset::ALL[i]);
                    }
                    "density" => {
                        this.state.density = Density::ALL[i];
                        this.state.rebuild_theme();
                    }
                    "size" => {
                        this.state.control_size = ControlSize::ALL[i];
                        this.state.rebuild_theme();
                    }
                    _ => {}
                }
                cx.notify();
            }));

            toggle_row = toggle_row.child(btn);
        }

        // Eyebrow label: uppercase, 11px, semibold, 1.32px letter-spacing
        div()
            .flex()
            .flex_col()
            .gap(px(6.0))
            .child(
                div()
                    .text_size(px(11.0))
                    .font_weight(FontWeight::SEMIBOLD)
                    .text_color(color_to_hsla(text_secondary))
                    .child(label.to_uppercase()),
            )
            .child(toggle_row)
    }

    /// Section content router, sized by the preview root's allocated flex space.
    fn render_section_content(&mut self, cx: &mut Context<Self>) -> Div {
        let section_content = match self.state.section {
            Section::Components => self.render_components_section(cx),
            Section::Tokens => self.render_tokens_section(),
        };

        div()
            .w_full()
            .flex_1()
            .min_h(px(0.0))
            .flex()
            .flex_col()
            .child(section_content)
    }

    fn render_tokens_section(&self) -> Div {
        let theme = &self.state.theme;
        let text_primary = theme.resolve_color("color.text.primary");
        let text_secondary = theme.resolve_color("color.text.secondary");
        let border_subtle = theme.resolve_color("color.border.subtle");
        let panel_bg = theme.resolve_color("color.background.panel");

        let tab_defs = vec![
            TabDefinition::new(TokenPanel::Summary.value(), TokenPanel::Summary.label()),
            TabDefinition::new(TokenPanel::Inspector.value(), TokenPanel::Inspector.label()),
        ];
        let active_tab = self.state.active_token_panel.value();
        let matching_count = token_view::matching_token_count(&self.state.token_inspector_query);

        div().size_full().child(
            div()
                .id("tokens-section")
                .size_full()
                .overflow_y_scroll()
                .debug_selector(|| "preview-token-scroll".to_string())
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(16.0))
                        .p(px(24.0))
                        .max_w(px(1024.0))
                        .child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(8.0))
                                .child(
                                    div()
                                        .text_size(px(11.0))
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(color_to_hsla(text_secondary))
                                        .child("TOKEN TOOLS"),
                                )
                                .child(
                                    div()
                                        .text_3xl()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(color_to_hsla(text_primary))
                                        .child("Runtime values and emitted-token inspection"),
                                )
                                .child(
                                    div()
                                        .text_sm()
                                        .text_color(color_to_hsla(text_secondary))
                                        .child("@inflatable-cookie/poodle-core/tokens"),
                                )
                                .child(
                                    div()
                                        .text_xs()
                                        .text_color(color_to_hsla(text_secondary))
                                        .child("packages/tokens/artifacts/css/"),
                                )
                                .child(
                                    div()
                                        .text_xs()
                                        .text_color(color_to_hsla(text_secondary))
                                        .child("packages/tokens/artifacts/ts/"),
                                ),
                        )
                        .child(
                            Tabs::from_spec(
                                TabsSpec::new(tab_defs)
                                    .with_variant(TabVariant::Pill)
                                    .with_value(active_tab),
                                theme,
                            )
                            .with_id("token-panel-tabs")
                            .on_change({
                                let queue = std::sync::Arc::clone(&self.state.node_events);
                                std::sync::Arc::new(move |val: &str| {
                                    let panel = match val {
                                        "token-inspector" => TokenPanel::Inspector,
                                        _ => TokenPanel::Summary,
                                    };
                                    queue.lock().unwrap().push(NodeSpecimenEvent::Chrome(
                                        ChromeEvent::TokenPanel(panel),
                                    ));
                                })
                            }),
                        )
                        .child(
                            div()
                                .p(px(16.0))
                                .rounded(px(8.0))
                                .bg(color_to_hsla(panel_bg))
                                .border_1()
                                .border_color(color_to_hsla(border_subtle))
                                .flex()
                                .flex_col()
                                .gap(px(16.0))
                                .when(self.state.active_token_panel == TokenPanel::Summary, |el| {
                                    el.child(token_view::render_runtime_token_summary(theme))
                                })
                                .when(
                                    self.state.active_token_panel == TokenPanel::Inspector,
                                    |el| {
                                        el.child(
                                            TextInput::from_spec(
                                                TextInputSpec::new()
                                                    .with_id("token-inspector-query")
                                                    .with_type(poodle_specs::TextInputType::Search)
                                                    .with_placeholder("Filter tokens by path")
                                                    .with_value(&self.state.token_inspector_query)
                                                    .with_aria_label("Filter semantic tokens"),
                                                theme,
                                            )
                                            .with_id("token-inspector-query")
                                            .on_change({
                                                let queue =
                                                    std::sync::Arc::clone(&self.state.node_events);
                                                move |val: &str| {
                                                    queue.lock().unwrap().push(
                                                        NodeSpecimenEvent::Chrome(
                                                            ChromeEvent::TokenInspectorQuery(
                                                                val.to_string(),
                                                            ),
                                                        ),
                                                    );
                                                }
                                            }),
                                        )
                                        .child(
                                            div()
                                                .text_sm()
                                                .text_color(color_to_hsla(text_secondary))
                                                .child(format!(
                                                    "{} semantic tokens shown",
                                                    matching_count
                                                )),
                                        )
                                        .child(
                                            token_view::render_token_inspector(
                                                theme,
                                                &self.state.token_inspector_query,
                                            ),
                                        )
                                    },
                                ),
                        ),
                ),
        )
    }

    /// Unified component catalogue mirroring the Svelte preview information architecture.
    fn render_components_section(&mut self, cx: &mut Context<Self>) -> Div {
        let theme = &self.state.theme;
        let border_subtle = theme.resolve_color("color.border.subtle");
        let text_secondary = theme.resolve_color("color.text.secondary");
        let elevated_bg = theme.resolve_color("color.background.elevated");
        let active_component = self
            .state
            .active_component_slug
            .as_deref()
            .and_then(find_component);
        self.catalogue_sidebar
            .update(cx, |sidebar, cx| sidebar.sync(&self.state, cx));
        let sidebar = AnyView::from(self.catalogue_sidebar.clone()).cached(
            StyleRefinement::default()
                .w(px(224.0))
                .h_full()
                .flex_shrink_0(),
        );

        let mut layout = div().size_full().flex().child(sidebar);

        if let Some(component) = active_component {
            let mut hasher = DefaultHasher::new();
            component.slug.hash(&mut hasher);
            let content_id = hasher.finish();
            let page_key = ComponentPageKey {
                slug: component.slug,
                theme: self.state.theme_preset,
                density: self.state.density,
                control_size: self.state.control_size,
                contrast: self.state.contrast.to_bits(),
            };
            if self.component_page_key != Some(page_key) {
                self.component_page_key = Some(page_key);
                self.component_page_list.reset(3);
            }
            let slug = component.slug;
            layout = layout.child(
                div()
                    .id(("specimen-content", content_id))
                    .flex_1()
                    .h_full()
                    .min_h(px(0.0))
                    .debug_selector(|| "preview-component-page-scroll".to_string())
                    .child(
                        list(
                            self.component_page_list.clone(),
                            cx.processor(move |this, index, _window, cx| {
                                let component = find_component(slug).expect(
                                    "active component disappeared from the static registry",
                                );
                                match index {
                                    0 => this
                                        .render_component_page_header(component)
                                        .into_any_element(),
                                    1 => this
                                        .render_component_specimen(component.slug, cx)
                                        .into_any_element(),
                                    2 => this
                                        .render_component_page_support(component)
                                        .into_any_element(),
                                    _ => Empty.into_any_element(),
                                }
                            }),
                        )
                        .size_full()
                        .p(px(24.0)),
                    ),
            );
        } else {
            let groups = grouped_sections(&self.state.component_search);
            layout = layout.child(self.render_catalogue_landing(
                &groups,
                text_secondary,
                border_subtle,
                elevated_bg,
                cx,
            ));
        }

        layout
    }

    fn render_component_page_header(&self, component: &component_registry::ComponentEntry) -> Div {
        let theme = &self.state.theme;
        let text_primary = theme.resolve_color("color.text.primary");
        let text_secondary = theme.resolve_color("color.text.secondary");
        let border_subtle = theme.resolve_color("color.border.subtle");
        let elevated_bg = theme.resolve_color("color.background.elevated");
        div()
            .flex()
            .flex_col()
            .gap(px(8.0))
            .pb(px(24.0))
            .child(
                div().flex().items_center().gap(px(8.0)).child(
                    div()
                        .px(px(8.0))
                        .py(px(3.0))
                        .rounded(px(999.0))
                        .border_1()
                        .border_color(color_to_hsla(border_subtle))
                        .bg(color_to_hsla(elevated_bg).opacity(0.92))
                        .text_size(px(11.0))
                        .text_color(color_to_hsla(text_secondary))
                        .child(package_name().to_string()),
                ),
            )
            .child(
                div()
                    .text_3xl()
                    .font_weight(FontWeight::BOLD)
                    .text_color(color_to_hsla(text_primary))
                    .child(component.display_name),
            )
            .child(
                div()
                    .text_sm()
                    .text_color(color_to_hsla(text_secondary))
                    .max_w(px(720.0))
                    .child(component.description),
            )
    }

    fn render_component_page_support(&self, component: &component_registry::ComponentEntry) -> Div {
        let theme = &self.state.theme;
        let text_primary = theme.resolve_color("color.text.primary");
        let border_subtle = theme.resolve_color("color.border.subtle");
        let contract_doc = load_contract_usage_docs(component.slug);
        let import_snippet = format!(
            "use {}::{};",
            package_name().replace('-', "_"),
            component.display_name
        );

        div()
            .flex()
            .flex_col()
            .gap(px(24.0))
            .pt(px(24.0))
            .child(div().h(px(1.0)).w_full().bg(color_to_hsla(border_subtle)))
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(10.0))
                    .child(
                        div()
                            .text_lg()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(color_to_hsla(text_primary))
                            .child("Import"),
                    )
                    .child(Code::from_spec(
                        CodeSpec::new()
                            .with_language("rust")
                            .with_content(import_snippet)
                            .with_copyable(false),
                        theme,
                    )),
            )
            .when(contract_doc.exists, |container| {
                container
                    .child(div().h(px(1.0)).w_full().bg(color_to_hsla(border_subtle)))
                    .child(usage_docs_view::render_usage_docs(theme, &contract_doc))
            })
    }

    /// Landing page grid showing all components as cards.
    fn render_catalogue_landing(
        &self,
        groups: &[component_registry::SectionGroup],
        text_secondary: poodle_tokens::typed::ColorValue,
        border: poodle_tokens::typed::ColorValue,
        elevated_bg: poodle_tokens::typed::ColorValue,
        cx: &mut Context<Self>,
    ) -> Div {
        let mut landing = div().flex().flex_col().gap(px(24.0));
        let filtered_count: usize = groups
            .iter()
            .flat_map(|section| section.families.iter())
            .map(|family| family.items.len())
            .sum();

        for section in groups {
            let mut section_el = div().flex().flex_col().gap(px(12.0)).child(
                div()
                    .text_size(px(11.0))
                    .font_weight(FontWeight::SEMIBOLD)
                    .text_color(color_to_hsla(text_secondary))
                    .child(section.label.to_ascii_uppercase()),
            );

            for family in &section.families {
                let mut grid = div().flex().flex_wrap().gap(px(12.0));
                for component in &family.items {
                    let slug = component.slug;
                    let crumb = format!("{} · {}", family.label, component.kind.label());
                    grid = grid.child(
                        div()
                            .id(SharedString::from(format!("landing-{}", component.slug)))
                            .w(px(220.0))
                            .p(px(12.0))
                            .rounded(px(8.0))
                            .bg(color_to_hsla(elevated_bg))
                            .border_1()
                            .border_color(color_to_hsla(border))
                            .flex()
                            .flex_col()
                            .gap(px(4.0))
                            .cursor_pointer()
                            .child(div().text_sm().child(component.display_name))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(color_to_hsla(text_secondary))
                                    .child(component.description),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(color_to_hsla(text_secondary))
                                    .child(crumb),
                            )
                            .on_click(cx.listener(
                                move |this, _event: &ClickEvent, _window, cx| {
                                    this.state.active_component_slug = Some(slug.to_string());
                                    cx.notify();
                                },
                            )),
                    );
                }
                section_el = section_el.child(
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(8.0))
                        .child(
                            div()
                                .text_sm()
                                .font_weight(FontWeight::SEMIBOLD)
                                .child(format!("{}  {}", family.label, family.items.len())),
                        )
                        .child(grid),
                );
            }

            landing = landing.child(section_el);
        }

        div().flex_1().min_h(px(0.0)).child(
            div()
                .id("catalogue-landing")
                .size_full()
                .overflow_y_scroll()
                .debug_selector(|| "preview-catalogue-scroll".to_string())
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(16.0))
                        .p(px(24.0))
                        .child(
                            div()
                                .text_xl()
                                .child("Component catalogue"),
                        )
                        .child(
                            div()
                                .text_sm()
                                .text_color(color_to_hsla(text_secondary))
                                .child("Browse the full Poodle component library. Each component handles accessibility, keyboard support, and theming."),
                        )
                        .child(
                            div()
                                .text_sm()
                                .text_color(color_to_hsla(text_secondary))
                                .child(format!("{} components", filtered_count)),
                        )
                        .child(landing),
                ),
        )
    }

    /// Render a single specimen for a specific component by slug.
    fn render_component_specimen(&self, slug: &str, cx: &mut Context<Self>) -> Div {
        let motion_context = self.state.motion_context();
        let _root_context_scope = node_compat::PreviewRootContextScope::enter(&motion_context);
        specimens::render_single_specimen(slug, &self.state, cx, &motion_context)
    }
}

/// Parsed CLI arguments.
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
struct CliArgs {
    section: Option<Section>,
    component: Option<String>,
    component_search: Option<String>,
    token_panel: Option<TokenPanel>,
    token_query: Option<String>,
    theme: Option<ThemePreset>,
    density: Option<Density>,
    control_size: Option<ControlSize>,
    screenshot: Option<String>,
    /// Render the selected specimen's Examples pane without preview chrome.
    specimen_capture: bool,
    /// Apply the requested pointer state after any scripted actions.
    capture_state: Option<CaptureState>,
    /// Outer frame origin and size in logical points: x, y, width, height.
    /// Titled windows reduce content height by the native title-bar height.
    window_bounds: Option<[f32; 4]>,
    /// Machine-readable proof of the resolved capture axis.
    capture_receipt: Option<String>,
    /// Root motion policy for repeatable preview captures.
    motion_policy: MotionPolicy,
    /// Points to click, in window coordinates, before capturing.
    clicks: Vec<DriverAction>,
    /// Print every specimen-state entry whose key starts with this, after the
    /// clicks land. Turns "is this component interactive" into an assertion.
    print_state: Option<String>,
    /// How long a synthetic click holds the button down, in milliseconds.
    ///
    /// Non-zero by default: a real click always outlives at least one
    /// repaint, and a driver that never does cannot see a bug that only
    /// appears when a press spans frames. `--hold 0` restores the old
    /// single-frame behaviour for runs that only need speed.
    hold_ms: u64,
}

#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
impl CliArgs {
    fn has_interaction(&self) -> bool {
        !self.clicks.is_empty() || self.print_state.is_some() || self.capture_state.is_some()
    }

    fn one_shot(&self) -> bool {
        self.screenshot.is_some() || self.has_interaction()
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpecimenCaptureFrame {
    logical_width: f32,
    logical_height: f32,
    padding: f32,
    device_scale: f32,
}

fn specimen_capture_frame() -> &'static SpecimenCaptureFrame {
    static FRAME: OnceLock<SpecimenCaptureFrame> = OnceLock::new();
    FRAME.get_or_init(|| {
        serde_json::from_str(include_str!("../../../preview-capture/specimen-frame.json"))
            .expect("shared specimen capture frame is valid JSON")
    })
}

#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn parse_window_bounds(value: &str) -> Result<[f32; 4], String> {
    let values: Result<Vec<f32>, _> = value.split(',').map(|part| part.trim().parse()).collect();
    let values = values.map_err(|_| "--window-bounds expects numeric x,y,w,h".to_string())?;
    let [x, y, width, height] = values.as_slice() else {
        return Err("--window-bounds expects x,y,w,h in logical points".to_string());
    };
    if ![x, y, width, height]
        .into_iter()
        .all(|value| value.is_finite())
    {
        return Err("--window-bounds values must be finite logical points".to_string());
    }
    if *width <= 0.0 || *height <= 0.0 {
        return Err("--window-bounds width and height must be positive".to_string());
    }
    Ok([*x, *y, *width, *height])
}

/// Ask AppKit for the title-bar height of the same titled, resizable style
/// used by the preview instead of baking a platform-specific value into the
/// CLI geometry.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn native_titlebar_height() -> f32 {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSWindow, NSWindowStyleMask};
    use objc2_foundation::{NSPoint, NSRect, NSSize};

    let marker = MainThreadMarker::new().expect("preview window setup runs on the AppKit thread");
    let content_rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(100.0, 100.0));
    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Resizable
        | NSWindowStyleMask::Miniaturizable;
    let frame_rect = NSWindow::frameRectForContentRect_styleMask(content_rect, style, marker);

    (frame_rect.size.height - content_rect.size.height) as f32
}

/// Convert the requested outer frame to GPUI bounds. GPUI keeps the frame
/// origin but interprets the size as content, so titled windows reserve the
/// title bar inside the requested frame height.
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn gpui_bounds_for_outer_frame(
    [x, y, width, height]: [f32; 4],
    titlebar_height: f32,
) -> Result<Bounds<Pixels>, String> {
    let content_height = height - titlebar_height;
    if content_height <= 0.0 {
        return Err(format!(
            "--window-bounds height must exceed the native title-bar height ({titlebar_height})"
        ));
    }
    Ok(Bounds::new(
        point(px(x), px(y)),
        size(px(width), px(content_height)),
    ))
}

#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn parse_motion_policy(value: &str) -> Result<MotionPolicy, String> {
    match value {
        "full" => Ok(MotionPolicy::Full),
        "reduced" => Ok(MotionPolicy::Reduced),
        "frozen" => Ok(MotionPolicy::Frozen),
        _ => Err(format!(
            "unknown motion policy {value:?}; expected full, reduced, or frozen"
        )),
    }
}

#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn parse_cli_args(args: &[String]) -> Result<CliArgs, String> {
    let mut section = None;
    let mut component = None;
    let mut component_search = None;
    let mut token_panel = None;
    let mut token_query = None;
    let mut theme = None;
    let mut density = None;
    let mut control_size = None;
    let mut screenshot = None;
    let mut specimen_capture = false;
    let mut capture_state = None;
    let mut window_bounds = None;
    let mut capture_receipt = None;
    let mut motion_policy = MotionPolicy::Full;
    let mut clicks: Vec<DriverAction> = Vec::new();
    let mut print_state = None;
    let mut hold_ms: u64 = 120;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--section" => {
                if let Some(val) = args.get(i + 1) {
                    section = match val.as_str() {
                        "components" | "primitives" | "composites" | "shells" => {
                            Some(Section::Components)
                        }
                        "tokens" => Some(Section::Tokens),
                        _ => None,
                    };
                    i += 1;
                }
            }
            "--component" => {
                if let Some(val) = args.get(i + 1) {
                    component = Some(val.clone());
                    i += 1;
                }
            }
            "--search" => {
                if let Some(val) = args.get(i + 1) {
                    component_search = Some(val.clone());
                    i += 1;
                }
            }
            "--token-panel" => {
                if let Some(val) = args.get(i + 1) {
                    token_panel = match val.as_str() {
                        "token-summary-section" | "summary" => Some(TokenPanel::Summary),
                        "token-inspector" | "inspector" => Some(TokenPanel::Inspector),
                        _ => None,
                    };
                    i += 1;
                }
            }
            "--token-query" => {
                if let Some(val) = args.get(i + 1) {
                    token_query = Some(val.clone());
                    i += 1;
                }
            }
            "--theme" => {
                if let Some(val) = args.get(i + 1) {
                    theme = parse_theme_preset(val);
                    i += 1;
                }
            }
            "--density" => {
                if let Some(val) = args.get(i + 1) {
                    density = match val.as_str() {
                        "compact" => Some(Density::Compact),
                        "default" => Some(Density::Default),
                        "comfortable" => Some(Density::Comfortable),
                        _ => None,
                    };
                    i += 1;
                }
            }
            // Canonical flag is `--control-size` (native-visual gate). `--size`
            // remains as a synonym so older scripts keep working.
            "--control-size" | "--size" => {
                if let Some(val) = args.get(i + 1) {
                    control_size = parse_control_size(val);
                    i += 1;
                }
            }
            "--screenshot" => {
                if let Some(val) = args.get(i + 1) {
                    screenshot = Some(val.clone());
                    i += 1;
                }
            }
            "--capture-mode" => {
                let Some(value) = args.get(i + 1) else {
                    return Err("--capture-mode requires specimen".to_string());
                };
                match value.as_str() {
                    "specimen" => specimen_capture = true,
                    _ => return Err(format!("unknown capture mode {value:?}; expected specimen")),
                }
                i += 1;
            }
            "--capture-state" => {
                let value = args
                    .get(i + 1)
                    .filter(|value| !value.starts_with("--"))
                    .ok_or_else(|| format!("--capture-state requires {}", CaptureState::VALUES))?;
                capture_state = Some(CaptureState::parse(value)?);
                i += 1;
            }
            "--window-bounds" => {
                // x,y,w,h names the outer frame; titled windows subtract the
                // title-bar height from their content height.
                let Some(value) = args.get(i + 1) else {
                    eprintln!("--window-bounds requires x,y,w,h");
                    std::process::exit(2);
                };
                window_bounds = Some(parse_window_bounds(value).unwrap_or_else(|message| {
                    eprintln!("{message}");
                    std::process::exit(2);
                }));
                i += 1;
            }
            "--capture-receipt" => {
                if let Some(val) = args.get(i + 1) {
                    capture_receipt = Some(val.clone());
                    i += 1;
                }
            }
            "--motion-policy" => {
                let Some(value) = args.get(i + 1) else {
                    return Err("--motion-policy requires full, reduced, or frozen".to_string());
                };
                motion_policy = parse_motion_policy(value)?;
                i += 1;
            }
            // Repeatable: `--click 120,340 --click 120,400` clicks in order.
            // `--click X,Y` or `--click X,Y,N` for an N-times click (2 is a
            // double click, which is how word-select is driven).
            "--click" => {
                if let Some(val) = args.get(i + 1) {
                    let parts: Vec<&str> = val.split(',').collect();
                    match parts.as_slice() {
                        [x, y] | [x, y, _] => {
                            let count = match parts.get(2) {
                                Some(n) => n.trim().parse::<isize>().unwrap_or(1),
                                None => 1,
                            };
                            match (x.trim().parse::<f32>(), y.trim().parse::<f32>()) {
                                (Ok(x), Ok(y)) => {
                                    clicks.push(DriverAction::Click(point(px(x), px(y)), count))
                                }
                                _ => eprintln!("--click expects X,Y[,N] in pixels, got {val:?}"),
                            }
                        }
                        _ => eprintln!("--click expects X,Y[,N] in pixels, got {val:?}"),
                    }
                    i += 1;
                }
            }
            // Repeatable: `--drag 100,50,200,50` presses at the first point,
            // walks to the second in steps, and releases.
            "--drag" => {
                if let Some(val) = args.get(i + 1) {
                    let parts: Vec<f32> = val
                        .split(',')
                        .filter_map(|part| part.trim().parse::<f32>().ok())
                        .collect();
                    if let [x1, y1, x2, y2] = parts[..] {
                        clicks.push(DriverAction::Drag(
                            point(px(x1), px(y1)),
                            point(px(x2), px(y2)),
                        ));
                    } else {
                        eprintln!("--drag expects X1,Y1,X2,Y2 in pixels, got {val:?}");
                    }
                    i += 1;
                }
            }
            // `--type hello` sends the text as key events to the focused
            // element — click the input first to focus it.
            "--type" => {
                if let Some(val) = args.get(i + 1) {
                    clicks.push(DriverAction::Type(val.clone()));
                    i += 1;
                }
            }
            // `--key cmd-v` sends one chord to the focused element.
            "--key" => {
                if let Some(val) = args.get(i + 1) {
                    clicks.push(DriverAction::Key(val.clone()));
                    i += 1;
                }
            }
            // `--hold 0` collapses a click back into one frame.
            "--hold" => {
                if let Some(val) = args.get(i + 1) {
                    match val.trim().parse::<u64>() {
                        Ok(ms) => hold_ms = ms,
                        Err(_) => eprintln!("--hold expects milliseconds, got {val:?}"),
                    }
                    i += 1;
                }
            }
            "--print-state" => {
                let prefix = args.get(i + 1).filter(|value| !value.starts_with("--"));
                print_state = Some(prefix.cloned().unwrap_or_default());
                i += usize::from(prefix.is_some());
            }
            _ => {}
        }
        i += 1;
    }

    if specimen_capture {
        let Some(slug) = component.as_deref() else {
            return Err("--capture-mode specimen requires --component <slug>".to_string());
        };
        if find_component(slug).is_none() {
            return Err(format!("unknown specimen component {slug:?}"));
        }
        if let Some(state) = capture_state {
            state.validate(slug)?;
        }
        let frame = specimen_capture_frame();
        if let Some([_, _, width, height]) = window_bounds {
            if width != frame.logical_width || height != frame.logical_height {
                return Err(format!(
                    "--capture-mode specimen uses the shared {}x{} logical frame",
                    frame.logical_width, frame.logical_height
                ));
            }
        }
        if screenshot.is_some() && capture_receipt.is_none() {
            return Err(
                "--capture-mode specimen screenshots require --capture-receipt".to_string(),
            );
        }
    } else if capture_state.is_some() {
        return Err("--capture-state requires --capture-mode specimen".to_string());
    }

    Ok(CliArgs {
        section,
        component,
        component_search,
        token_panel,
        token_query,
        theme,
        density,
        control_size,
        screenshot,
        specimen_capture,
        capture_state,
        window_bounds,
        capture_receipt,
        motion_policy,
        clicks,
        print_state,
        hold_ms,
    })
}

#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn capture_receipt(
    control_size: &str,
    motion_policy: MotionPolicy,
    device_scale: f32,
) -> serde_json::Value {
    serde_json::json!({
        "schema": "native-visual-axis-receipt.v1",
        "controlSize": control_size,
        "motionPolicy": motion_policy.as_str(),
        "deviceScale": device_scale,
        "referenceDeviceScale": specimen_capture_frame().device_scale,
    })
}

/// How many drawn frames to wait for.
///
/// One is not enough: the first frame can land before layout has settled, so
/// this waits for the render to repeat itself a few times.
const FRAMES_BEFORE_CAPTURE: u32 = 3;

/// Floor on how soon a capture may be taken, regardless of frames drawn.
///
/// Frames-drawn alone is not readiness. Three frames land in about 50ms, and a
/// capture that early comes back at 1348x1478 instead of 2696x2396 — the window
/// has painted but has not yet been placed on the Retina backing store. The old
/// fixed 1.5s sleep was masking window *setup*, not just paint, which is why
/// replacing it wholesale halved the image.
///
/// So both conditions must hold: the renderer has drawn, and the window has had
/// time to settle.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
const MIN_SETTLE: std::time::Duration = std::time::Duration::from_millis(900);

/// Post one synthetic mouse event into our own app's event queue.
///
/// AppKit routes the queued NSEvent by window number even when the preview
/// is inactive. System-wide posted CGEvents can be dropped under macOS
/// focus-stealing prevention, and direct responder calls skip the queued
/// route that delivers the click to GPUI.
///
/// `position` is in the same coordinate space the events are observed in —
/// see `calibrate` for how callers translate window-content coordinates into
/// it.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn post_mouse_event(
    window: &mut Window,
    event_type: objc2_app_kit::NSEventType,
    position: Point<Pixels>,
) {
    post_mouse_event_counted(window, event_type, position, 1)
}

/// `click_count` is what makes a double click a double click: gpui reads it
/// straight off the NSEvent, so a synthetic click that always says 1 can never
/// drive word-select however fast it repeats.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn post_mouse_event_counted(
    window: &mut Window,
    event_type: objc2_app_kit::NSEventType,
    position: Point<Pixels>,
    click_count: isize,
) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSEventType};
    use objc2_foundation::NSPoint;

    let Some(mtm) = MainThreadMarker::new() else {
        eprintln!("click driver: not on the main thread");
        return;
    };
    let app = NSApplication::sharedApplication(mtm);
    let ns_windows = app.windows();
    let Some(ns_window) = ns_windows.iter().next() else {
        eprintln!("click driver: no NSWindow to send to");
        return;
    };

    let location = NSPoint {
        x: f64::from(f32::from(position.x)),
        y: f64::from(f32::from(window.viewport_size().height - position.y)),
    };
    let pressure = if event_type == NSEventType::LeftMouseDown {
        1.0
    } else {
        0.0
    };
    let event =
        NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
            event_type,
            location,
            NSEventModifierFlags::empty(),
            0.0,
            ns_window.windowNumber(),
            None,
            0,
            click_count,
            pressure,
        );
    let Some(event) = event else {
        eprintln!(
            "click driver: NSEvent construction failed for {:?}",
            event_type
        );
        return;
    };
    app.postEvent_atStart(&event, false);
}

/// One input gesture from the CLI, in the order given.
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
#[derive(Clone)]
enum DriverAction {
    Click(Point<Pixels>, isize),
    Drag(Point<Pixels>, Point<Pixels>),
    Type(String),
    /// One keystroke with modifiers, e.g. `cmd-c`, `shift-left`.
    Key(String),
}

/// Dispatch a synthetic click: move, down, up.
///
/// The move comes first: hit testing keys off the last known pointer
/// position, so a down with no preceding move lands on a window that thinks
/// the pointer is somewhere else.
/// Press: move the pointer there, then hold the button down.
///
/// Split from the release so a rebuild can happen *while the button is down*,
/// which is what every real click does. Posting both in one frame made the
/// driver blind to state keyed on the press surviving a repaint — it passed
/// the node-backend's id-stability bug in both the broken and fixed states.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn dispatch_press(window: &mut Window, position: Point<Pixels>, click_count: isize) {
    use objc2_app_kit::NSEventType;
    post_mouse_event(window, NSEventType::MouseMoved, position);
    post_mouse_event_counted(window, NSEventType::LeftMouseDown, position, click_count);
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn dispatch_release(window: &mut Window, position: Point<Pixels>, click_count: isize) {
    use objc2_app_kit::NSEventType;
    post_mouse_event_counted(window, NSEventType::LeftMouseUp, position, click_count);
}

/// Dispatch synthetic typing: one keyDown/keyUp pair per character, called
/// directly on gpui's NSView responder methods. Key events carry no
/// position, so unlike clicks there is nothing to route or calibrate — but
/// they do need AppKit's key-window status if posted to the queue, which a
/// script-launched app never gets. The direct responder call skips that:
/// gpui parses the event's charactersIgnoringModifiers and dispatches along
/// its own focus path, so the target element must be focused first (click
/// it).
/// Post one keystroke, with modifiers: `cmd-c`, `shift-left`, `backspace`.
///
/// `--type` covers plain characters; chords need this, and without it the
/// clipboard and shift-selection paths cannot be driven at all.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn dispatch_key(chord: &str) {
    use objc2_app_kit::NSEventModifierFlags;

    let mut modifiers = NSEventModifierFlags::empty();
    let mut parts: Vec<&str> = chord.split('-').collect();
    let key = parts.pop().unwrap_or("");
    for part in parts {
        match part {
            "cmd" | "super" | "platform" => modifiers |= NSEventModifierFlags::Command,
            "shift" => modifiers |= NSEventModifierFlags::Shift,
            "alt" | "option" => modifiers |= NSEventModifierFlags::Option,
            "ctrl" | "control" => modifiers |= NSEventModifierFlags::Control,
            other => eprintln!("key driver: unknown modifier {other:?}"),
        }
    }

    // Named keys carry no character; gpui reads them off the keycode.
    let named = match key {
        "left" => Some(123),
        "right" => Some(124),
        "down" => Some(125),
        "up" => Some(126),
        "home" => Some(115),
        "end" => Some(119),
        "backspace" => Some(51),
        "delete" => Some(117),
        "escape" => Some(53),
        "enter" | "return" => Some(36),
        "tab" => Some(48),
        _ => None,
    };
    match named {
        Some(code) => post_key(code, "", modifiers),
        None => match key.chars().next().and_then(ansi_key_code) {
            Some(code) => post_key(code, key, modifiers),
            None => eprintln!("key driver: no keycode for {key:?}"),
        },
    }
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn post_key(key_code: u16, characters: &str, modifiers: objc2_app_kit::NSEventModifierFlags) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSEvent, NSEventType};
    use objc2_foundation::{NSPoint, NSString};

    let Some(mtm) = MainThreadMarker::new() else {
        eprintln!("key driver: not on the main thread");
        return;
    };
    let app = NSApplication::sharedApplication(mtm);
    let ns_windows = app.windows();
    let Some(ns_window) = ns_windows.iter().next() else {
        eprintln!("key driver: no NSWindow to send to");
        return;
    };
    let window_number = ns_window.windowNumber();
    let chars = NSString::from_str(characters);
    for event_type in [NSEventType::KeyDown, NSEventType::KeyUp] {
        let event =
            NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(
                event_type,
                NSPoint { x: 0.0, y: 0.0 },
                modifiers,
                0.0,
                window_number,
                None,
                &chars,
                &chars,
                false,
                key_code,
            );
        match event {
            Some(event) => app.postEvent_atStart(&event, false),
            None => eprintln!("key driver: NSEvent construction failed for keycode {key_code}"),
        }
    }
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn dispatch_type(text: &str) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSEventType};
    use objc2_foundation::{NSPoint, NSString};

    let Some(mtm) = MainThreadMarker::new() else {
        eprintln!("type driver: not on the main thread");
        return;
    };
    let app = NSApplication::sharedApplication(mtm);
    let ns_windows = app.windows();
    let Some(ns_window) = ns_windows.iter().next() else {
        eprintln!("type driver: no NSWindow to send to");
        return;
    };
    let Some(view) = ns_window
        .contentView()
        .and_then(|content| content.subviews().iter().next())
    else {
        eprintln!("type driver: no gpui view under the content view");
        return;
    };
    let window_number = ns_window.windowNumber();

    for ch in text.chars() {
        // gpui derives the typed character from the event's keyCode via the
        // active layout, ignoring the characters string — so the keycode has
        // to be right (ANSI-US). Unmapped characters are skipped loudly.
        let Some(key_code) = ansi_key_code(ch) else {
            eprintln!("type driver: no ANSI keycode for {ch:?}; skipped");
            continue;
        };
        let chars = NSString::from_str(&ch.to_string());
        for event_type in [NSEventType::KeyDown, NSEventType::KeyUp] {
            let event =
                NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(
                    event_type,
                    NSPoint { x: 0.0, y: 0.0 },
                    NSEventModifierFlags::empty(),
                    0.0,
                    window_number,
                    None,
                    &chars,
                    &chars,
                    false,
                    key_code,
                );
            let Some(event) = event else {
                eprintln!("type driver: NSEvent construction failed for {ch:?}");
                continue;
            };
            app.postEvent_atStart(&event, false);
        }
    }
    let _ = &view;
}

/// ANSI-US virtual keycode for an unshifted character. Lowercase letters,
/// digits, space and the common unshifted punctuation only — enough to drive
/// the text-editing proofs.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn ansi_key_code(ch: char) -> Option<u16> {
    Some(match ch {
        'a' => 0,
        's' => 1,
        'd' => 2,
        'f' => 3,
        'h' => 4,
        'g' => 5,
        'z' => 6,
        'x' => 7,
        'c' => 8,
        'v' => 9,
        'b' => 11,
        'q' => 12,
        'w' => 13,
        'e' => 14,
        'r' => 15,
        'y' => 16,
        't' => 17,
        '1' => 18,
        '2' => 19,
        '3' => 20,
        '4' => 21,
        '6' => 22,
        '5' => 23,
        '=' => 24,
        '9' => 25,
        '7' => 26,
        '-' => 27,
        '8' => 28,
        '0' => 29,
        ']' => 30,
        'o' => 31,
        'u' => 32,
        '[' => 33,
        'i' => 34,
        'p' => 35,
        'l' => 37,
        'j' => 38,
        '\'' => 39,
        'k' => 40,
        ';' => 41,
        '\\' => 42,
        ',' => 43,
        '/' => 44,
        'n' => 45,
        'm' => 46,
        '.' => 47,
        ' ' => 49,
        _ => return None,
    })
}

/// Force the next queued event to see a fresh scene.
///
/// With the window occluded (screen locked, covered), gpui's display link is
/// stopped and `refresh()` alone never produces a frame — but
/// `dispatch_key_event` draws first when the window is dirty. A KeyUp is the
/// least intrusive key event: nothing in the tree listens for bare key-ups,
/// so this redraws without side effects, and the *next* click hit-tests the
/// scene the previous action produced instead of a stale one.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn post_frame_flush(_window: &mut Window) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSEventType};
    use objc2_foundation::{NSPoint, NSString};

    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let app = NSApplication::sharedApplication(mtm);
    let ns_windows = app.windows();
    let Some(ns_window) = ns_windows.iter().next() else {
        return;
    };
    let chars = NSString::from_str("a");
    let event =
        NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(
            NSEventType::KeyUp,
            NSPoint { x: 0.0, y: 0.0 },
            NSEventModifierFlags::empty(),
            0.0,
            ns_window.windowNumber(),
            None,
            &chars,
            &chars,
            false,
            0,
        );
    if let Some(event) = event {
        app.postEvent_atStart(&event, false);
    }
}

/// Dispatch a synthetic drag: press at `from`, walk to `to` in dragged-move
/// steps, release. gpui reads `LeftMouseDragged` as a mouse move with the
/// left button pressed, which is what its drag machinery keys off.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn dispatch_drag(window: &mut Window, from: Point<Pixels>, to: Point<Pixels>) {
    use objc2_app_kit::NSEventType;
    post_mouse_event(window, NSEventType::MouseMoved, from);
    post_mouse_event(window, NSEventType::LeftMouseDown, from);
    const STEPS: i32 = 8;
    for step in 1..=STEPS {
        let t = step as f32 / STEPS as f32;
        let position = point(
            px(f32::from(from.x) + (f32::from(to.x) - f32::from(from.x)) * t),
            px(f32::from(from.y) + (f32::from(to.y) - f32::from(from.y)) * t),
        );
        post_mouse_event(window, NSEventType::LeftMouseDragged, position);
    }
    post_mouse_event(window, NSEventType::LeftMouseUp, to);
}

/// How a posted coordinate maps to the position gpui observes.
///
/// On displays running a scaled resolution, the position that arrives at the
/// view differs from the one posted by a per-axis affine transform (a 2×
/// backing store presented at a non-integer UI scale). Rather than model
/// AppKit's conversion, measure it: post two probe moves through the exact
/// same path the clicks take, read back `Window::mouse_position()`, and
/// solve. `apply` then pre-distorts click targets so they arrive at the
/// window-content coordinates the caller asked for — the space screenshots
/// are read in.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
#[derive(Clone, Copy)]
struct ClickCalibration {
    scale_x: f32,
    scale_y: f32,
    offset_x: f32,
    offset_y: f32,
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
impl ClickCalibration {
    fn identity() -> Self {
        Self {
            scale_x: 1.0,
            scale_y: 1.0,
            offset_x: 0.0,
            offset_y: 0.0,
        }
    }

    /// Solve `observed = posted * scale + offset` from two probe pairs.
    fn solve(
        p1_posted: Point<Pixels>,
        p1_seen: Point<Pixels>,
        p2_posted: Point<Pixels>,
        p2_seen: Point<Pixels>,
    ) -> Option<Self> {
        let dx_posted = f32::from(p2_posted.x - p1_posted.x);
        let dy_posted = f32::from(p2_posted.y - p1_posted.y);
        let dx_seen = f32::from(p2_seen.x - p1_seen.x);
        let dy_seen = f32::from(p2_seen.y - p1_seen.y);
        if dx_posted == 0.0 || dy_posted == 0.0 || dx_seen == 0.0 || dy_seen == 0.0 {
            return None;
        }
        let scale_x = dx_seen / dx_posted;
        let scale_y = dy_seen / dy_posted;
        Some(Self {
            scale_x,
            scale_y,
            offset_x: f32::from(p1_seen.x) - f32::from(p1_posted.x) * scale_x,
            offset_y: f32::from(p1_seen.y) - f32::from(p1_posted.y) * scale_y,
        })
    }

    /// The posted coordinate that will be observed at `target`.
    fn apply(&self, target: Point<Pixels>) -> Point<Pixels> {
        point(
            px((f32::from(target.x) - self.offset_x) / self.scale_x),
            px((f32::from(target.y) - self.offset_y) / self.scale_y),
        )
    }
}

/// Print the specimen state a caller asked about, so a test can assert on it
/// instead of diffing pixels.
#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn print_specimen_state(window: &mut Window, cx: &mut App, prefix: &str) -> Result<(), String> {
    let Some(Some(root)) = window.root::<PreviewRoot>() else {
        return Err("state: no root view".to_string());
    };

    // Node-backed specimens report interactions through a queue that renders
    // drain; a print that ran before the next frame would miss them, so
    // drain here too.
    root.update(cx, |root, _cx| root.state.drain_node_events());
    let state = root.read(cx);
    let mut lines: Vec<String> = Vec::new();

    for (key, value) in &state.state.specimens.toggles {
        if key.starts_with(prefix) {
            lines.push(format!("{key}={value}"));
        }
    }
    for (key, value) in &state.state.specimens.text {
        if key.starts_with(prefix) {
            lines.push(format!("{key}={value:?}"));
        }
    }
    for (key, value) in &state.state.specimens.selections {
        if key.starts_with(prefix) {
            lines.push(format!("{key}={value}"));
        }
    }

    // Sorted so the output is stable enough to assert on.
    lines.sort();
    let focus = if window.focused(cx).is_some() {
        "yes"
    } else {
        "no"
    };
    println!("STATE focused={focus} {}", lines.join(" "));
    Ok(())
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
type DriverCompletion = Sender<Result<(), String>>;

#[cfg(any(test, all(feature = "native-preview", target_os = "macos")))]
fn wait_for_driver(
    finished: &Receiver<Result<(), String>>,
    timeout: Duration,
    has_screenshot: bool,
) -> Result<(), String> {
    match finished.recv_timeout(timeout) {
        Ok(result) => result,
        Err(RecvTimeoutError::Timeout) if has_screenshot => {
            // An occluded window can stop presenting. Preserve the last frame
            // for best-effort capture after the deadline.
            eprintln!("timed out waiting for a settled frame");
            Ok(())
        }
        Err(error) => Err(format!("preview driver did not finish: {error}")),
    }
}

/// Drive scripted actions on timers because occlusion can suspend the
/// window's display link. AppKit can still dispatch clicks against the last
/// layout. If a click moves a later target while redrawing is suspended, that
/// later click can hit the stale layout. Each action asks GPUI to refresh
/// before the next one. Screenshots wait for presentation up to the one-shot
/// deadline.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn schedule_interaction(
    window: &mut Window,
    cx: &mut App,
    cli: &CliArgs,
    completion: DriverCompletion,
) {
    let clicks = cli.clicks.clone();
    let print_state = cli.print_state.clone();
    let capture = cli.capture_state.zip(cli.component.clone());
    let screenshot = cli.screenshot.is_some();
    let hold_ms = cli.hold_ms;
    window
        .spawn(cx, async move |cx| {
            // Calibrate: two probe moves through the click path, read back
            // where gpui observed them, and solve the affine transform.
            let mut calibration = ClickCalibration::identity();
            if !clicks.is_empty() {
                // Allow the initial paints before sending AppKit gestures.
                cx.background_executor()
                    .timer(std::time::Duration::from_millis(400))
                    .await;
                use objc2_app_kit::NSEventType;
                let p1_posted = point(px(100.0), px(100.0));
                let p2_posted = point(px(500.0), px(400.0));
                let mut seen = [point(px(0.0), px(0.0)); 2];
                for (i, probe) in [p1_posted, p2_posted].into_iter().enumerate() {
                    cx.update(|window, _cx| {
                        post_mouse_event(window, NSEventType::MouseMoved, probe);
                    })
                    .ok();
                    cx.background_executor()
                        .timer(std::time::Duration::from_millis(80))
                        .await;
                    if let Ok(observed) = cx.update(|window, _cx| window.mouse_position()) {
                        seen[i] = observed;
                    }
                }
                match ClickCalibration::solve(p1_posted, seen[0], p2_posted, seen[1]) {
                    Some(solved) => calibration = solved,
                    None => eprintln!(
                        "click driver: calibration probes were not observed; posting uncorrected coordinates"
                    ),
                }
            }

            for action in clicks {
                // A click is two events with a repaint between them. The hold
                // is awaited outside `cx.update`, so the window rebuilds while
                // the button is down.
                if let DriverAction::Click(position, count) = &action {
                    let position = calibration.apply(*position);
                    let count = *count;
                    cx.update(|window, _cx| {
                        dispatch_press(window, position, count);
                        window.refresh();
                        post_frame_flush(window);
                    })
                    .ok();
                    if hold_ms > 0 {
                        cx.background_executor()
                            .timer(std::time::Duration::from_millis(hold_ms))
                            .await;
                    }
                    cx.update(|window, _cx| {
                        dispatch_release(window, position, count);
                        window.refresh();
                        post_frame_flush(window);
                    })
                    .ok();
                    cx.background_executor()
                        .timer(std::time::Duration::from_millis(150))
                        .await;
                    continue;
                }
                cx.update(|window, _cx| {
                    match &action {
                        DriverAction::Click(..) => unreachable!("handled above"),
                        DriverAction::Drag(from, to) => {
                            dispatch_drag(
                                window,
                                calibration.apply(*from),
                                calibration.apply(*to),
                            );
                        }
                        DriverAction::Type(text) => dispatch_type(text),
                        DriverAction::Key(chord) => dispatch_key(chord),
                    }
                    window.refresh();
                    post_frame_flush(window);
                })
                .ok();
                // A beat between clicks: handlers may defer work, and a
                // visible window gets a redraw in for the next hit test.
                cx.background_executor()
                    .timer(std::time::Duration::from_millis(150))
                    .await;
            }
            let result = cx
                .update(|window, cx| {
                    if let Some((state, slug)) = capture {
                        state.apply(&slug, window, cx)?;
                    }
                    if let Some(prefix) = print_state {
                        print_specimen_state(window, cx, &prefix)?;
                    }
                    if screenshot {
                        window.refresh();
                        schedule_frames_drawn(window, FRAMES_BEFORE_CAPTURE, completion.clone());
                    }
                    Ok(())
                })
                .map_err(|error| error.to_string())
                .and_then(|result| result);
            if !screenshot || result.is_err() {
                let _ = completion.send(result);
            }
        })
        .detach();
}

/// Wait for several display frames after applying the final interaction.
#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn schedule_frames_drawn(window: &mut Window, remaining: u32, completion: DriverCompletion) {
    if remaining == 0 {
        let _ = completion.send(Ok(()));
        return;
    }
    window.on_next_frame(move |window, _cx| {
        schedule_frames_drawn(window, remaining - 1, completion);
    });
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
fn disable_capture_window_shadow() {
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSApplication;

    let marker = MainThreadMarker::new().expect("capture window setup runs on the AppKit thread");
    let application = NSApplication::sharedApplication(marker);
    let window = application
        .windows()
        .iter()
        .next()
        .expect("capture mode opened its AppKit window");
    window.setHasShadow(false);
}

#[cfg(all(feature = "native-preview", target_os = "macos"))]
/// Runs the standalone preview application's command-line interface.
#[doc(hidden)]
pub fn run_cli() {
    let cli_args: Vec<String> = std::env::args().skip(1).collect();
    let cli = parse_cli_args(&cli_args).unwrap_or_else(|message| {
        eprintln!("{message}");
        std::process::exit(2);
    });
    let assets = PreviewAssets::from_preview_manifest_dir();

    gpui_platform::application()
        .with_assets(assets)
        .run(move |cx: &mut App| {
        // Taken before the window closure consumes `cli`.
        let driver_screenshot = cli.screenshot.clone();
        let specimen_capture = cli.specimen_capture;
        let has_interaction = cli.has_interaction();
        let one_shot = cli.one_shot();
        let needs_front = !cli.clicks.is_empty() || (has_interaction && driver_screenshot.is_some());
        let (completion, finished) = mpsc::channel();
        load_preview_fonts(cx);

        // Register keyboard shortcuts
        cx.bind_keys([
            KeyBinding::new("cmd-q", Quit, None),
            KeyBinding::new("cmd-w", CloseWindow, None),
        ]);
        cx.on_action(|_: &Quit, cx| cx.quit());
        cx.on_action(|_: &CloseWindow, cx| cx.quit());

        let frame = specimen_capture_frame();
        let window_width = if specimen_capture { frame.logical_width } else { 1280.0 };
        // Normal visual captures keep their existing tall window. Specimen
        // captures use the shared fixed frame that the browser preview uses.
        let window_height = if specimen_capture {
            frame.logical_height
        } else if cli.screenshot.is_some() {
            1600.0
        } else {
            800.0
        };
        let bounds = if let Some(outer_frame) = cli.window_bounds {
            if specimen_capture {
                let [x, y, width, height] = outer_frame;
                // Capture windows have no title bar: preserve their established
                // content/frame geometry exactly.
                Bounds::new(point(px(x), px(y)), size(px(width), px(height)))
            } else {
                gpui_bounds_for_outer_frame(outer_frame, native_titlebar_height())
                    .unwrap_or_else(|message| {
                        eprintln!("{message}");
                        std::process::exit(2);
                    })
            }
        } else {
            Bounds::centered(None, size(px(window_width), px(window_height)), cx)
        };
        let mut window_options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds)),
            ..Default::default()
        };
        if specimen_capture {
            // GPUI maps a missing titlebar to a full-size content window with
            // no traffic lights; the frame then equals the declared logical
            // content size. The shadow is disabled after AppKit creates it.
            window_options.titlebar = None;
            window_options.focus = false;
            window_options.is_movable = false;
            window_options.is_resizable = false;
            window_options.is_minimizable = false;
        }
        cx.open_window(
            window_options,
            move |window, cx| {
                let device_scale = window.scale_factor();
                if cli.specimen_capture {
                    disable_capture_window_shadow();
                }
                if has_interaction {
                    schedule_interaction(window, cx, &cli, completion);
                } else if cli.screenshot.is_some() {
                    // A centered screenshot window can open under the physical
                    // pointer and freeze an arbitrary hover state into the
                    // baseline. Move GPUI's pointer position outside the
                    // content before counting settled frames.
                    post_mouse_event(
                        window,
                        objc2_app_kit::NSEventType::MouseMoved,
                        point(px(-100.0), px(-100.0)),
                    );
                    schedule_frames_drawn(window, FRAMES_BEFORE_CAPTURE, completion);
                }

                cx.new(move |cx| {
                    let mut root = PreviewRoot::new(cx);

                    // Apply CLI overrides — display controls
                    // Set all values first, then rebuild once so density and
                    // control size are layered correctly.
                    if let Some(preset) = cli.theme {
                        root.state.theme_preset = preset;
                    }
                    if let Some(d) = cli.density {
                        root.state.density = d;
                    }
                    if let Some(s) = cli.control_size {
                        root.state.control_size = s;
                    }
                    root.state.motion_policy = cli.motion_policy;
                    root.state.specimen_capture = cli.specimen_capture;
                    // Rebuild theme with all overrides applied together
                    root.state.rebuild_theme();
                    if let Some(ref receipt_path) = cli.capture_receipt {
                        let path = std::path::Path::new(receipt_path);
                        if let Some(parent) = path.parent() {
                            let _ = std::fs::create_dir_all(parent);
                        }
                        let receipt = capture_receipt(
                            root.state.control_size.label(),
                            root.state.motion_policy,
                            device_scale,
                        );
                        std::fs::write(
                            path,
                            format!(
                                "{}\n",
                                serde_json::to_string_pretty(&receipt)
                                    .expect("axis receipt serializes")
                            ),
                        )
                        .expect("axis receipt writes");
                    }

                    // Apply CLI overrides — navigation
                    if let Some(section) = cli.section {
                        root.state.section = section;
                    }

                    if let Some(ref search) = cli.component_search {
                        root.state.component_search = search.clone();
                    }

                    if let Some(panel) = cli.token_panel {
                        root.state.active_token_panel = panel;
                    }

                    if let Some(ref query) = cli.token_query {
                        root.state.token_inspector_query = query.clone();
                    }

                    if let Some(ref slug) = cli.component {
                        // Auto-detect component presence from the unified catalogue.
                        if find_component(slug).is_some() {
                            root.state.section = Section::Components;
                            root.state.active_component_slug = Some(slug.clone());
                        }
                    }

                    root
                })
            },
        )
        .unwrap();

        // An interaction screenshot needs frames to keep flowing: macOS pauses drawing for
        // occluded windows, and a script-launched window usually opens behind
        // whatever the user is doing. Order it front without taking focus —
        // `orderFrontRegardless` works from an inactive app, where activate
        // is blocked by focus-stealing prevention.
        if needs_front {
            cx.defer(move |_cx| {
                use objc2::MainThreadMarker;
                use objc2_app_kit::NSApplication;
                if let Some(mtm) = MainThreadMarker::new() {
                    let app = NSApplication::sharedApplication(mtm);
                    if let Some(ns_window) = app.windows().iter().next() {
                        ns_window.orderFrontRegardless();
                    }
                }
            });
        }

        // One-shot driver runs exit after state output, or after saving the screenshot.
        if one_shot {
            std::thread::spawn(move || {
                let started = std::time::Instant::now();
                if let Err(error) =
                    wait_for_driver(&finished, Duration::from_secs(20), driver_screenshot.is_some())
                {
                    eprintln!("{error}");
                    std::process::exit(1);
                }

                let Some(path) = driver_screenshot else {
                    std::process::exit(0);
                };
                std::thread::sleep(MIN_SETTLE.saturating_sub(started.elapsed()));

                // Find our own window by PID
                let pid = std::process::id();
                let find_wid = std::process::Command::new("swift")
                    .arg("-e")
                    .arg(format!(
                        concat!(
                            "import CoreGraphics\n",
                            "let wl = CGWindowListCopyWindowInfo(.optionAll, kCGNullWindowID) as! [[String: Any]]\n",
                            "var best = 0; var bestArea = 0\n",
                            "for w in wl {{\n",
                            "  let p = w[\"kCGWindowOwnerPID\"] as? Int ?? 0\n",
                            "  if p == {} {{\n",
                            "    let b = w[\"kCGWindowBounds\"] as? [String: Any] ?? [:]\n",
                            "    let h = b[\"Height\"] as? Int ?? 0\n",
                            "    let w2 = b[\"Width\"] as? Int ?? 0\n",
                            "    if h * w2 > bestArea {{ bestArea = h * w2; best = w[\"kCGWindowNumber\"] as? Int ?? 0 }}\n",
                            "  }}\n",
                            "}}\n",
                            "print(best)",
                        ),
                        pid
                    ))
                    .output();

                if let Ok(output) = find_wid {
                    let wid_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
                    if !wid_str.is_empty() && wid_str != "0" {
                        let result = std::process::Command::new("screencapture")
                            .args(["-x", "-l", &wid_str, &path])
                            .status();
                        match result {
                            Ok(s) if s.success() => eprintln!("Screenshot saved: {}", path),
                            Ok(s) => eprintln!("screencapture failed with status: {}", s),
                            Err(e) => eprintln!("screencapture error: {}", e),
                        }
                    } else {
                        eprintln!("Could not find window (PID {})", pid);
                    }
                }

                // Exit the process
                std::process::exit(0);
            });
        } else {
            cx.activate(true);
        }
    });
}

#[cfg(not(all(feature = "native-preview", target_os = "macos")))]
/// Runs the standalone preview command's unavailable-platform response.
#[doc(hidden)]
pub fn run_cli() {
    eprintln!("poodle-preview requires macOS and the native-preview feature");
    std::process::exit(2);
}
#[cfg(test)]
mod window_bounds_tests {
    use super::{gpui_bounds_for_outer_frame, parse_window_bounds, point, px, size};

    #[test]
    fn window_bounds_parse_logical_position_and_size() {
        assert_eq!(
            parse_window_bounds("-120,24,640,480").expect("valid bounds"),
            [-120.0, 24.0, 640.0, 480.0]
        );
        assert!(parse_window_bounds("0,0,0,480").is_err());
        assert!(parse_window_bounds("0,0,640").is_err());
    }

    #[test]
    fn window_bounds_preserve_the_outer_frame_and_subtract_titlebar_from_content() {
        let titlebar_height = 32.0;
        let bounds = gpui_bounds_for_outer_frame([-120.0, 739.0, 1552.0, 701.0], titlebar_height)
            .expect("frame leaves positive content height");

        assert_eq!(bounds.origin, point(px(-120.0), px(739.0)));
        assert_eq!(bounds.size, size(px(1552.0), px(669.0)));
        assert_eq!(
            (
                bounds.origin.x,
                bounds.origin.y,
                bounds.size.width,
                bounds.size.height + px(titlebar_height),
            ),
            (px(-120.0), px(739.0), px(1552.0), px(701.0))
        );
    }
}

#[cfg(test)]
mod driver_cli_tests {
    use super::{parse_cli_args, wait_for_driver};
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn print_state_prefix_is_optional_and_leaves_the_next_flag_in_place() {
        for (args, expected) in [
            (&["--print-state", "--component", "menu"][..], ""),
            (&["--print-state", "menu-", "--component", "menu"], "menu-"),
        ] {
            let args = args.iter().copied().map(str::to_owned).collect::<Vec<_>>();
            let cli = parse_cli_args(&args).expect("valid state query");
            assert_eq!(cli.print_state.as_deref(), Some(expected));
            assert_eq!(cli.component.as_deref(), Some("menu"));
        }
    }

    #[test]
    fn screenshot_continues_after_frame_timeout() {
        let (_completion, finished) = mpsc::channel();
        assert_eq!(wait_for_driver(&finished, Duration::ZERO, true), Ok(()));
        assert!(wait_for_driver(&finished, Duration::ZERO, false).is_err());
    }

    #[test]
    fn screenshot_stops_on_reported_interaction_error() {
        let (completion, finished) = mpsc::channel();
        let failure = "capture target is outside the painted specimen frame".to_owned();
        completion
            .send(Err(failure.clone()))
            .expect("driver reports result");
        assert_eq!(
            wait_for_driver(&finished, Duration::ZERO, true),
            Err(failure)
        );
    }
}

#[cfg(test)]
mod motion_policy_tests {
    use crate::{capture_receipt, parse_cli_args, AppState};
    use poodle_headless::motion_policy::MotionPolicy;
    use poodle_specs::SpinnerSpec;

    #[test]
    fn cli_motion_policy_parses_all_modes_and_rejects_invalid_values() {
        for (value, expected) in [
            ("full", MotionPolicy::Full),
            ("reduced", MotionPolicy::Reduced),
            ("frozen", MotionPolicy::Frozen),
        ] {
            let args = vec!["--motion-policy".to_string(), value.to_string()];
            assert_eq!(
                parse_cli_args(&args)
                    .expect("valid motion policy")
                    .motion_policy,
                expected
            );
        }

        let invalid = vec!["--motion-policy".to_string(), "instant".to_string()];
        assert!(parse_cli_args(&invalid)
            .err()
            .expect("invalid motion policy is rejected")
            .contains("expected full, reduced, or frozen"));
        assert!(parse_cli_args(&["--motion-policy".to_string()])
            .err()
            .expect("missing motion policy is rejected")
            .contains("requires full, reduced, or frozen"));
        assert_eq!(
            parse_cli_args(&[]).expect("default args").motion_policy,
            MotionPolicy::Full
        );
    }

    #[test]
    fn specimen_capture_flag_requires_and_selects_a_catalogue_component() {
        let args = vec![
            "--capture-mode".to_string(),
            "specimen".to_string(),
            "--component".to_string(),
            "button".to_string(),
        ];
        assert!(
            parse_cli_args(&args)
                .expect("valid specimen capture arguments")
                .specimen_capture
        );
        assert!(parse_cli_args(&["--capture-mode".to_string()])
            .err()
            .expect("capture mode requires a value")
            .contains("requires specimen"));
        assert!(
            parse_cli_args(&["--capture-mode".to_string(), "specimen".to_string()])
                .err()
                .expect("capture mode requires a component")
                .contains("requires --component")
        );
        assert!(parse_cli_args(&[
            "--capture-mode".to_string(),
            "unknown".to_string(),
            "--component".to_string(),
            "button".to_string(),
        ])
        .err()
        .expect("unknown capture modes are rejected")
        .contains("expected specimen"));
    }

    #[test]
    fn capture_state_rejects_invalid_requests() {
        for (args, expected) in [
            (
                &["--capture-state"][..],
                "requires rest, hover, press, or popup-open",
            ),
            (&["--capture-state", "unknown"], "unknown capture state"),
            (
                &["--capture-state", "hover"],
                "requires --capture-mode specimen",
            ),
            (
                &[
                    "--capture-mode",
                    "specimen",
                    "--component",
                    "icon-button",
                    "--capture-state",
                    "popup-open",
                ],
                "does not support this capture state",
            ),
        ] {
            let args = args
                .iter()
                .map(|value| (*value).to_owned())
                .collect::<Vec<_>>();
            let error = parse_cli_args(&args).err().expect("invalid args fail");
            assert!(error.contains(expected), "{error}");
        }
    }

    #[test]
    fn capture_receipt_records_the_effective_motion_policy() {
        let receipt = capture_receipt("md", MotionPolicy::Frozen, 2.0);
        assert_eq!(receipt["controlSize"], "md");
        assert_eq!(receipt["motionPolicy"], "frozen");
        assert_eq!(receipt["deviceScale"], 2.0);
    }

    #[test]
    fn preview_contrast_starts_at_sveltes_neutral_value() {
        assert_eq!(AppState::new().contrast, 0.75);
    }

    #[test]
    fn frozen_preview_root_renders_spinner_endpoint_without_a_motion_clock() {
        let mut state = AppState::new();
        state.motion_policy = MotionPolicy::Frozen;
        state.first_frame_committed = true;
        let context = state.motion_context();
        let spinner = poodle_render::spinner(&SpinnerSpec::new(), &context);

        assert!(matches!(
            &spinner.kind,
            poodle_node::NodeKind::Icon { name, .. } if name == "spinner"
        ));
        assert!(spinner.style.animation.is_none());
    }
}

#[cfg(test)]
mod file_pick_tests {
    // Explicit imports only: `use super::*` would glob in gpui's `test` proc
    // macro and shadow the built-in `#[test]` (gpui-macros 0.2.2 crashes on
    // current rustc). Same discipline as tests/headless_regressions.rs.
    use crate::app_state::{deliver_os_pick, FilePickRequest, NodeSpecimenEvent};
    use crate::PreviewRoot;
    use gpui::{App, AsyncApp, TestAppContext};
    use poodle_gpui_node_backend::file_capability::SingleFilePickSpec;

    /// The completion-driven landing seam (`deliver_os_pick`, the exact path
    /// `start_file_picks` runs): a dialog result that completes **after the
    /// first frame** is picked up by the awaited task and lands in the
    /// preview's specimen state through the root entity — never a poll.
    #[test]
    fn a_completed_pick_lands_through_the_production_seam_after_the_first_frame() {
        let mut cx = TestAppContext::single();
        let (root, mut cx) = cx.add_window_view(|_window, cx| PreviewRoot::new(cx));
        let root_weak = root.downgrade();

        // A browse event creates the pending request, exactly as the live
        // seam receives it.
        cx.update(|_window, app: &mut App| {
            root.update(app, |root, _cx| {
                root.state
                    .node_events
                    .lock()
                    .unwrap()
                    .push(NodeSpecimenEvent::FileBrowse {
                        key: "la-file".to_string(),
                        spec: SingleFilePickSpec {
                            prompt: "Choose a licence file".to_string(),
                            accept: Some(".licence".to_string()),
                            max_size: None,
                        },
                        failed_message: Some(
                            poodle_headless::licence::LICENCE_FILE_UNREADABLE_MESSAGE.to_string(),
                        ),
                    });
                root.state.drain_node_events();
            });
        });
        let (key, spec, failed_message) = cx.read(|app: &App| {
            let state = &root.read(app).state;
            let request: &FilePickRequest = &state.pending_file_picks[0];
            (
                request.key.clone(),
                request.spec.clone(),
                request.failed_message.clone(),
            )
        });
        let generation = cx.read(|app: &App| root.read(app).state.file_generation);
        cx.update(|_window, app: &mut App| {
            root.update(app, |root, _cx| root.state.pending_file_picks.clear());
        });

        // A real file the completion delivers.
        let dir = std::env::temp_dir().join(format!("poodle-seam-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join("machine.licence");
        std::fs::write(&path, b"seam payload").expect("fixture file");
        let (sender, receiver) = futures::channel::oneshot::channel();

        // Start the pick the way `start_file_picks` does (minus the OS
        // prompt, which the test platform cannot open).
        let root_weak = root_weak.clone();
        cx.update(|_window, app: &mut App| {
            app.spawn(async move |cx: &mut AsyncApp| {
                deliver_os_pick(
                    &root_weak,
                    receiver,
                    key,
                    generation,
                    spec,
                    failed_message,
                    cx,
                )
                .await;
            })
            .detach();
        });

        // First frame: the dialog is still open, nothing has landed.
        cx.run_until_parked();
        let landed = cx.read(|app: &App| {
            root.read(app)
                .state
                .specimens
                .text
                .contains_key("la-file-name")
        });
        assert!(!landed, "no result before the dialog completes");

        // The dialog completes after the first frame; the awaited seam
        // delivers it through the root entity.
        let _ = sender.send(Ok(Some(vec![path.clone()])));
        cx.run_until_parked();
        std::fs::remove_dir_all(&dir).ok();
        let state = cx.read(|app: &App| {
            let s = &root.read(app).state.specimens;
            (
                s.text.get("la-file-name").cloned(),
                s.text.get("la-file-base64").cloned(),
                s.text.contains_key("la-file-error"),
            )
        });
        assert_eq!(state.0.as_deref(), Some("machine.licence"));
        assert_eq!(
            state.1.as_deref(),
            Some(poodle_headless::file_upload::base64_encode(b"seam payload").as_str())
        );
        assert!(!state.2, "no error on a successful pick");
    }
}

#[cfg(test)]
mod embedding_api_tests {
    use super::{
        parse_control_size, parse_theme_preset, ControlSize, PreviewEmbedOptions, PreviewRoot,
        Section, ThemePreset,
    };
    use gpui::{
        div, px, AnyView, AppContext, Context, InteractiveElement, IntoElement, ParentElement,
        Render, Styled, TestAppContext,
    };

    const EMBEDDED_CELL_WIDTH: f32 = 480.0;
    const EMBEDDED_CELL_HEIGHT: f32 = 360.0;

    struct EmbeddedCellHost {
        preview: gpui::Entity<PreviewRoot>,
    }

    impl Render for EmbeddedCellHost {
        fn render(
            &mut self,
            _window: &mut gpui::Window,
            _cx: &mut Context<Self>,
        ) -> impl IntoElement {
            div().size_full().child(
                div()
                    .w(px(EMBEDDED_CELL_WIDTH))
                    .h(px(EMBEDDED_CELL_HEIGHT))
                    .debug_selector(|| "embedded-preview-cell".to_string())
                    .child(AnyView::from(self.preview.clone())),
            )
        }
    }

    fn settle(cx: &mut gpui::VisualTestContext) {
        cx.run_until_parked();
        cx.update(|window, app| {
            window.refresh();
            let _ = window.draw(app);
        });
        cx.run_until_parked();
    }

    fn assert_inside_cell(
        cx: &mut gpui::VisualTestContext,
        selector: &'static str,
        cell: gpui::Bounds<gpui::Pixels>,
    ) {
        let bounds = cx
            .debug_bounds(selector)
            .unwrap_or_else(|| panic!("{selector} should be mounted in the embedded cell"));
        let cell_top = f32::from(cell.origin.y);
        let top = f32::from(bounds.origin.y);
        let bottom = f32::from(bounds.origin.y) + f32::from(bounds.size.height);
        let cell_bottom = cell_top + f32::from(cell.size.height);
        assert!(
            top >= cell_top - 1.0,
            "{selector} starts at {top}, above embedded cell top {cell_top}"
        );
        assert!(
            bottom <= cell_bottom + 1.0,
            "{selector} ends at {bottom}, beyond embedded cell bottom {cell_bottom}"
        );
    }

    #[test]
    fn embed_options_default_and_share_cli_axis_parsers() {
        assert_eq!(
            PreviewEmbedOptions::default(),
            PreviewEmbedOptions {
                component: None,
                theme: None,
                size: None,
            }
        );
        assert_eq!(parse_theme_preset("graphite"), Some(ThemePreset::Graphite));
        assert_eq!(parse_theme_preset("unknown"), None);
        assert_eq!(parse_control_size("lg"), Some(ControlSize::Lg));
        assert_eq!(parse_control_size("unknown"), None);
    }

    #[test]
    fn embedded_root_navigation_can_be_changed_without_a_window() {
        let app = TestAppContext::single();
        let root = app.update(|cx| {
            cx.new(|cx| {
                PreviewRoot::new_embedded(
                    PreviewEmbedOptions {
                        component: Some("button".to_owned()),
                        theme: Some("graphite".to_owned()),
                        size: Some("lg".to_owned()),
                    },
                    cx,
                )
            })
        });

        app.read(|cx| assert_eq!(root.read(cx).active_component_slug(), Some("button")));
        app.read(|cx| {
            let root = root.read(cx);
            assert_eq!(root.state.theme_preset, ThemePreset::Graphite);
            assert_eq!(root.state.control_size, ControlSize::Lg);
        });

        app.update(|cx| {
            root.update(cx, |root, cx| {
                root.state.component_search = "button".to_owned();
                root.set_component(None, cx);
            });
        });
        app.read(|cx| {
            let root = root.read(cx);
            assert_eq!(root.active_component_slug(), None);
            assert_eq!(root.state.section, Section::Components);
            assert!(root.state.component_search.is_empty());
        });

        app.update(|cx| {
            root.update(cx, |root, cx| root.set_component(Some("button"), cx));
        });
        app.read(|cx| assert_eq!(root.read(cx).active_component_slug(), Some("button")));

        app.update(|cx| {
            root.update(cx, |root, cx| root.set_theme_and_size(None, None, cx));
        });
        app.read(|cx| {
            let root = root.read(cx);
            assert_eq!(
                root.state.theme_preset,
                super::app_state::DEFAULT_THEME_PRESET
            );
            assert_eq!(
                root.state.control_size,
                super::app_state::DEFAULT_CONTROL_SIZE
            );
        });
    }

    #[test]
    fn embedded_scroll_viewports_fit_a_cell_smaller_than_its_window() {
        let mut app = TestAppContext::single();
        let preview_holder = std::rc::Rc::new(std::cell::RefCell::new(None));
        let captured_preview = preview_holder.clone();
        let (_host, cx) = app.add_window_view(|_window, cx| {
            let preview = cx.new(PreviewRoot::new);
            *captured_preview.borrow_mut() = Some(preview.clone());
            EmbeddedCellHost { preview }
        });
        let preview = preview_holder
            .borrow_mut()
            .take()
            .expect("embedded preview root is captured");

        let mut cx = cx;
        settle(cx);
        let cell = cx
            .debug_bounds("embedded-preview-cell")
            .expect("embedded cell is mounted");
        let root = cx
            .debug_bounds("preview-shell-root")
            .expect("preview root is mounted");
        assert_eq!(root, cell);
        let window_height = cx.update(|window, _app| f32::from(window.viewport_size().height));
        assert!(
            f32::from(cell.size.height) < window_height,
            "test cell is shorter than the in-memory window"
        );
        let controls = cx
            .debug_bounds("preview-shell-controls")
            .expect("controls are mounted");
        let sidebar = cx
            .debug_bounds("preview-shell-sidebar")
            .expect("sidebar is mounted");
        let controls_bottom = f32::from(controls.origin.y + controls.size.height);
        let sidebar_top = f32::from(sidebar.origin.y);
        assert!(
            controls_bottom <= sidebar_top + 1.0,
            "controls end at {controls_bottom}, sidebar starts at {sidebar_top}"
        );
        assert!(
            f32::from(controls.size.height) > 80.0,
            "controls should wrap at 480px"
        );
        assert_inside_cell(&mut cx, "preview-shell-sidebar", cell);
        assert_inside_cell(&mut cx, "preview-catalogue-scroll", cell);

        cx.update(|_window, app| {
            preview.update(app, |preview, cx| preview.set_component(Some("button"), cx));
        });
        settle(&mut cx);
        assert_inside_cell(&mut cx, "preview-component-page-scroll", cell);
        cx.update(|window, _app| window.remove_window());
    }
}
