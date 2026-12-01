//! RefSelect — version-control ref chooser.
//!
//! Contract: `docs/contracts/components/ref-select.md`
//!
//! Anatomy: root → trigger (kind glyph + label + chevron) → dialog surface
//! (search field, ref list with the current marker, empty/loading footers).
//! Typing and clicking live in the host event loop; the render is a faithful
//! function of the spec, including its query.

use std::sync::Arc;

use poodle_node::{
    CrossAxisAlignment, CursorHint, DismissHandler, DismissReason, LayoutDirection, LayoutSizing,
    Node, NodeRole, StylePatch,
};
use poodle_specs::{ControlDensity, ControlSize, RefSelectSpec, RefSelectVariant, TextInputSpec};

use crate::color::with_alpha;
use crate::context::RenderContext;
use crate::menu::roving_key_handler;
use crate::picker_trigger::{configure_picker_surface, configure_picker_trigger};
use crate::presentation::rem_to_px;
use crate::text_input::{text_input_with_handlers, TextInputHandlers};

/// Host callbacks for one RefSelect. `on_open_change` receives the state the
/// trigger moves **to**, since `RefSelectSpec::is_open` is host-controlled.
///
/// A non-empty `instance_id` gives the trigger, surface, search field and rows
/// stable runtime ids (`{id}:trigger`, `{id}:surface`, `{id}:search`,
/// `{id}:option:{value}`) and puts the open surface on the shared dismiss
/// stack, so Escape and outside dismissal reach `on_dismiss`, then
/// `on_open_change(false)`.
#[derive(Default)]
pub struct RefSelectHandlers {
    pub instance_id: String,
    pub on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    /// Fires with the next query. The host stores it in `local_query` to have
    /// the spec filter, or in `search_value` when the host filters.
    pub on_search_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
    pub on_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    pub on_dismiss: Option<Arc<dyn Fn(DismissReason) + Send + Sync>>,
}

pub fn ref_select(
    spec: &RefSelectSpec,
    ctx: &RenderContext<'_>,
    on_change: Option<Arc<dyn Fn(&str) + Send + Sync>>,
) -> Node {
    ref_select_with_handlers(
        spec,
        ctx,
        RefSelectHandlers {
            on_change,
            ..RefSelectHandlers::default()
        },
    )
}

