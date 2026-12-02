//! Select — one implementation, emitted as nodes.
//!
//! Contract: `docs/contracts/components/select.md`
//! Reference: `packages/svelte/components/src/Select.svelte`
//! The shared node tree carries the anatomy, token paths, and state recipes
//! used by GPUI.
//!
//! Closed state: trigger with chevron. Open state: relative wrapper holding
//! the trigger plus an absolutely-positioned overlay panel of options.

use std::sync::Arc;

use poodle_headless::select::{
    select_transition, select_visible_options, SelectContext, SelectEffect, SelectEvent,
};
use poodle_node::{
    ColorValue, CrossAxisAlignment, CursorHint, DismissReason, FocusRing, LayoutDirection,
    LayoutOverflow, LayoutSizing, MainAxisAlignment, Node, NodeKey, NodePosition, NodeRole,
    StylePatch,
};
use poodle_specs::{ControlDensity, SelectSpec, ValidationState};

use crate::color::with_alpha;
use crate::context::RenderContext;
use crate::presentation::{
    rem_to_px, resolve_supporting_visual_size, size_font_rem, size_height_offset_rem,
    size_padding_x_offset_rem,
};

/// One atomic transition result. Hosts apply `context`, then dispatch from
/// `effects` in order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SelectTransitionResult {
    pub context: SelectContext,
    pub effects: Vec<SelectEffect>,
    /// Present when the compact search editor moved its caret or selection.
    /// Independent of the shared query/value/open machine.
    pub search_selection: Option<(usize, usize)>,
}

/// Ordered input intent for a controlled Select reducer.
///
/// Emitted directly by node interaction callbacks without computing a
/// transition against the painted [`SelectSpec`], so multiple inputs batched
/// before a repaint reduce in order against the host's live state.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SelectIntent {
    Toggle,
    Close,
    Clear,
    HighlightPrev,
    HighlightNext,
    HighlightFirst,
    HighlightLast,
    CommitHighlighted,
    /// Enter pressed on the Select trigger: opens when closed, commits the
    /// highlighted option when open.
    TriggerSubmit,
    CommitOption {
        value: String,
    },
    Blur,
    EditKey {
        key: String,
        shift: bool,
        accel: bool,
    },
    EditInsert {
        text: String,
    },
    ReplaceQuery {
        query: String,
    },
    SelectRange {
        start: usize,
        end: usize,
        granularity: poodle_node::SelectGranularity,
    },
}

/// Apply one [`SelectIntent`] against live session state (`context`, `caret`).
pub fn apply_select_intent(
    context: SelectContext,
    caret: (usize, usize),
    intent: SelectIntent,
) -> SelectTransitionResult {
    let run_event = |context: SelectContext, event: SelectEvent, search_selection| {
        let (context, effects) = select_transition(context, event);
        SelectTransitionResult {
            context,
            effects,
            search_selection,
        }
    };
    match intent {
        SelectIntent::Toggle => run_event(context, SelectEvent::Toggle, None),
        SelectIntent::Close => run_event(context, SelectEvent::Close, None),
        SelectIntent::Clear => run_event(context, SelectEvent::Clear, None),
        SelectIntent::HighlightPrev => run_event(context, SelectEvent::HighlightPrev, None),
        SelectIntent::HighlightNext => run_event(context, SelectEvent::HighlightNext, None),
        SelectIntent::HighlightFirst => run_event(context, SelectEvent::HighlightFirst, None),
        SelectIntent::HighlightLast => run_event(context, SelectEvent::HighlightLast, None),
        SelectIntent::CommitHighlighted => {
            if !context.open {
                SelectTransitionResult {
                    context,
                    effects: Vec::new(),
                    search_selection: None,
                }
            } else {
                run_event(context, SelectEvent::CommitHighlighted, None)
            }
        }
        SelectIntent::TriggerSubmit => {
            let event = if context.open {
                SelectEvent::CommitHighlighted
            } else {
                SelectEvent::Toggle
            };
            run_event(context, event, None)
        }
        SelectIntent::CommitOption { value } => {
            run_event(context, SelectEvent::CommitOption { value }, None)
        }
        SelectIntent::Blur => {
            let (committed, mut effects) = select_transition(context, SelectEvent::CommitFreeform);
            let (context, close_effects) = if committed.open {
                select_transition(committed, SelectEvent::Close)
            } else {
                (committed, Vec::new())
            };
            effects.extend(close_effects);
            SelectTransitionResult {
                context,
                effects,
                search_selection: None,
            }
        }
        SelectIntent::ReplaceQuery { query } => {
            let len = query.chars().count();
            run_event(context, SelectEvent::Query { query }, Some((len, len)))
        }
        SelectIntent::SelectRange {
            start,
            end,
            granularity,
        } => {
            let (start, end) = match granularity {
                poodle_node::SelectGranularity::Character => (start, end),
                poodle_node::SelectGranularity::Word => {
                    let (a, _) = poodle_headless::text_input::word_range_at(&context.query, start);
                    let (_, b) = poodle_headless::text_input::word_range_at(&context.query, end);
                    (a, b)
                }
                poodle_node::SelectGranularity::Line => (0, context.query.chars().count()),
            };
            SelectTransitionResult {
                context,
                effects: Vec::new(),
                search_selection: Some((start, end)),
            }
        }
        SelectIntent::EditKey { key, shift, accel } => {
            let Some(outcome) = poodle_headless::text_input::edit_transition(
                &context.query,
                poodle_headless::text_input::EditState {
                    anchor: caret.0,
                    head: caret.1,
                },
                &key,
                poodle_headless::text_input::EditModifiers { shift, accel },
                None,
            ) else {
                return SelectTransitionResult {
                    context,
                    effects: Vec::new(),
                    search_selection: None,
                };
            };
            let next_selection = (outcome.state.anchor, outcome.state.head);
            if let Some(next) = outcome.value {
                if next != context.query {
                    return run_event(
                        context,
                        SelectEvent::Query { query: next },
                        Some(next_selection),
                    );
                }
            }
            SelectTransitionResult {
                context,
                effects: Vec::new(),
                search_selection: Some(next_selection),
            }
        }
        SelectIntent::EditInsert { text } => {
            let outcome = poodle_headless::text_input::insert_transition(
                &context.query,
                poodle_headless::text_input::EditState {
                    anchor: caret.0,
                    head: caret.1,
                },
                &text,
                None,
            );
            let next_selection = (outcome.state.anchor, outcome.state.head);
            if let Some(next) = outcome.value {
                if next != context.query {
                    return run_event(
                        context,
                        SelectEvent::Query { query: next },
                        Some(next_selection),
                    );
                }
            }
            SelectTransitionResult {
                context,
                effects: Vec::new(),
                search_selection: Some(next_selection),
            }
        }
    }
}

/// Host-owned native interaction for one Select instance.
///
/// `instance_scope` is the lifetime-stable scope. It is not a web public prop,
/// and the renderer never invents one from render order or selected value.
#[derive(Clone)]
pub struct SelectHandlers {
    pub instance_scope: String,
    pub on_transition: Option<Arc<dyn Fn(SelectTransitionResult) + Send + Sync>>,
    pub on_intent: Option<Arc<dyn Fn(SelectIntent) + Send + Sync>>,
}

impl SelectHandlers {
    pub fn new(instance_scope: impl Into<String>) -> Self {
        let instance_scope = instance_scope.into();
        assert!(
            !instance_scope.trim().is_empty(),
            "SelectHandlers requires a non-empty lifetime-stable instance_scope"
        );
        Self {
            instance_scope,
            on_transition: None,
            on_intent: None,
        }
    }

    pub fn on_transition(
        mut self,
        handler: Arc<dyn Fn(SelectTransitionResult) + Send + Sync>,
    ) -> Self {
        self.on_transition = Some(handler);
        self
    }

    pub fn on_intent(mut self, handler: Arc<dyn Fn(SelectIntent) + Send + Sync>) -> Self {
        self.on_intent = Some(handler);
        self
    }

    fn has_handler(&self) -> bool {
        self.on_transition.is_some() || self.on_intent.is_some()
    }
}

fn select_part_id(scope: &str, part: &str) -> String {
    format!("select:{scope}:{part}")
}

/// Backend identity of the trigger for one instance.
pub fn select_trigger_focus_id(scope: &str) -> String {
    select_part_id(scope, "trigger")
}

/// Backend identity of the compact search editor for one instance.
pub fn select_search_focus_id(scope: &str) -> String {
    select_part_id(scope, "search")
}

/// Backend identity of one option row for an instance.
pub fn select_option_id(scope: &str, value: &str) -> String {
    format!("select:{scope}:option:{value}")
}

fn select_layer_id(scope: &str) -> String {
    select_part_id(scope, "layer")
}

fn stamp_identity(node: &mut Node, id: String) {
    node.id = Some(id.clone());
    node.runtime_id = Some(id);
}

fn standard_focus_ring(ctx: &RenderContext<'_>) -> FocusRing {
    FocusRing {
        color: ctx.theme().resolve_color("color.accent.focusRing"),
        width: ctx.theme().resolve_border_width("border.width.focus"),
        offset: rem_to_px(0.125),
    }
}

fn emit_intent(handlers: &SelectHandlers, intent: SelectIntent) {
    if let Some(handler) = &handlers.on_intent {
        handler(intent);
    }
}

fn emit_select(spec: &SelectSpec, handlers: &SelectHandlers, event: SelectEvent) {
    if let Some(intent) = match &event {
        SelectEvent::Toggle => Some(SelectIntent::Toggle),
        SelectEvent::Close => Some(SelectIntent::Close),
        SelectEvent::Clear => Some(SelectIntent::Clear),
        SelectEvent::HighlightPrev => Some(SelectIntent::HighlightPrev),
        SelectEvent::HighlightNext => Some(SelectIntent::HighlightNext),
        SelectEvent::HighlightFirst => Some(SelectIntent::HighlightFirst),
        SelectEvent::HighlightLast => Some(SelectIntent::HighlightLast),
        SelectEvent::CommitHighlighted => Some(SelectIntent::CommitHighlighted),
        SelectEvent::CommitOption { value } => Some(SelectIntent::CommitOption {
            value: value.clone(),
        }),
        _ => None,
    } {
        emit_intent(handlers, intent);
    }
    emit_select_with_selection(spec, handlers, event, None);
}

fn emit_select_with_selection(
    spec: &SelectSpec,
    handlers: &SelectHandlers,
    event: SelectEvent,
    search_selection: Option<(usize, usize)>,
) {
    let Some(handler) = &handlers.on_transition else {
        return;
    };
    let (context, effects) = select_transition(spec.select_context(), event);
    handler(SelectTransitionResult {
        context,
        effects,
        search_selection,
    });
}

fn emit_search_selection(spec: &SelectSpec, handlers: &SelectHandlers, selection: (usize, usize)) {
    let Some(handler) = &handlers.on_transition else {
        return;
    };
    handler(SelectTransitionResult {
        context: spec.select_context(),
        effects: Vec::new(),
        search_selection: Some(selection),
    });
}

fn emit_blur(spec: &SelectSpec, handlers: &SelectHandlers) {
    emit_intent(handlers, SelectIntent::Blur);
    let Some(handler) = &handlers.on_transition else {
        return;
    };
    let (committed, commit_effects) =
        select_transition(spec.select_context(), SelectEvent::CommitFreeform);
    let (context, close_effects) = if committed.open {
        select_transition(committed, SelectEvent::Close)
    } else {
        (committed, Vec::new())
    };
    let mut effects = commit_effects;
    effects.extend(close_effects);
    handler(SelectTransitionResult {
        context,
        effects,
        search_selection: None,
    });
}

fn report_search_edit(
    spec: &SelectSpec,
    handlers: &SelectHandlers,
    current: &str,
    selection: (usize, usize),
    outcome: poodle_headless::text_input::EditOutcome,
) {
    let next_selection = (outcome.state.anchor, outcome.state.head);
    if let Some(next) = outcome.value {
        if next != current {
            emit_select_with_selection(
                spec,
                handlers,
                SelectEvent::Query { query: next },
                Some(next_selection),
            );
            return;
        }
    }
    if next_selection != selection {
        emit_search_selection(spec, handlers, next_selection);
    }
}

fn emit_nav(spec: &SelectSpec, handlers: &SelectHandlers, key: NodeKey) {
    match key {
        NodeKey::ArrowUp => emit_select(spec, handlers, SelectEvent::HighlightPrev),
        NodeKey::ArrowDown => emit_select(spec, handlers, SelectEvent::HighlightNext),
        NodeKey::Home => emit_select(spec, handlers, SelectEvent::HighlightFirst),
        NodeKey::End => emit_select(spec, handlers, SelectEvent::HighlightLast),
        _ => {}
    }
}

fn wire_dismiss(node: &mut Node, spec: &SelectSpec, handlers: &SelectHandlers) {
    let layer = select_layer_id(&handlers.instance_scope);
    node.interaction.dismiss_layer = Some(layer);
    if !handlers.has_handler() {
        return;
    }
    let spec = spec.clone();
    let handlers = handlers.clone();
    let refuse_outside = !spec.dismiss_on_outside_interact;
    node.interaction.on_dismiss = Some(Arc::new(move |reason| {
        if reason == DismissReason::Outside && refuse_outside {
            return;
        }
        emit_select(&spec, &handlers, SelectEvent::Close);
    }));
}

#[derive(Clone, Copy)]
enum KeyTarget {
    Trigger { focus_search: bool },
    Search,
}

fn wire_open_keys(
    node: &mut Node,
    spec: &SelectSpec,
    handlers: &SelectHandlers,
    target: KeyTarget,
) {
    if spec.is_disabled || !handlers.has_handler() {
        return;
    }
    let focus_search = matches!(target, KeyTarget::Trigger { focus_search: true });
    let spec_keys = spec.clone();
    let handlers_keys = handlers.clone();
    let search_id = select_search_focus_id(&handlers.instance_scope);
    node.interaction.on_key = Some(Arc::new(move |key, _mods| match key {
        NodeKey::ArrowUp | NodeKey::ArrowDown => {
            emit_nav(&spec_keys, &handlers_keys, key);
            focus_search.then(|| search_id.clone())
        }
        NodeKey::Home | NodeKey::End => {
            emit_nav(&spec_keys, &handlers_keys, key);
            (focus_search && spec_keys.current_open()).then(|| search_id.clone())
        }
        _ => None,
    }));
    let spec_submit = spec.clone();
    let handlers_submit = handlers.clone();
    node.interaction.on_submit = Some(Arc::new(move || match target {
        KeyTarget::Trigger { .. } => {
            emit_intent(&handlers_submit, SelectIntent::TriggerSubmit);
            let event = if spec_submit.current_open() {
                SelectEvent::CommitHighlighted
            } else {
                SelectEvent::Toggle
            };
            emit_select_with_selection(&spec_submit, &handlers_submit, event, None);
        }
        KeyTarget::Search => {
            emit_intent(&handlers_submit, SelectIntent::CommitHighlighted);
            if spec_submit.current_open() {
                emit_select_with_selection(
                    &spec_submit,
                    &handlers_submit,
                    SelectEvent::CommitHighlighted,
                    None,
                );
            }
        }
    }));
    if spec.searchable {
        let spec_blur = spec.clone();
        let handlers_blur = handlers.clone();
        node.interaction.on_focus_change = Some(Arc::new(move |focused| {
            if focused {
                return;
            }
            if spec_blur.current_open() {
                emit_blur(&spec_blur, &handlers_blur);
            } else {
                emit_intent(&handlers_blur, SelectIntent::Blur);
            }
        }));
    }
}