pub fn ref_select_with_handlers(
    spec: &RefSelectSpec,
    ctx: &RenderContext<'_>,
    handlers: RefSelectHandlers,
) -> Node {
    let on_change = handlers.on_change.clone();
    let instance_id = handlers.instance_id.clone();
    let dismiss: Option<DismissHandler> =
        if handlers.on_dismiss.is_some() || handlers.on_open_change.is_some() {
            let on_dismiss = handlers.on_dismiss.clone();
            let on_open_change = handlers.on_open_change.clone();
            Some(Arc::new(move |reason| {
                if let Some(on_dismiss) = &on_dismiss {
                    on_dismiss(reason);
                }
                if let Some(on_open_change) = &on_open_change {
                    on_open_change(false);
                }
            }))
        } else {
            None
        };
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);

    // ── Size table (contract §8) ──────────────────────────────────────────────
    let trigger_h = rem_to_px(match effective_size {
        ControlSize::Xs => 1.5,
        ControlSize::Sm => 1.75,
        ControlSize::Md => 2.25,
        ControlSize::Lg => 2.75,
        ControlSize::Xl => 3.25,
    });
    let trigger_font = rem_to_px(match effective_size {
        ControlSize::Xs => 0.6875,
        ControlSize::Sm => 0.8125,
        ControlSize::Md => 0.875,
        ControlSize::Lg => 0.9375,
        ControlSize::Xl => 1.0,
    });
    let trigger_gap = rem_to_px(match density {
        ControlDensity::Compact => 0.25,
        ControlDensity::Default => 0.375,
        ControlDensity::Comfortable => 0.5,
    });

    // ── Colors ────────────────────────────────────────────────────────────────
    let text_primary = ctx.theme().resolve_color("color.text.primary");
    let text_secondary = ctx.theme().resolve_color(spec.secondary_color_token());
    let muted = ctx.theme().resolve_color(spec.muted_color_token());
    let label_color = if spec.has_selection() {
        ctx.theme().resolve_color(spec.label_color_token())
    } else {
        muted
    };
    // Subdued dims the resting trigger; hover/focus restoration is web-only
    // (contract §12).
    let subdued_opacity = if spec.emphasis.is_subdued() {
        ctx.theme().resolve_opacity(spec.subdued_opacity_token())
    } else {
        1.0
    };
    let border = ctx.theme().resolve_color(spec.trigger_border_token());
    let item_border = ctx.theme().resolve_color(spec.item_border_token());
    let surface = ctx.theme().resolve_color(spec.trigger_fill_token());
    let elevated = ctx.theme().resolve_color(spec.surface_fill_token());
    let radius = ctx.theme().resolve_radius(spec.radius_token());
    let surface_radius = ctx.theme().resolve_radius(spec.surface_radius_token());

    let all_radius = |node: &mut Node, r: f32| {
        let c = &mut node.style.descriptor.corner_radii;
        c.top_left = r;
        c.top_right = r;
        c.bottom_right = r;
        c.bottom_left = r;
    };

    // ── Trigger ───────────────────────────────────────────────────────────────
    let mut trigger = Node::container();
    {
        let s = &mut trigger.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.spacing.gap = trigger_gap;
        s.min_width = Some(0.0);
        s.min_height = Some(trigger_h);
        let pad = &mut s.descriptor.layout.spacing.padding;
        pad.left = rem_to_px(0.375);
        pad.right = rem_to_px(0.375);
        if spec.variant == RefSelectVariant::Outlined {
            s.descriptor.border.width = 1.0;
            s.descriptor.border.color = border;
            s.descriptor.background = Some(surface);
        }
    }
    all_radius(&mut trigger, radius);

    let glyph_color = with_alpha(text_secondary, text_secondary.3 * subdued_opacity);
    let mut kind_glyph = Node::icon(spec.trigger_icon(), trigger_font);
    kind_glyph.style.descriptor.text_color = Some(glyph_color);
    let mut label = Node::text(spec.trigger_label());
    {
        let s = &mut label.style;
        s.descriptor.text_color = Some(label_color);
        s.text_size = Some(trigger_font);
        s.text_weight = Some(if spec.has_selection() { 500 } else { 400 });
        s.text_ellipsis = true;
        s.no_wrap = true;
    }
    let mut chevron = Node::icon("chevron-down", trigger_font);
    chevron.style.descriptor.text_color = Some(glyph_color);
    let mut trigger = trigger.child(kind_glyph).child(label).child(chevron);
    // Contract §6: the trigger is a dialog opener named "{ariaLabel}: {label}".
    if !instance_id.is_empty() {
        configure_picker_trigger(
            &mut trigger,
            &instance_id,
            &format!("{}: {}", spec.aria_label, spec.trigger_label()),
            spec.is_open,
            dismiss.clone(),
        );
    }
    if !spec.is_disabled {
        trigger.interaction.focusable = true;
        trigger.style.descriptor.cursor = CursorHint::Pointer;
        if let Some(on_open_change) = handlers.on_open_change.clone() {
            let next = !spec.is_open;
            trigger.interaction.on_activate = Some(Arc::new(move || on_open_change(next)));
        }
    } else {
        trigger.interaction.disabled = true;
    }

    let mut root = Node::container();
    root.style.descriptor.layout.direction = LayoutDirection::Column;
    root.style.descriptor.layout.spacing.gap = rem_to_px(0.5);
    root.style.min_width = Some(0.0);
    let mut root = root.child(trigger);

    // ── Dialog surface (rendered inline when open) ────────────────────────────
    if spec.is_open {
        // Contract: the open overlay panel is a `dialog`.
        let mut panel = Node::container();
        panel.a11y.role = Some(NodeRole::Dialog);
        panel.style.descriptor.layout.direction = LayoutDirection::Column;
        panel.style.descriptor.layout.spacing.gap = rem_to_px(0.5);

        if spec.is_searchable {
            // The spec holds no search selection, so the caret sits at the end
            // of the query: at offset 0 each keystroke would be inserted in
            // front of the last one.
            let query = spec.query();
            let caret = query.chars().count();
            let mut search = TextInputSpec::new()
                .with_value(query)
                .with_selection(caret, caret)
                .with_size(effective_size)
                .with_density(density)
                .with_disabled(spec.is_disabled);
            search.placeholder = Some(spec.search_placeholder.clone());
            // A search field inside a panel has no visible label of its own.
            search.aria_label = Some("Search references".to_string());
            if !instance_id.is_empty() {
                search = search.with_id(format!("{instance_id}:search"));
            }
            let on_search_change = handlers.on_search_change.clone();
            let mut search_node = text_input_with_handlers(
                &search,
                ctx,
                TextInputHandlers {
                    on_change: on_search_change,
                    ..TextInputHandlers::default()
                },
            );
            // Contract §6: focus enters the search field on open.
            search_node.a11y.initial_focus = !spec.is_disabled;
            panel = panel.child(search_node);
        }

        let rows = spec.rows();
        let row_ids: Vec<String> = rows
            .iter()
            .map(|option| format!("{instance_id}:option:{}", option.value))
            .collect();
        let row_disabled: Vec<bool> = rows
            .iter()
            .map(|option| option.is_disabled || spec.is_disabled)
            .collect();
        // Contract: the results are a `listbox` of `option`s.
        let mut list = Node::container();
        list.a11y.role = Some(NodeRole::ListBox);
        list.a11y.label = Some(spec.aria_label.clone());
        list.style.descriptor.layout.direction = LayoutDirection::Column;
        list.style.descriptor.layout.spacing.gap = rem_to_px(0.125);
        for (index, option) in rows.iter().enumerate() {
            if let Some(heading) = spec.group_heading_for(&rows, index) {
                let mut h = Node::text(heading);
                {
                    let s = &mut h.style;
                    s.flex_none = true;
                    s.descriptor.text_color = Some(text_secondary);
                    s.text_size = Some(rem_to_px(0.6875));
                    s.text_weight = Some(500);
                    s.letter_spacing_em = Some(0.05);
                    let pad = &mut s.descriptor.layout.spacing.padding;
                    pad.left = rem_to_px(0.5);
                    pad.top = rem_to_px(if index == 0 { 0.5 } else { 0.875 });
                    pad.bottom = rem_to_px(0.25);
                }
                list = list.child(h);
            }

            let is_selected = option.value == spec.value;
            let mut row = Node::container();
            // Each result row is an `option` of the listbox above it.
            row.a11y.role = Some(NodeRole::ListBoxOption);
            row.a11y.selected = Some(is_selected);
            row.a11y.label = Some(if spec.is_current(option) {
                format!("{} {}", option.label, spec.current_label)
            } else {
                option.label.clone()
            });
            if !instance_id.is_empty() {
                row.id = Some(row_ids[index].clone());
                row.runtime_id = Some(row_ids[index].clone());
                if !row_disabled[index] {
                    row.interaction.focusable = true;
                    // Visible focus: the web option shows its hover fill on focus.
                    row.style.focus = Some(StylePatch {
                        background: Some(with_alpha(text_secondary, 0.12)),
                        border_color: None,
                        text_color: None,
                        opacity: None,
                    });
                    // Contract §6: arrows move through the options.
                    row.interaction.on_key = roving_key_handler(&row_disabled, &row_ids, index);
                }
                // Without a search field focus enters the selected option.
                row.a11y.initial_focus = !spec.is_searchable && is_selected && !row_disabled[index];
            }
            {
                let s = &mut row.style;
                s.flex_none = true;
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.descriptor.layout.alignment.cross = CrossAxisAlignment::Start;
                s.descriptor.layout.spacing.gap = rem_to_px(0.5);
                let pad = &mut s.descriptor.layout.spacing.padding;
                pad.left = rem_to_px(0.5);
                pad.right = rem_to_px(0.5);
                pad.top = rem_to_px(0.375);
                pad.bottom = rem_to_px(0.375);
            }
            all_radius(&mut row, radius);

            let mut glyph = Node::icon(option.resolved_icon(), rem_to_px(0.75));
            glyph.style.descriptor.text_color = Some(text_secondary);
            let mut row = row.child(glyph);

            let mut copy = Node::container();
            {
                let s = &mut copy.style;
                s.descriptor.layout.direction = LayoutDirection::Column;
                s.descriptor.layout.width = LayoutSizing::Grow;
                s.min_width = Some(0.0);
            }
            let mut title = Node::text(&option.label);
            {
                let s = &mut title.style;
                s.descriptor.text_color = Some(text_primary);
                s.text_size = Some(rem_to_px(0.875));
                s.text_weight = Some(if is_selected { 600 } else { 400 });
                s.text_ellipsis = true;
                s.no_wrap = true;
            }
            let mut copy = copy.child(title);
            if let Some(description) = &option.description {
                let mut d = Node::text(description);
                {
                    let s = &mut d.style;
                    s.descriptor.text_color = Some(text_secondary);
                    s.text_size = Some(rem_to_px(0.75));
                    s.text_ellipsis = true;
                    s.no_wrap = true;
                }
                copy = copy.child(d);
            }
            row = row.child(copy);

            if spec.is_current(option) {
                let mut current = Node::text(&spec.current_label);
                current.style.flex_none = true;
                current.style.descriptor.text_color = Some(text_secondary);
                current.style.text_size = Some(rem_to_px(0.75));
                row = row.child(current);
            }

            if option.is_disabled {
                row.interaction.disabled = true;
                row.style.descriptor.opacity =
                    ctx.theme().resolve_opacity(spec.disabled_opacity_token());
            } else if let Some(handler) = &on_change {
                let handler = Arc::clone(handler);
                let id = option.value.clone();
                // Contract §5: choosing a ref is terminal and closes the popover.
                let on_open_change = handlers.on_open_change.clone();
                row.style.descriptor.cursor = CursorHint::Pointer;
                row.interaction.on_activate = Some(Arc::new(move || {
                    handler(&id);
                    if let Some(on_open_change) = &on_open_change {
                        on_open_change(false);
                    }
                }));
            }

            list = list.child(row);
        }
        panel = panel.child(list);

        let status_line = |content: &str| -> Node {
            // Contract: the empty and loading lines are `status`, so a screen
            // reader is told the list is empty rather than finding nothing and
            // being left to infer why.
            let mut t = Node::text(content);
            t.a11y.role = Some(NodeRole::Status);
            t.style.descriptor.text_color = Some(text_secondary);
            t.style.text_size = Some(rem_to_px(0.75));
            t
        };
        if spec.show_empty() {
            panel = panel.child(status_line(&spec.empty_label));
        }
        if spec.is_loading {
            panel = panel.child(status_line(&spec.loading_label));
        }

        let mut dialog = Node::container();
        {
            let s = &mut dialog.style;
            // Explicit Row (see switch.rs).
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.min_width = Some(rem_to_px(16.0));
            s.max_width = Some(rem_to_px(24.0));
            s.descriptor.border.width = 1.0;
            s.descriptor.border.color = item_border;
            s.descriptor.background = Some(elevated);
            let pad = &mut s.descriptor.layout.spacing.padding;
            pad.left = rem_to_px(0.5);
            pad.right = rem_to_px(0.5);
            pad.top = rem_to_px(0.5);
            pad.bottom = rem_to_px(0.5);
        }
        all_radius(&mut dialog, surface_radius);

        // Contract `dismissOnOutsideInteract` (default `true`): a *refusal*
        // flag — native overlays dismiss on outside interact by default. The
        // refusal rides the surface's interaction as an inert activation: a
        // host implementing outside-dismissal must not dismiss a panel
        // carrying this marker (see menu.rs for the full contract note).
        if !spec.dismiss_on_outside_interact {
            dialog.interaction.on_activate = Some(Arc::new(|| {}));
        }

        panel.a11y.label = Some(spec.aria_label.clone());
        configure_picker_surface(&mut panel, &instance_id, spec.is_open, dismiss);
        root = root.child(dialog.child(panel));
    }

    if spec.is_disabled {
        root.style.descriptor.opacity = ctx.theme().resolve_opacity(spec.disabled_opacity_token());
    }

    if !spec.aria_label.is_empty() {
        root.a11y.label = Some(spec.aria_label.clone());
    }
    root
}