pub fn select(spec: &SelectSpec, ctx: &RenderContext<'_>, handlers: &SelectHandlers) -> Node {
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    // Axis-faithful metrics (g12.019 recipe correction): the axis-layered
    // token plus the per-size offset — the old GPUI tier's form, matching
    // Svelte's `--poodle-select-control-height` / inline-padding CSS vars —
    // not the fixed per-size tables (`control_height_rem` /
    // `control_space_x_rem`), which ignore the theme's density/control-size
    // layering. At base tokens (without axes) md/default
    // reproduces the old fixed values; under a preview axis the select now
    // follows the axis like Svelte does.
    let height = ctx.theme().resolve_space("size.control.height")
        + rem_to_px(size_height_offset_rem(effective_size));
    let font_size = rem_to_px(size_font_rem(effective_size));
    // Match the density adjustment on --poodle-select-inline-padding.
    let density_adjustment = match ctx.resolve_density(spec.density) {
        ControlDensity::Compact => -0.125,
        ControlDensity::Default => 0.0,
        ControlDensity::Comfortable => 0.125,
    };
    let pad_x = ctx.theme().resolve_space("space.control.x")
        + rem_to_px(size_padding_x_offset_rem(effective_size) + density_adjustment);
    // The indicator is always the sm icon token (the old GPUI tier's
    // `IconSize::Sm`), not a per-control-size ladder stop.
    let icon_size = ctx.theme().resolve_space("size.icon.sm");
    let item_gap = ctx.theme().resolve_space("space.inline.sm");

    let surface = ctx.theme().resolve_color("color.background.surface");
    let border_default = ctx.theme().resolve_color("color.border.default");
    let radius = ctx.theme().resolve_radius("radius.control");
    let surface_radius = ctx.theme().resolve_radius("radius.surface");
    let text_primary = ctx.theme().resolve_color("color.text.primary");
    let text_secondary = ctx.theme().resolve_color("color.text.secondary");
    // Svelte paints the placeholder in text-secondary
    // (`select.css`: `--poodle-recipe-select-placeholder-control-text` falls
    // back to `--poodle-color-text-secondary`). `color.text.placeholder` is
    // not a token — no provider resolves it (it fell back to black).
    let text_placeholder = text_secondary;
    let icon_muted = ctx.theme().resolve_color("color.icon.muted");
    let panel_fill = ctx.theme().resolve_color(spec.overlay_fill_token());

    // Trigger appearance follows the shared Select recipe defaults:
    // surface/border at reduced alpha over the page, not the full-strength
    // tokens.
    let fill = with_alpha(surface, surface.3 * 0.82);
    let base_border = with_alpha(border_default, border_default.3 * 0.72);

    let validation_border = match spec.validation_state {
        ValidationState::Invalid => Some(ctx.theme().resolve_color("color.status.danger")),
        ValidationState::Valid => Some(ctx.theme().resolve_color("color.status.success")),
        ValidationState::Pending => Some(ctx.theme().resolve_color("color.accent.line")),
        ValidationState::None => None,
    };
    let border_color = validation_border.unwrap_or(base_border);

    // Hover: border toward full strength (validation colour holds when set),
    // background slightly more opaque. Same recipe as the old GPUI tier.
    let hover_border =
        validation_border.unwrap_or_else(|| with_alpha(border_default, border_default.3 * 0.92));
    let hover_fill = with_alpha(surface, surface.3 * 0.88);

    let display_text = spec
        .trigger_text()
        .map(str::to_string)
        .or_else(|| spec.placeholder.clone())
        .unwrap_or_else(|| "Select…".to_string());
    // Placeholder styling keys on having no VALUE (Svelte:
    // `data-placeholder = !hasSelection`), not on the trigger text —
    // `trigger_text()` itself falls back to the placeholder string.
    let display_color = if spec.has_selection() {
        text_primary
    } else {
        text_placeholder
    };

    let show_clear = spec.clearable && spec.has_selection() && !spec.is_disabled;

    let trigger = build_trigger(
        spec,
        &display_text,
        display_color,
        icon_muted,
        text_secondary,
        font_size,
        icon_size,
        pad_x,
        height,
        item_gap,
        fill,
        border_color,
        radius,
        hover_border,
        hover_fill,
        show_clear,
        spec.is_disabled,
        ctx,
        handlers,
    );

    // The old GPUI tier wraps the select in a `min_w(size.select.minWidth)`
    // container in both states; carry that floor on the returned root.
    let root_min_width = ctx.theme().resolve_space("size.select.minWidth");

    if !spec.current_open() || spec.is_disabled {
        let mut trigger = trigger;
        trigger.style.min_width = Some(root_min_width);
        return trigger;
    }

    let panel_top = height + ctx.theme().resolve_space("space.stack.sm");

    let mut panel = build_panel(
        spec,
        ctx,
        effective_size,
        font_size,
        icon_size,
        pad_x,
        height,
        item_gap,
        panel_top,
        panel_fill,
        border_color,
        surface_radius,
        text_primary,
        text_secondary,
        text_placeholder,
        icon_muted,
        handlers,
    );

    // Contract `dismissOnOutsideInteract` (default `true`): a *refusal* flag —
    // native overlays dismiss on outside interact by default. The refusal rides
    // the surface's interaction as an inert activation: a host implementing
    // outside-dismissal must not dismiss a panel carrying this marker (see
    // menu.rs for the full contract note).
    if !spec.dismiss_on_outside_interact {
        panel.interaction.on_activate = Some(Arc::new(|| {}));
    }

    let mut root = Node::container().child(trigger).child(panel);
    root.style.descriptor.layout.direction = LayoutDirection::Column;
    root.style.min_width = Some(root_min_width);
    root.position = NodePosition::Relative;
    if let Some(label) = spec.aria_label.as_deref() {
        root.a11y.label = Some(label.to_string());
    }
    root
}

#[expect(
    clippy::too_many_arguments,
    reason = "trigger rendering keeps resolved state and token metrics explicit"
)]
fn build_trigger(
    spec: &SelectSpec,
    display_text: &str,
    display_color: ColorValue,
    icon_muted: ColorValue,
    text_secondary: ColorValue,
    font_size: f32,
    icon_size: f32,
    pad_x: f32,
    height: f32,
    item_gap: f32,
    fill: ColorValue,
    border_color: ColorValue,
    radius: f32,
    hover_border: ColorValue,
    hover_fill: ColorValue,
    show_clear: bool,
    is_disabled: bool,
    ctx: &RenderContext<'_>,
    handlers: &SelectHandlers,
) -> Node {
    let mut el = Node::container();
    {
        let s = &mut el.style;
        s.fill_width = true; // contract: trigger width 100%
        s.descriptor.background = Some(fill);
        s.descriptor.border.width = 1.0;
        s.descriptor.border.color = border_color;
        s.descriptor.corner_radii = poodle_node::StyleDescriptor::default().corner_radii;
        s.descriptor.corner_radii.top_left = radius;
        s.descriptor.corner_radii.top_right = radius;
        s.descriptor.corner_radii.bottom_right = radius;
        s.descriptor.corner_radii.bottom_left = radius;
        s.descriptor.layout.height = LayoutSizing::Fixed(height);
        s.descriptor.layout.spacing.padding.left = pad_x;
        s.descriptor.layout.spacing.padding.right = pad_x;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.spacing.gap = item_gap;
        s.descriptor.cursor = CursorHint::Pointer;
        s.hover = Some(StylePatch {
            background: Some(hover_fill),
            border_color: Some(hover_border),
            text_color: None,
            opacity: None,
        });
    }
    let open = spec.current_open() && !is_disabled;
    let searchable_editor = spec.searchable && open;
    stamp_identity(&mut el, select_trigger_focus_id(&handlers.instance_scope));
    if let Some(label) = spec.aria_label.as_deref() {
        el.a11y.label = Some(label.to_string());
    }
    el.a11y.role = Some(if spec.searchable {
        NodeRole::ComboBox
    } else {
        NodeRole::Button
    });
    el.a11y.expanded = Some(open);
    el.a11y.controls = Some(select_part_id(&handlers.instance_scope, "listbox"));
    el.interaction.focusable = !is_disabled && !searchable_editor;
    if el.interaction.focusable {
        el.style.focus_ring = Some(standard_focus_ring(ctx));
    }
    if open {
        wire_dismiss(&mut el, spec, handlers);
    }
    if !searchable_editor {
        wire_open_keys(
            &mut el,
            spec,
            handlers,
            KeyTarget::Trigger {
                focus_search: spec.searchable,
            },
        );
    }

    if !is_disabled && handlers.has_handler() {
        let spec = spec.clone();
        let handlers = handlers.clone();
        el.interaction.on_activate = Some(Arc::new(move || {
            emit_select(&spec, &handlers, SelectEvent::Toggle);
        }));
    }

    let mut label = Node::text(display_text);
    label.style.descriptor.text_color = Some(display_color);
    label.style.text_size = Some(font_size);
    label.style.descriptor.layout.width = LayoutSizing::Grow;
    label.style.text_ellipsis = true;
    el = el.child(label);

    // Clear pill — its own handler always: it sits inside the trigger and an
    // unwired clear would bubble to toggle, opening the panel it was clearing.
    if show_clear {
        let radius_pill = ctx.theme().resolve_radius("radius.pill");
        let clear_pill = with_alpha(text_secondary, 0.18);
        let mut clear = Node::container();
        {
            let s = &mut clear.style;
            s.descriptor.background = Some(clear_pill);
            s.descriptor.corner_radii.top_left = radius_pill;
            s.descriptor.corner_radii.top_right = radius_pill;
            s.descriptor.corner_radii.bottom_right = radius_pill;
            s.descriptor.corner_radii.bottom_left = radius_pill;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
            s.descriptor.cursor = CursorHint::Pointer;
        }
        let mut x = Node::icon("x", icon_size);
        x.style.descriptor.text_color = Some(text_secondary);
        clear = clear.child(x);

        stamp_identity(
            &mut clear,
            select_part_id(&handlers.instance_scope, "clear"),
        );
        clear.interaction.on_activate = Some(if handlers.has_handler() {
            let spec = spec.clone();
            let handlers = handlers.clone();
            Arc::new(move || emit_select(&spec, &handlers, SelectEvent::Clear))
        } else {
            Arc::new(|| {})
        });

        el = el.child(clear);
    }

    let mut chevron = Node::icon("chevron-down", icon_size);
    chevron.style.descriptor.text_color = Some(icon_muted);
    el = el.child(chevron);

    if is_disabled {
        el.style.descriptor.opacity = ctx.theme().resolve_opacity("state.opacity.disabled");
        el.interaction.disabled = true;
    }

    el
}

#[expect(
    clippy::too_many_arguments,
    reason = "panel rendering keeps resolved state and token metrics explicit"
)]
fn build_panel(
    spec: &SelectSpec,
    ctx: &RenderContext<'_>,
    effective_size: poodle_specs::ControlSize,
    font_size: f32,
    icon_size: f32,
    pad_x: f32,
    row_height: f32,
    item_gap: f32,
    panel_top: f32,
    panel_fill: ColorValue,
    border_color: ColorValue,
    surface_radius: f32,
    text_primary: ColorValue,
    text_secondary: ColorValue,
    text_placeholder: ColorValue,
    icon_muted: ColorValue,
    handlers: &SelectHandlers,
) -> Node {
    let panel_py = rem_to_px(0.25);
    let token_min_width = ctx.theme().resolve_space("size.select.minWidth");
    let min_width = spec
        .menu_min_width
        .as_deref()
        .map(parse_css_length_to_px)
        .filter(|w| *w > 0.0)
        .unwrap_or(token_min_width);
    let max_height = ctx.theme().resolve_space("size.menu.maxHeight");
    let current_value = spec.current_value();
    let visible_values: Vec<String> = select_visible_options(&spec.select_context())
        .into_iter()
        .map(|option| option.value.clone())
        .collect();
    let filtered: Vec<&poodle_specs::ChoiceOption> = spec
        .options
        .iter()
        .filter(|opt| visible_values.iter().any(|value| value == &opt.value))
        .collect();
    let header_py = rem_to_px(0.25);
    let header_font = rem_to_px(size_font_rem(resolve_supporting_visual_size(
        effective_size,
    )));
    let content_height = estimated_panel_content_height(
        spec,
        &filtered,
        panel_py,
        row_height,
        header_py,
        header_font,
        font_size,
    );

    let mut panel = Node::container();
    {
        let s = &mut panel.style;
        // Token-accurate `elevation.overlay` (single layer, spread 0 — the
        // shared mapping both backends implement).
        s.descriptor.shadow = Some(poodle_tokens::typed::semantic::ELEVATION_OVERLAY);
        s.descriptor.background = Some(panel_fill);
        s.descriptor.border.width = 1.0;
        s.descriptor.border.color = border_color;
        s.descriptor.corner_radii.top_left = surface_radius;
        s.descriptor.corner_radii.top_right = surface_radius;
        s.descriptor.corner_radii.bottom_right = surface_radius;
        s.descriptor.corner_radii.bottom_left = surface_radius;
        s.min_width = Some(min_width);
        s.max_height = Some(max_height);
        // Taffy Hidden/Scroll on an auto-height overlay zeroes content unless
        // max_height binds. Short menus stay Visible and content-sized; long
        // menus set Scroll so the cap binds, matching the web listbox.
        if max_height > 0.0 && content_height > max_height {
            s.descriptor.layout.overflow_y = LayoutOverflow::Scroll;
        }
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.descriptor.layout.spacing.padding.top = panel_py;
        s.descriptor.layout.spacing.padding.bottom = panel_py;
        s.overlay = true;
    }
    panel.position = NodePosition::Absolute {
        top: Some(panel_top),
        left: Some(0.0),
        right: None,
        bottom: None,
    };
    panel.a11y.role = Some(NodeRole::ListBox);
    if let Some(label) = spec.aria_label.as_deref() {
        panel.a11y.label = Some(label.to_string());
    }
    stamp_identity(
        &mut panel,
        select_part_id(&handlers.instance_scope, "listbox"),
    );
    panel.interaction.dismiss_layer = Some(select_layer_id(&handlers.instance_scope));

    if spec.shows_search_input() {
        panel = panel.child(build_search_row(
            spec,
            ctx,
            text_primary,
            text_placeholder,
            font_size,
            icon_size,
            pad_x,
            row_height,
            item_gap,
            icon_muted,
            handlers,
        ));
    }

    let accent = ctx.theme().resolve_color("color.accent.base");
    let highlight_fill = with_alpha(accent, 0.14);

    if filtered.is_empty() {
        let mut empty = Node::text(&spec.empty_message);
        {
            let s = &mut empty.style;
            s.descriptor.text_color = Some(text_secondary);
            s.text_size = Some(font_size);
            s.descriptor.layout.spacing.padding.left = pad_x;
            s.descriptor.layout.spacing.padding.right = pad_x;
            s.descriptor.layout.spacing.padding.top = rem_to_px(0.5);
            s.descriptor.layout.spacing.padding.bottom = rem_to_px(0.5);
        }
        panel = panel.child(empty);
    } else {
        let mut seen_groups: Vec<Option<String>> = Vec::new();
        for opt in &filtered {
            let key = opt.group.clone();
            if !seen_groups.contains(&key) {
                seen_groups.push(key);
            }
        }

        for group_key in &seen_groups {
            if let Some(ref name) = group_key {
                let mut header_label = Node::text(name.as_str());
                {
                    let s = &mut header_label.style;
                    s.descriptor.text_color = Some(text_secondary);
                    s.text_size = Some(header_font);
                    s.text_weight = Some(600);
                }
                let mut header = Node::container().child(header_label);
                {
                    let s = &mut header.style;
                    s.descriptor.layout.spacing.padding.left = pad_x;
                    s.descriptor.layout.spacing.padding.right = pad_x;
                    s.descriptor.layout.spacing.padding.top = header_py;
                    s.descriptor.layout.spacing.padding.bottom = header_py;
                }
                stamp_identity(
                    &mut header,
                    select_part_id(&handlers.instance_scope, &format!("group-{name}")),
                );
                header.a11y.role = Some(NodeRole::Group);
                header.a11y.label = Some(name.clone());
                header.interaction.dismiss_layer = Some(select_layer_id(&handlers.instance_scope));
                panel = panel.child(header);
            }

            for opt in filtered.iter().filter(|o| &o.group == group_key) {
                let is_selected = current_value
                    .map(|v| v == opt.value.as_str())
                    .unwrap_or(false);
                let is_highlighted = spec.highlighted_value.as_deref() == Some(opt.value.as_str());

                let label_color = if opt.is_disabled {
                    text_secondary
                } else {
                    text_primary
                };

                let mut row = Node::container();
                {
                    let s = &mut row.style;
                    s.descriptor.layout.direction = LayoutDirection::Row;
                    s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
                    s.descriptor.layout.spacing.gap = item_gap;
                    s.descriptor.layout.spacing.padding.left = pad_x;
                    s.descriptor.layout.spacing.padding.right = pad_x;
                    s.flex_shrink_zero = true;
                    s.fill_width = true;
                    s.descriptor.cursor = CursorHint::Pointer;
                    if is_highlighted {
                        s.descriptor.background = Some(highlight_fill);
                    } else if !opt.is_disabled {
                        s.hover = Some(StylePatch {
                            background: Some(highlight_fill),
                            border_color: None,
                            text_color: None,
                            opacity: None,
                        });
                    }
                }
                stamp_identity(
                    &mut row,
                    select_option_id(&handlers.instance_scope, &opt.value),
                );
                // Pointer targets, not sequential or programmatic tab stops.
                // Making them focusable steals trigger/editor focus on press
                // and the open-state blur handler closes before commit.
                row.interaction.dismiss_layer = Some(select_layer_id(&handlers.instance_scope));
                row.a11y.role = Some(NodeRole::ListBoxOption);
                row.a11y.label = Some(opt.label.clone());
                row.a11y.selected = Some(is_selected);

                // Rows with a description are taller; plain rows keep the
                // fixed control row height.
                if opt.description.is_none() {
                    row.style.descriptor.layout.height = LayoutSizing::Fixed(row_height);
                }

                if let Some(ref description) = opt.description {
                    let mut stack = Node::container();
                    stack.style.descriptor.layout.direction = LayoutDirection::Column;
                    stack.style.descriptor.layout.width = LayoutSizing::Grow;

                    let mut l = Node::text(opt.label.as_str());
                    l.style.descriptor.text_color = Some(label_color);
                    l.style.text_size = Some(font_size);
                    l.style.text_ellipsis = true;
                    stack = stack.child(l);

                    let mut d = Node::text(description.as_str());
                    d.style.descriptor.text_color = Some(text_secondary);
                    d.style.text_size = Some(rem_to_px(0.6875));
                    stack = stack.child(d);

                    row = row.child(stack);
                } else {
                    let mut l = Node::text(opt.label.as_str());
                    l.style.descriptor.text_color = Some(label_color);
                    l.style.text_size = Some(font_size);
                    l.style.descriptor.layout.width = LayoutSizing::Grow;
                    l.style.text_ellipsis = true;
                    row = row.child(l);
                }

                if is_selected {
                    let mut check = Node::icon("check", icon_size);
                    check.style.descriptor.text_color = Some(icon_muted);
                    row = row.child(check);
                }

                if opt.is_disabled {
                    row.style.descriptor.opacity =
                        ctx.theme().resolve_opacity("state.opacity.disabled");
                    row.interaction.disabled = true;
                }

                if !opt.is_disabled && handlers.has_handler() {
                    let spec = spec.clone();
                    let handlers = handlers.clone();
                    let value = opt.value.clone();
                    let commit: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
                        emit_select(
                            &spec,
                            &handlers,
                            SelectEvent::CommitOption {
                                value: value.clone(),
                            },
                        );
                    });
                    row.interaction.on_activate = Some(commit);
                }

                panel = panel.child(row);
            }
        }
    }

    panel
}