#[cfg(test)]
mod tests {
    use super::*;
    use poodle_specs::RefOption;

    use crate::test_support::test_theme as theme;

    fn searchable() -> RefSelectSpec {
        RefSelectSpec::new()
            .with_refs(vec![
                RefOption::new("main", "main"),
                RefOption::new("tree-component", "tree-component"),
            ])
            .with_open(true)
    }

    fn row_ids(node: &Node) -> Vec<&'static str> {
        ["main", "tree-component"]
            .into_iter()
            .filter(|value| {
                let id = format!("refs:option:{value}");
                node.find(&|n| n.runtime_id.as_deref() == Some(id.as_str()))
                    .is_some()
            })
            .collect()
    }

    #[test]
    fn typing_in_the_search_appends_to_either_query() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        for spec in [
            RefSelectSpec {
                local_query: "a".into(),
                ..searchable()
            },
            searchable().with_search_value("a"),
        ] {
            let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
            let sink = Arc::clone(&seen);
            let node = ref_select_with_handlers(
                &spec,
                &ctx,
                RefSelectHandlers {
                    instance_id: "refs".to_owned(),
                    on_search_change: Some(Arc::new(move |query: &str| {
                        sink.lock().expect("query sink").push(query.to_owned());
                    })),
                    ..RefSelectHandlers::default()
                },
            );
            let editor = node
                .find(&|n| n.interaction.on_edit_insert.is_some())
                .expect("search editor");
            editor.interaction.on_edit_insert.as_ref().expect("insert")("m");
            assert_eq!(*seen.lock().expect("query sink"), ["am"]);
        }
    }

    #[test]
    fn the_local_query_filters_rows_and_a_host_query_does_not() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let render = |spec: RefSelectSpec| {
            ref_select_with_handlers(
                &spec,
                &ctx,
                RefSelectHandlers {
                    instance_id: "refs".to_owned(),
                    ..RefSelectHandlers::default()
                },
            )
        };
        assert_eq!(
            row_ids(&render(RefSelectSpec {
                local_query: "tree".into(),
                ..searchable()
            })),
            ["tree-component"]
        );
        assert_eq!(
            row_ids(&render(searchable().with_search_value("tree"))),
            ["main", "tree-component"]
        );
        let none = render(RefSelectSpec {
            local_query: "zzz".into(),
            ..searchable()
        });
        assert!(row_ids(&none).is_empty() && none.has_text("No refs found"));
    }

    #[test]
    fn outside_interact_refusal_marks_the_open_surface() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        // Web default `true` + open: no refusal marker anywhere in the tree.
        let spec = RefSelectSpec::new().with_open(true);
        let node = ref_select(&spec, &ctx, None);
        assert!(node
            .find(&|n| n.interaction.on_activate.is_some())
            .is_none());

        // Refusal: the open surface carries the inert activation marker a
        // host keys outside-dismissal on.
        let refusing = RefSelectSpec {
            dismiss_on_outside_interact: false,
            ..spec
        };
        let node = ref_select(&refusing, &ctx, None);
        assert!(node
            .find(&|n| n.interaction.on_activate.is_some())
            .is_some());
    }
}