#[expect(
    clippy::too_many_arguments,
    reason = "search row keeps compact-editor metrics explicit"
)]
fn build_search_row(
    spec: &SelectSpec,
    ctx: &RenderContext<'_>,
    text_primary: ColorValue,
    text_placeholder: ColorValue,
    font_size: f32,
    icon_size: f32,
    pad_x: f32,
    row_height: f32,
    item_gap: f32,
    icon_muted: ColorValue,
    handlers: &SelectHandlers,
) -> Node {
    let query = spec.search_query.clone().unwrap_or_default();
    let showing_placeholder = query.is_empty();
    let display = if showing_placeholder {
        "Search…".to_string()
    } else {
        query.clone()
    };
    let (selection_start, selection_end) = spec.search_selection();
    let search_id = select_search_focus_id(&handlers.instance_scope);
    let value_id = format!("{search_id}-value");
    let selection_fill = ctx.theme().resolve_color("color.accent.base");

    let mut search_row = Node::container();
    {
        let s = &mut search_row.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.spacing.gap = item_gap;
        s.descriptor.layout.spacing.padding.left = pad_x;
        s.descriptor.layout.spacing.padding.right = pad_x;
        s.descriptor.layout.height = LayoutSizing::Fixed(row_height);
        s.descriptor.cursor = CursorHint::Text;
        s.fill_width = true;
        s.flex_shrink_zero = true;
    }
    stamp_identity(&mut search_row, search_id.clone());
    search_row.interaction.dismiss_layer = Some(select_layer_id(&handlers.instance_scope));

    let mut glass = Node::icon("search", icon_size);
    glass.style.descriptor.text_color = Some(icon_muted);
    search_row = search_row.child(glass);

    let mut value = Node::text(display);
    value.id = Some(value_id);
    {
        let s = &mut value.style;
        s.descriptor.text_color = Some(if showing_placeholder {
            text_placeholder
        } else {
            text_primary
        });
        s.text_size = Some(font_size);
        s.descriptor.layout.width = LayoutSizing::Grow;
        s.text_ellipsis = true;
        s.no_wrap = true;
        s.min_width = Some(0.0);
    }

    if !spec.is_disabled {
        value = value.with_caret(
            (selection_start, selection_end),
            text_primary,
            with_alpha(selection_fill, selection_fill.3 * 0.30),
        );
        if let Some(caret) = &mut value.caret {
            caret.showing_placeholder = showing_placeholder;
        }
        search_row.caret = value.caret;
    }
    search_row = search_row.child(value);

    if spec.is_disabled {
        search_row.interaction.disabled = true;
        return search_row;
    }

    search_row.interaction.focusable = true;
    search_row.style.focus_ring = Some(standard_focus_ring(ctx));
    wire_open_keys(&mut search_row, spec, handlers, KeyTarget::Search);

    if handlers.has_handler() {
        let current = query.clone();
        let selection = (selection_start, selection_end);
        let spec_select = spec.clone();
        let handlers_select = handlers.clone();
        let select_handler: Arc<
            dyn Fn(usize, usize, poodle_node::SelectGranularity) + Send + Sync,
        > = Arc::new(move |start, end, granularity| {
            emit_intent(
                &handlers_select,
                SelectIntent::SelectRange {
                    start,
                    end,
                    granularity,
                },
            );
            if handlers_select.on_transition.is_some() {
                let (start, end) = match granularity {
                    poodle_node::SelectGranularity::Character => (start, end),
                    poodle_node::SelectGranularity::Word => {
                        let (a, _) = poodle_headless::text_input::word_range_at(&current, start);
                        let (_, b) = poodle_headless::text_input::word_range_at(&current, end);
                        (a, b)
                    }
                    poodle_node::SelectGranularity::Line => (0, current.chars().count()),
                };
                if (start, end) != selection {
                    emit_search_selection(&spec_select, &handlers_select, (start, end));
                }
            }
        });
        if let Some(value) = search_row.children.last_mut() {
            value.interaction.on_select_range = Some(Arc::clone(&select_handler));
        }
        search_row.interaction.on_select_range = Some(select_handler);

        let spec_edit = spec.clone();
        let handlers_edit = handlers.clone();
        let current = query.clone();
        search_row.interaction.on_edit_key = Some(Arc::new(move |key, mods| {
            if matches!(key, "up" | "down" | "home" | "end") {
                return;
            }
            emit_intent(
                &handlers_edit,
                SelectIntent::EditKey {
                    key: key.to_string(),
                    shift: mods.shift,
                    accel: mods.accel,
                },
            );
            if handlers_edit.on_transition.is_some() {
                let Some(outcome) = poodle_headless::text_input::edit_transition(
                    &current,
                    poodle_headless::text_input::EditState {
                        anchor: selection_start,
                        head: selection_end,
                    },
                    key,
                    poodle_headless::text_input::EditModifiers {
                        shift: mods.shift,
                        accel: mods.accel,
                    },
                    None,
                ) else {
                    return;
                };
                report_search_edit(&spec_edit, &handlers_edit, &current, selection, outcome);
            }
        }));
        let spec_insert = spec.clone();
        let handlers_insert = handlers.clone();
        let current = query.clone();
        search_row.interaction.on_edit_insert = Some(Arc::new(move |inserted: &str| {
            emit_intent(
                &handlers_insert,
                SelectIntent::EditInsert {
                    text: inserted.to_string(),
                },
            );
            if handlers_insert.on_transition.is_some() {
                let outcome = poodle_headless::text_input::insert_transition(
                    &current,
                    poodle_headless::text_input::EditState {
                        anchor: selection_start,
                        head: selection_end,
                    },
                    inserted,
                    None,
                );
                report_search_edit(&spec_insert, &handlers_insert, &current, selection, outcome);
            }
        }));
        let spec_replace = spec.clone();
        let handlers_replace = handlers.clone();
        search_row.interaction.on_text_change = Some(Arc::new(move |next: &str| {
            emit_intent(
                &handlers_replace,
                SelectIntent::ReplaceQuery {
                    query: next.to_string(),
                },
            );
            if handlers_replace.on_transition.is_some() {
                let len = next.chars().count();
                emit_select_with_selection(
                    &spec_replace,
                    &handlers_replace,
                    SelectEvent::Query {
                        query: next.to_string(),
                    },
                    Some((len, len)),
                );
            }
        }));
    }

    search_row
}

fn estimated_panel_content_height(
    spec: &SelectSpec,
    filtered: &[&poodle_specs::ChoiceOption],
    panel_py: f32,
    row_height: f32,
    header_py: f32,
    header_font: f32,
    font_size: f32,
) -> f32 {
    let mut height = panel_py * 2.0;
    if spec.shows_search_input() {
        height += row_height;
    }
    if filtered.is_empty() {
        return height + rem_to_px(0.5) * 2.0 + font_size;
    }
    let mut seen_groups: Vec<Option<&str>> = Vec::new();
    for option in filtered {
        let key = option.group.as_deref();
        if !seen_groups.contains(&key) {
            seen_groups.push(key);
            if key.is_some() {
                height += header_py * 2.0 + header_font;
            }
        }
        height += row_height;
    }
    height
}

/// Parse a CSS length ("12rem", "200px") to logical pixels; 0.0 on failure.
fn parse_css_length_to_px(value: &str) -> f32 {
    let trimmed = value.trim();
    if let Some(num) = trimmed.strip_suffix("rem") {
        num.trim().parse::<f32>().map(rem_to_px).unwrap_or(0.0)
    } else if let Some(num) = trimmed.strip_suffix("px") {
        num.trim().parse::<f32>().unwrap_or(0.0)
    } else {
        trimmed.parse::<f32>().unwrap_or(0.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::test_theme as theme;
    use poodle_specs::ChoiceOption;

    fn fruit_options() -> Vec<ChoiceOption> {
        vec![
            ChoiceOption::new("apple", "Apple"),
            ChoiceOption::new("banana", "Banana"),
            ChoiceOption::new("cherry", "Cherry"),
        ]
    }

    #[test]
    fn closed_trigger_shows_placeholder_and_chevron_only() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = SelectSpec::new(fruit_options()).with_placeholder("Choose a fruit");
        let node = select(&spec, &ctx, &SelectHandlers::new("test"));
        assert!(node.has_text("Choose a fruit"), "{:?}", node.texts());
        assert!(node.has_text("chevron-down"), "{:?}", node.texts());
        assert!(!node.has_text("Apple"), "options leaked when closed");
    }

    #[test]
    fn trigger_metrics_follow_the_axis_faithful_recipe() {
        // height = size.control.height token (36px at base) + per-size offset
        let cases = [
            (poodle_specs::ControlSize::Xs, 28.0),
            (poodle_specs::ControlSize::Sm, 30.0),
            (poodle_specs::ControlSize::Md, 36.0),
            (poodle_specs::ControlSize::Lg, 42.0),
            (poodle_specs::ControlSize::Xl, 44.0),
        ];
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        for (size, expected) in cases {
            let spec = SelectSpec::new(fruit_options()).with_size(size);
            let node = select(&spec, &ctx, &SelectHandlers::new("test"));
            match node.style.descriptor.layout.height {
                LayoutSizing::Fixed(h) => {
                    assert_eq!(h, expected, "height for {size:?}");
                }
                ref other => panic!("expected fixed height, got {other:?}"),
            }
        }
        // The placeholder paints in text.secondary (Svelte's recipe), not the
        // nonexistent `color.text.placeholder` token.
        let secondary =
            poodle_adapter::ThemeProvider::resolve_color(&theme, "color.text.secondary");
        let spec = SelectSpec::new(fruit_options()).with_placeholder("Choose a fruit");
        let node = select(&spec, &ctx, &SelectHandlers::new("test"));
        let label = node
            .find(
                &|n| matches!(&n.kind, poodle_node::NodeKind::Text { content } if content == "Choose a fruit"),
            )
            .expect("placeholder label");
        assert_eq!(label.style.descriptor.text_color, Some(secondary));
    }

    #[test]
    fn open_renders_options_in_an_absolute_overlay_listbox() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = SelectSpec::new(fruit_options()).with_open(true);
        let node = select(&spec, &ctx, &SelectHandlers::new("test"));
        assert!(node.has_text("Apple") && node.has_text("Banana") && node.has_text("Cherry"));

        let panel = node
            .find(&|n| n.style.overlay)
            .expect("an overlay panel exists");
        assert!(matches!(
            panel.position,
            NodePosition::Absolute { top: Some(t), left: Some(0.0), .. } if t > 0.0
        ));
        assert_eq!(panel.a11y.role, Some(NodeRole::ListBox));
        assert_eq!(
            panel.style.descriptor.layout.overflow_y,
            LayoutOverflow::Visible,
            "short menus stay content-sized"
        );
        assert!(matches!(node.position, NodePosition::Relative));
    }

    #[test]
    fn a_committed_empty_option_shows_itself_not_the_default() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let mut options = fruit_options();
        options.insert(0, ChoiceOption::new("", "No fruit"));
        let spec = SelectSpec::new(options)
            .with_default_value("apple")
            .with_clearable(true)
            .with_open(true);
        let (context, _) = select_transition(
            spec.select_context(),
            SelectEvent::CommitOption {
                value: String::new(),
            },
        );
        let node = select(
            &spec.applying_context(&context),
            &ctx,
            &SelectHandlers::new("empty"),
        );
        assert!(node.has_text("No fruit") && !node.has_text("Apple"));
        assert!(
            node.find(&|n| n.runtime_id.as_deref() == Some("select:empty:clear"))
                .is_none(),
            "there is nothing to clear"
        );
        let label = node
            .find(
                &|n| matches!(&n.kind, poodle_node::NodeKind::Text { content } if content == "No fruit"),
            )
            .expect("trigger label");
        assert_eq!(
            label.style.descriptor.text_color,
            Some(poodle_adapter::ThemeProvider::resolve_color(
                &theme,
                "color.text.secondary"
            ))
        );
    }

    #[test]
    fn a_long_open_panel_declares_scroll_overflow() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let options = (0..20)
            .map(|index| ChoiceOption::new(format!("o{index}"), format!("Option {index}")))
            .collect();
        let spec = SelectSpec::new(options).with_open(true);
        let node = select(&spec, &ctx, &SelectHandlers::new("long"));
        let panel = node
            .find(&|n| n.style.overlay)
            .expect("an overlay panel exists");
        assert_eq!(
            panel.style.descriptor.layout.overflow_y,
            LayoutOverflow::Scroll
        );
        assert!(panel.style.max_height.is_some());
    }

    #[test]
    fn choosing_an_option_reports_its_value_through_the_node_handler() {
        use std::sync::Mutex;
        let seen: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        let handlers = SelectHandlers::new("pick").on_transition(Arc::new(move |result| {
            for effect in &result.effects {
                if let SelectEffect::ValueChanged { value } = effect {
                    sink.lock().unwrap().push(value.clone());
                }
            }
        }));
        let spec = SelectSpec::new(fruit_options()).with_open(true);
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = select(&spec, &ctx, &handlers);

        let banana_row = node
            .find(&|n| {
                n.a11y.label.as_deref() == Some("Banana") && n.interaction.on_activate.is_some()
            })
            .expect("banana row is activatable");
        (banana_row.interaction.on_activate.as_ref().unwrap())();
        assert_eq!(seen.lock().unwrap().as_slice(), ["banana"]);
    }

    #[test]
    fn a_disabled_select_has_no_activation() {
        let handlers = SelectHandlers::new("disabled").on_transition(Arc::new(|_| {}));
        let spec = SelectSpec {
            is_disabled: true,
            ..SelectSpec::new(fruit_options())
        };
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = select(&spec, &ctx, &handlers);
        assert!(node.interaction.on_activate.is_none());
        assert!(node.interaction.disabled);
        let open_disabled = SelectSpec {
            is_disabled: true,
            ..SelectSpec::new(fruit_options()).with_open(true)
        };
        let node = select(&open_disabled, &ctx, &handlers);
        assert!(node.interaction.disabled);
        assert!(node
            .find(&|n| n.runtime_id.as_deref() == Some("select:disabled:listbox"))
            .is_none());
    }

    #[test]
    fn search_filters_and_empty_query_shows_message() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_search_query("ban")
            .with_open(true);
        let node = select(&spec, &ctx, &SelectHandlers::new("test"));
        assert!(node.has_text("Banana") && !node.has_text("Apple"));

        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_search_query("zzz")
            .with_empty_message("No matches")
            .with_open(true);
        let node = select(&spec, &ctx, &SelectHandlers::new("test"));
        assert!(node.has_text("No matches"));
    }

    #[test]
    fn outside_interact_refusal_marks_the_open_panel() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        // Web default `true` + open: the panel carries no refusal marker.
        let spec = SelectSpec::new(fruit_options()).with_open(true);
        let node = select(&spec, &ctx, &SelectHandlers::new("test"));
        let panel = node
            .find(&|n| n.a11y.role == Some(poodle_node::NodeRole::ListBox))
            .expect("open panel");
        assert!(panel.interaction.on_activate.is_none());

        // Refusal: the open panel carries the inert activation marker a host
        // keys outside-dismissal on.
        let refusing = spec.with_dismiss_on_outside_interact(false);
        let node = select(&refusing, &ctx, &SelectHandlers::new("test"));
        let panel = node
            .find(&|n| n.a11y.role == Some(poodle_node::NodeRole::ListBox))
            .expect("open panel");
        assert!(panel.interaction.on_activate.is_some());
    }

    #[test]
    fn instance_scopes_do_not_collide() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = SelectSpec::new(fruit_options())
            .with_open(true)
            .with_clearable(true)
            .with_value("apple");
        let left = select(&spec, &ctx, &SelectHandlers::new("one"));
        let right = select(&spec, &ctx, &SelectHandlers::new("two"));
        assert_eq!(
            left.find(&|n| n.runtime_id.as_deref() == Some("select:one:trigger"))
                .and_then(|n| n.runtime_id.clone()),
            Some("select:one:trigger".to_string())
        );
        assert!(right
            .find(&|n| n.runtime_id.as_deref() == Some("select:two:option:banana"))
            .is_some());
        assert!(left
            .find(&|n| n.runtime_id.as_deref() == Some("select:two:trigger"))
            .is_none());
    }

    #[test]
    fn open_composition_owns_exact_structure_tokens_and_option_metadata() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let fill = ctx.theme().resolve_color("color.background.elevated");
        let surface = ctx.theme().resolve_color("color.background.surface");
        let border_default = ctx.theme().resolve_color("color.border.default");
        let radius = ctx.theme().resolve_radius("radius.control");
        let surface_radius = ctx.theme().resolve_radius("radius.surface");
        let max_height = ctx.theme().resolve_space("size.menu.maxHeight");
        let mut spinach = ChoiceOption::new("spinach", "Spinach");
        spinach.is_disabled = true;
        spinach.group = Some("Vegetables".to_owned());
        let spec = SelectSpec {
            menu_min_width: Some("12rem".into()),
            highlighted_value: Some("apple".into()),
            ..SelectSpec::new(vec![
                ChoiceOption::new("apple", "Apple"),
                ChoiceOption::new("banana", "Banana"),
                spinach,
            ])
            .with_open(true)
            .with_value("banana")
            .with_aria_label("Fruit")
        };
        let node = select(&spec, &ctx, &SelectHandlers::new("proof"));
        let trigger = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:proof:trigger"))
            .expect("trigger");
        assert_eq!(trigger.a11y.role, Some(NodeRole::Button));
        assert_eq!(trigger.a11y.expanded, Some(true));
        assert_eq!(
            trigger.a11y.controls.as_deref(),
            Some("select:proof:listbox")
        );
        assert_eq!(
            trigger.style.descriptor.background,
            Some(with_alpha(surface, surface.3 * 0.82))
        );
        assert_eq!(
            trigger.style.descriptor.border.color,
            with_alpha(border_default, border_default.3 * 0.72)
        );
        assert_eq!(trigger.style.descriptor.corner_radii.top_left, radius);
        assert!(node.has_text("chevron-down"));
        let listbox = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:proof:listbox"))
            .expect("listbox");
        assert_eq!(listbox.a11y.role, Some(NodeRole::ListBox));
        assert_eq!(listbox.a11y.label.as_deref(), Some("Fruit"));
        assert_eq!(listbox.style.descriptor.background, Some(fill));
        assert_eq!(
            listbox.style.descriptor.shadow,
            Some(poodle_tokens::typed::semantic::ELEVATION_OVERLAY)
        );
        assert_eq!(
            listbox.style.descriptor.corner_radii.top_left,
            surface_radius
        );
        assert_eq!(listbox.style.min_width, Some(rem_to_px(12.0)));
        assert_eq!(listbox.style.max_height, Some(max_height));
        assert!(listbox.style.overlay);
        assert_eq!(
            listbox.interaction.dismiss_layer.as_deref(),
            trigger.interaction.dismiss_layer.as_deref()
        );
        let group = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:proof:group-Vegetables"))
            .expect("group");
        assert_eq!(group.a11y.role, Some(NodeRole::Group));
        assert_eq!(group.a11y.label.as_deref(), Some("Vegetables"));
        assert!(node.has_text("Vegetables"));
        let banana = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:proof:option:banana"))
            .expect("selected option");
        assert_eq!(banana.a11y.role, Some(NodeRole::ListBoxOption));
        assert_eq!(banana.a11y.selected, Some(true));
        assert!(banana.has_text("Banana"));
        assert!(banana.has_text("check"));
        let apple = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:proof:option:apple"))
            .expect("highlighted option");
        assert_eq!(apple.a11y.selected, Some(false));
        assert!(apple.style.descriptor.background.is_some());
        let spinach_row = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:proof:option:spinach"))
            .expect("disabled option");
        assert!(spinach_row.interaction.disabled);
        assert!(spinach_row.interaction.on_activate.is_none());
        assert_eq!(spinach_row.a11y.selected, Some(false));
    }

    #[test]
    fn highlighted_option_is_projected() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = SelectSpec {
            highlighted_value: Some("banana".into()),
            ..SelectSpec::new(fruit_options()).with_open(true)
        };
        let node = select(&spec, &ctx, &SelectHandlers::new("hl"));
        let banana = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:hl:option:banana"))
            .expect("banana option");
        assert!(banana.style.descriptor.background.is_some());
    }

    #[test]
    fn freeform_alone_does_not_show_search() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = SelectSpec {
            freeform: true,
            ..SelectSpec::new(fruit_options())
        }
        .with_open(true);
        let node = select(&spec, &ctx, &SelectHandlers::new("ff"));
        assert!(!node.has_text("Search…"));
        assert!(!spec.shows_search_input());
    }

    fn select_with_sink(
        spec: SelectSpec,
        scope: &str,
    ) -> (
        Node,
        Arc<std::sync::Mutex<Vec<(SelectContext, Vec<SelectEffect>, Option<(usize, usize)>)>>>,
    ) {
        let seen: Arc<
            std::sync::Mutex<Vec<(SelectContext, Vec<SelectEffect>, Option<(usize, usize)>)>>,
        > = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        let handlers = SelectHandlers::new(scope).on_transition(Arc::new(move |result| {
            sink.lock()
                .unwrap()
                .push((result.context, result.effects, result.search_selection));
        }));
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        (select(&spec, &ctx, &handlers), seen)
    }

    #[test]
    fn searchable_open_search_row_is_a_real_editor() {
        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_search_query("ba")
            .with_open(true);
        let (node, _) = select_with_sink(spec, "search-edit");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:search-edit:search"))
            .expect("search editor");
        assert!(search.interaction.focusable);
        assert!(search.interaction.on_edit_key.is_some());
        assert!(search.interaction.on_edit_insert.is_some());
        assert!(search.interaction.on_submit.is_some());
        assert!(search.interaction.on_cancel.is_none());
        assert!(search.interaction.on_focus_change.is_some());
        assert!(search.caret.is_some());
        assert_eq!(search.id.as_deref(), Some("select:search-edit:search"));
        assert!(search.style.focus_ring.is_some());
        let trigger = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:search-edit:trigger"))
            .expect("trigger");
        assert!(
            !trigger.interaction.focusable,
            "searchable focus stays on the editor"
        );
        let option = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:search-edit:option:banana"))
            .expect("option");
        assert!(
            !option.interaction.focusable,
            "option rows are pointer targets, not independent tab stops"
        );
        assert!(option.a11y.tab_index.is_none());
        assert!(option.interaction.on_activate.is_some());
    }

    #[test]
    fn search_edit_reports_query_not_value() {
        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_search_query("b")
            .with_open(true);
        let (node, seen) = select_with_sink(spec, "query");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:query:search"))
            .expect("search editor");
        search.interaction.on_edit_key.as_ref().expect("edit")(
            "a",
            poodle_node::NodeModifiers::default(),
        );
        let captured = seen.lock().unwrap();
        assert_eq!(captured.len(), 1);
        assert_eq!(captured[0].0.query, "ba");
        assert_eq!(captured[0].0.value, "");
        assert!(captured[0]
            .1
            .iter()
            .any(|effect| matches!(effect, SelectEffect::QueryChanged { query } if query == "ba")));
        assert!(captured[0]
            .1
            .iter()
            .all(|effect| !matches!(effect, SelectEffect::ValueChanged { .. })));
    }

    #[test]
    fn search_enter_commits_highlighted_and_escape_closes() {
        let spec = SelectSpec {
            highlighted_value: Some("banana".into()),
            ..SelectSpec::new(fruit_options())
                .with_searchable(true)
                .with_open(true)
        };
        let (node, seen) = select_with_sink(spec, "commit");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:commit:search"))
            .expect("search editor");
        (search.interaction.on_submit.as_ref().expect("submit"))();
        {
            let captured = seen.lock().unwrap();
            assert_eq!(captured[0].0.value, "banana");
            assert!(!captured[0].0.open);
        }
        seen.lock().unwrap().clear();
        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_open(true)
            .with_value("apple");
        let (node, seen) = select_with_sink(spec, "esc");
        let trigger = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:esc:trigger"))
            .expect("trigger");
        (trigger.interaction.on_dismiss.as_ref().expect("dismiss"))(DismissReason::Escape);
        let captured = seen.lock().unwrap();
        assert!(!captured[0].0.open);
        assert_eq!(captured[0].0.value, "apple");
    }

    #[test]
    fn trigger_arrows_open_without_a_double_move() {
        let spec = SelectSpec::new(fruit_options());
        let (node, seen) = select_with_sink(spec, "arrows");
        (node.interaction.on_key.as_ref().expect("keys"))(
            NodeKey::ArrowDown,
            poodle_node::NodeModifiers::default(),
        );
        let captured = seen.lock().unwrap();
        assert!(captured[0].0.open);
        assert_eq!(captured[0].0.highlighted_value.as_deref(), Some("apple"));
    }

    #[test]
    fn open_non_searchable_keeps_focus_on_the_trigger() {
        let spec = SelectSpec {
            highlighted_value: Some("apple".into()),
            ..SelectSpec::new(fruit_options()).with_open(true)
        };
        let (node, seen) = select_with_sink(spec, "nav");
        let trigger = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:nav:trigger"))
            .expect("trigger");
        assert!(trigger.interaction.focusable);
        assert!(trigger.style.focus_ring.is_some());
        (trigger.interaction.on_key.as_ref().expect("keys"))(
            NodeKey::ArrowDown,
            poodle_node::NodeModifiers::default(),
        );
        assert_eq!(
            seen.lock().unwrap()[0].0.highlighted_value.as_deref(),
            Some("banana")
        );
    }

    #[test]
    fn trigger_and_panel_share_one_dismiss_layer() {
        let spec = SelectSpec::new(fruit_options()).with_open(true);
        let (node, seen) = select_with_sink(spec, "layer");
        let trigger = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:layer:trigger"))
            .expect("trigger");
        let panel = node
            .find(&|n| n.a11y.role == Some(NodeRole::ListBox))
            .expect("panel");
        assert_eq!(
            trigger.interaction.dismiss_layer.as_deref(),
            Some("select:layer:layer")
        );
        assert_eq!(
            panel.interaction.dismiss_layer.as_deref(),
            trigger.interaction.dismiss_layer.as_deref()
        );
        (trigger.interaction.on_dismiss.as_ref().expect("dismiss"))(DismissReason::Escape);
        assert!(!seen.lock().unwrap()[0].0.open);
    }

    #[test]
    fn control_blur_commits_freeform_only_when_allowed() {
        let spec = SelectSpec {
            freeform: true,
            ..SelectSpec::new(fruit_options()).with_searchable(true)
        }
        .with_search_query("mango")
        .with_open(true);
        let (node, seen) = select_with_sink(spec, "blur");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:blur:search"))
            .expect("search editor");
        (search.interaction.on_focus_change.as_ref().expect("blur"))(false);
        let captured = seen.lock().unwrap();
        assert_eq!(captured.len(), 1, "blur emits one transition result");
        assert_eq!(captured[0].0.value, "mango");
        assert!(!captured[0].0.open);
        assert_eq!(captured[0].0.query, "mango");
    }

    #[test]
    fn search_edit_keeps_host_authored_selection_and_inserts_in_the_middle() {
        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_search_query("ban")
            .with_search_selection(1, 1)
            .with_open(true);
        let (node, seen) = select_with_sink(spec, "caret");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:caret:search"))
            .expect("search editor");
        assert_eq!(
            search.caret.map(|caret| caret.selection),
            Some((1, 1)),
            "search caret is host-authored, not forced to the end"
        );
        search.interaction.on_edit_key.as_ref().expect("edit")(
            "x",
            poodle_node::NodeModifiers::default(),
        );
        let captured = seen.lock().unwrap();
        assert_eq!(captured.len(), 1);
        assert_eq!(captured[0].0.query, "bxan");
        assert_eq!(captured[0].2, Some((2, 2)));
    }

    #[test]
    fn search_shift_arrow_keeps_a_backward_selection_after_rebuild() {
        let spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_search_query("ban")
            .with_search_selection(3, 1)
            .with_open(true);
        let (node, seen) = select_with_sink(spec, "back-sel");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:back-sel:search"))
            .expect("search editor");
        assert_eq!(
            search.caret.map(|caret| caret.selection),
            Some((3, 1)),
            "host-authored backward selection is not normalized for edit"
        );
        search.interaction.on_edit_key.as_ref().expect("edit")(
            "left",
            poodle_node::NodeModifiers {
                shift: true,
                ..poodle_node::NodeModifiers::default()
            },
        );
        let captured = seen.lock().unwrap();
        assert_eq!(captured.len(), 1);
        assert_eq!(captured[0].0.query, "ban");
        assert_eq!(
            captured[0].2,
            Some((3, 0)),
            "Shift+Arrow moves the head, not a swapped anchor"
        );
    }

    #[test]
    fn search_home_and_end_highlight_first_and_last_options() {
        let spec = SelectSpec {
            highlighted_value: Some("banana".into()),
            ..SelectSpec::new(fruit_options())
                .with_searchable(true)
                .with_open(true)
        };
        let (node, seen) = select_with_sink(spec, "jump");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:jump:search"))
            .expect("search editor");
        (search.interaction.on_key.as_ref().expect("keys"))(
            NodeKey::End,
            poodle_node::NodeModifiers::default(),
        );
        assert_eq!(
            seen.lock().unwrap()[0].0.highlighted_value.as_deref(),
            Some("cherry")
        );
        seen.lock().unwrap().clear();
        let spec = SelectSpec {
            highlighted_value: Some("banana".into()),
            ..SelectSpec::new(fruit_options())
                .with_searchable(true)
                .with_open(true)
        };
        let (node, seen) = select_with_sink(spec, "jump-home");
        let search = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:jump-home:search"))
            .expect("search editor");
        (search.interaction.on_key.as_ref().expect("keys"))(
            NodeKey::Home,
            poodle_node::NodeModifiers::default(),
        );
        assert_eq!(
            seen.lock().unwrap()[0].0.highlighted_value.as_deref(),
            Some("apple")
        );
    }

    #[test]
    fn disabled_search_and_options_are_inert() {
        let mut spec = SelectSpec::new(fruit_options())
            .with_searchable(true)
            .with_open(true);
        spec.is_disabled = true;
        let handlers = SelectHandlers::new("dead").on_transition(Arc::new(|_| {}));
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = select(&spec, &ctx, &handlers);
        assert!(node.interaction.on_activate.is_none());
        let search = node.find(&|n| n.runtime_id.as_deref() == Some("select:dead:search"));
        if let Some(search) = search {
            assert!(search.interaction.on_edit_key.is_none());
            assert!(search.interaction.disabled);
        }
        let spec = SelectSpec::new(vec![ChoiceOption::new("apple", "Apple"), {
            let mut banana = ChoiceOption::new("banana", "Banana");
            banana.is_disabled = true;
            banana
        }])
        .with_open(true);
        let (node, _) = select_with_sink(spec, "opt");
        let banana = node
            .find(&|n| n.runtime_id.as_deref() == Some("select:opt:option:banana"))
            .expect("disabled option");
        assert!(banana.interaction.disabled);
        assert!(banana.interaction.on_activate.is_none());
    }

    #[test]
    #[should_panic(expected = "SelectHandlers requires a non-empty lifetime-stable instance_scope")]
    fn empty_instance_scope_is_rejected() {
        let _ = SelectHandlers::new("");
    }

    #[test]
    #[should_panic(expected = "SelectHandlers requires a non-empty lifetime-stable instance_scope")]
    fn blank_instance_scope_is_rejected() {
        let _ = SelectHandlers::new("   ");
    }
}
