//! EditableList — rows with remove, an add row, and edit actions.
//!
//! Contract: `docs/contracts/components/editable-list.md`
//!
//! Renders the contract anatomy (§2): an optional workflow header (cancel /
//! submit `button` primitives), optional error / info banners, the item list
//! (each row = drag **handle** when reorderable, **content** label, ghost
//! **remove** `icon_button` when editable/removable), an add row (composed
//! `text_input` + primary `button`), and a counter.
//!
//! `on_remove` carries the row's index (the contract's own `onRemove` is
//! index-based). No `on_add`: the add button renders disabled, because the
//! draft field is typed by the host and this component cannot know it has
//! content.
//!
//! `on_reorder` carries the **complete next item order**, which is what the
//! web `onReorder` / `onChange` carry too. Reordering runs on the shared
//! renderer-neutral substrate (`crate::drag_drop`): the handle is the drag
//! source, every enabled row a drop target, and both ids are scoped to
//! [`EditableListHandlers::instance_id`] so two mounted lists in one
//! controller never mint one id or resolve each other's rows.

use std::sync::Arc;

use poodle_node::{
    ColorValue, CrossAxisAlignment, LayoutDirection, LayoutSizing, MainAxisAlignment, Node,
    NodeDropCommit, NodeRole, StylePatch,
};
use poodle_specs::{
    ButtonSpec, ButtonVariant, EditableListItem, EditableListSpec, IconButtonSpec,
    SemanticControlSizeRole, TextInputSpec,
};

use crate::button::button;
use crate::color::{mix_srgb, TRANSPARENT};
use crate::context::RenderContext;
use crate::drag_drop::{
    apply_reorder, attach_source, attach_target, edge_from_position, reorder_destination,
    reorder_source, reorder_target,
};
use crate::icon_button::icon_button;
use crate::presentation::{
    editable_list_font_rem, editable_list_handle_size_rem, editable_list_item_gap_rem,
    editable_list_item_x_rem, editable_list_item_y_rem, editable_list_list_gap_rem, rem_to_px,
};
use crate::text_input::text_input;

/// The contract's reorder accessible name: label, position, and the grab
/// instruction the web row carries too.
fn reorder_label(item: &EditableListItem, index: usize, total: usize) -> String {
    format!(
        "Reorder {}. Position {} of {}.",
        item.label.as_deref().unwrap_or(&item.id),
        index + 1,
        total
    )
}

/// Host callbacks. All optional; a missing handler leaves that control inert.
pub struct EditableListHandlers {
    /// Lifetime-stable scope for this list's drag registrations. It is not a
    /// web public prop, and the renderer never invents one from render order.
    pub instance_id: String,
    /// Fires with the removed row's index.
    pub on_remove: Option<Arc<dyn Fn(usize) + Send + Sync>>,
    pub on_submit: Option<Arc<dyn Fn() + Send + Sync>>,
    pub on_cancel: Option<Arc<dyn Fn() + Send + Sync>>,
    /// Fires with the complete next item order after an accepted reorder.
    pub on_reorder: Option<Arc<dyn Fn(&[EditableListItem]) + Send + Sync>>,
}

impl EditableListHandlers {
    pub fn new(instance_id: impl Into<String>) -> Self {
        let instance_id = instance_id.into();
        assert!(
            !instance_id.trim().is_empty(),
            "EditableListHandlers requires a non-empty lifetime-stable instance_id"
        );
        Self {
            instance_id,
            on_remove: None,
            on_submit: None,
            on_cancel: None,
            on_reorder: None,
        }
    }
}

/// One accepted reorder, one complete next order.
///
/// The rows the closure holds are the ones this build drew, so a row the host
/// has since removed cannot be moved: the rebuild replaced this registration
/// along with the rest of the tree.
fn reorder_emitter(
    items: Vec<EditableListItem>,
    handlers: Arc<EditableListHandlers>,
) -> Arc<dyn Fn(usize, usize) + Send + Sync> {
    Arc::new(move |from: usize, to: usize| {
        if from == to {
            return;
        }
        let Some(next) = apply_reorder(&items, from, to) else {
            return;
        };
        if let Some(handler) = &handlers.on_reorder {
            handler(&next);
        }
    })
}

pub fn editable_list(
    spec: &EditableListSpec,
    ctx: &RenderContext<'_>,
    handlers: EditableListHandlers,
) -> Node {
    let handlers = Arc::new(handlers);
    let drag_scope = format!("editable-list:{}", handlers.instance_id);
    let row_count = spec.items.len();
    let row_values: Arc<[String]> = spec.items.iter().map(|item| item.id.clone()).collect();
    let reorder = reorder_emitter(spec.items.clone(), Arc::clone(&handlers));
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);
    let is_unavailable = spec.is_disabled || spec.is_submitting;
    let show_remove = spec.is_editable || spec.is_removable;

    // ── Token-exact size / density geometry (contract §8) ──
    let handle_size = rem_to_px(editable_list_handle_size_rem(effective_size));
    let item_pad_x = rem_to_px(editable_list_item_x_rem(effective_size));
    let item_pad_y = rem_to_px(editable_list_item_y_rem(effective_size));
    let item_font = rem_to_px(editable_list_font_rem(effective_size));
    let list_gap = rem_to_px(editable_list_list_gap_rem(density));
    let item_gap = rem_to_px(editable_list_item_gap_rem(density));

    // ── Container gaps (contract §7/§8 fixed rem) ──
    let root_gap = rem_to_px(0.75);
    let row_gap = rem_to_px(0.5);
    let panel_pad = rem_to_px(0.75);
    let panel_font = rem_to_px(0.875);
    let item_border = rem_to_px(0.0625);

    // ── Token-resolved colors ──
    let text_primary = ctx.theme().resolve_color("color.text.primary");
    let handle_color = ctx.theme().resolve_color(spec.remove_color_token());
    let counter_color = ctx.theme().resolve_color(spec.counter_color_token());
    let label_px = rem_to_px(0.8125); // typography.label.size = 0.8125rem
    let control_radius = ctx.theme().resolve_radius("radius.control");
    let surface_radius = ctx.theme().resolve_radius("radius.surface");

    // ── Root container (session) ──
    let mut root = Node::container();
    {
        let s = &mut root.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.descriptor.layout.spacing.gap = root_gap;
    }

    // ── Workflow header (cancel / submit button primitives) ──
    //
    if spec.shows_workflow_chrome && (handlers.on_submit.is_some() || handlers.on_cancel.is_some())
    {
        let cancel_btn = button(
            &ButtonSpec::new()
                .with_variant(ButtonVariant::Secondary)
                .with_size(effective_size)
                .with_density(density)
                .with_label(spec.cancel_label.clone())
                .with_disabled(is_unavailable),
            ctx,
            handlers.on_cancel.clone(),
        );

        let submit_label = if spec.is_submitting {
            String::from("Saving\u{2026}")
        } else {
            spec.submit_label.clone()
        };
        let submit_btn = button(
            &ButtonSpec::new()
                .with_variant(ButtonVariant::Primary)
                .with_size(effective_size)
                .with_density(density)
                .with_label(submit_label)
                // Svelte: disabled unless dirty (or while submitting).
                .with_disabled(is_unavailable || !spec.is_dirty),
            ctx,
            handlers.on_submit.clone(),
        );

        let mut header = Node::container();
        {
            let s = &mut header.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.alignment.main = MainAxisAlignment::End;
            s.descriptor.layout.spacing.gap = row_gap;
        }
        root = root.child(header.child(cancel_btn).child(submit_btn));
    }

    // ── Error / info banners (contract §8) ──
    //
    // Both panels carry a tinted border + tinted background per contract,
    // resolved via color-mix over the danger/accent tokens (no flat fills).
    let surface = ctx.theme().resolve_color("color.background.surface");
    let panel_border_w = rem_to_px(0.0625);
    let panel = |border_color: ColorValue, bg: ColorValue, text: &str, text_color: ColorValue| {
        let mut p = Node::container();
        {
            let s = &mut p.style;
            // Explicit Row (see switch.rs).
            s.descriptor.layout.direction = LayoutDirection::Row;
            let pad = &mut s.descriptor.layout.spacing.padding;
            pad.left = panel_pad;
            pad.right = panel_pad;
            pad.top = panel_pad;
            pad.bottom = panel_pad;
            s.descriptor.corner_radii.top_left = surface_radius;
            s.descriptor.corner_radii.top_right = surface_radius;
            s.descriptor.corner_radii.bottom_right = surface_radius;
            s.descriptor.corner_radii.bottom_left = surface_radius;
            s.descriptor.border.width = panel_border_w;
            s.descriptor.border.color = border_color;
            s.descriptor.background = Some(bg);
        }
        let mut msg = Node::text(text);
        msg.style.text_size = Some(panel_font);
        msg.style.descriptor.text_color = Some(text_color);
        p.child(msg)
    };
    if let Some(error) = spec
        .error_message
        .as_deref()
        .filter(|message| !message.is_empty())
    {
        let danger = ctx.theme().resolve_color(spec.error_color_token());
        // border color-mix(danger 40%, transparent); bg color-mix(danger 8%, surface).
        root = root.child(panel(
            mix_srgb(danger, TRANSPARENT, 0.40),
            mix_srgb(danger, surface, 0.08),
            error,
            danger,
        ));
    }
    if let Some(info) = spec
        .info_message
        .as_deref()
        .filter(|message| !message.is_empty())
    {
        let info_color = ctx.theme().resolve_color(spec.info_color_token());
        let accent = ctx.theme().resolve_color("color.accent.base");
        let accent_line = ctx.theme().resolve_color("color.accent.line");
        // border color-mix(accent-line 22%, transparent); bg color-mix(accent 6%, surface).
        root = root.child(panel(
            mix_srgb(accent_line, TRANSPARENT, 0.22),
            mix_srgb(accent, surface, 0.06),
            info,
            info_color,
        ));
    }

    if spec
        .long_list_threshold
        .is_some_and(|threshold| threshold > 0 && row_count > threshold)
    {
        let warning = spec.long_list_warning_text.clone().unwrap_or_else(|| {
            format!("This list has {row_count} items. Reordering large lists can be error-prone; consider chunked moves and save often.")
        });
        let accent = ctx.theme().resolve_color("color.accent.base");
        let accent_line = ctx.theme().resolve_color("color.accent.line");
        let mut banner = panel(
            mix_srgb(accent_line, TRANSPARENT, 0.22),
            mix_srgb(accent, surface, 0.06),
            &warning,
            ctx.theme().resolve_color(spec.info_color_token()),
        );
        banner.a11y.role = Some(NodeRole::Status);
        root = root.child(banner);
    }

    // ── Item rows ──
    if row_count > 0 {
        // Contract: the rows are a `listbox` of `option`s, not anonymous
        // structure that happens to be vertical.
        let mut item_list = Node::container();
        item_list.a11y.role = Some(NodeRole::ListBox);
        {
            let s = &mut item_list.style;
            s.descriptor.layout.direction = LayoutDirection::Column;
            s.descriptor.layout.spacing.gap = list_gap;
        }

        for (i, item) in spec.items.iter().enumerate() {
            let mut row = Node::container();
            // Each row is an `option` of the listbox above it.
            row.a11y.role = Some(NodeRole::ListBoxOption);
            {
                let s = &mut row.style;
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
                s.descriptor.layout.spacing.gap = item_gap;
                let pad = &mut s.descriptor.layout.spacing.padding;
                pad.left = item_pad_x;
                pad.right = item_pad_x;
                pad.top = item_pad_y;
                pad.bottom = item_pad_y;
                s.descriptor.corner_radii.top_left = control_radius;
                s.descriptor.corner_radii.top_right = control_radius;
                s.descriptor.corner_radii.bottom_right = control_radius;
                s.descriptor.corner_radii.bottom_left = control_radius;
                // contract item: border 0.0625rem solid transparent, transparent bg.
                s.descriptor.border.width = item_border;
                s.descriptor.border.color = TRANSPARENT;
                s.descriptor.background = Some(TRANSPARENT);
            }

            // Drag handle: 6-dot grip (`grip-vertical`), sized to the contract
            // handle-size square. Shown only when reorderable.
            // `embedded_handle` means the host draws its own grip inside the
            // row, so the component must not add a second one — and the row
            // itself becomes the drag source, exactly as the web pair does.
            let can_reorder = spec.is_reorderable && !is_unavailable;
            if spec.is_reorderable && !spec.has_embedded_handle {
                let mut handle = Node::container();
                {
                    let s = &mut handle.style;
                    s.descriptor.layout.direction = LayoutDirection::Row;
                    s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
                    s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
                    s.flex_shrink_zero = true;
                    s.descriptor.layout.width = LayoutSizing::Fixed(handle_size);
                    s.descriptor.layout.height = LayoutSizing::Fixed(handle_size);
                }
                let mut grip = Node::icon("grip-vertical", handle_size);
                grip.style.descriptor.text_color = Some(handle_color);
                let mut handle = handle.child(grip);
                // The handle is the pointer source *and* the keyboard
                // pickup, so it has to be a real focus destination: an
                // unfocusable grip is the dead affordance this card
                // removes.
                handle.interaction.focusable = can_reorder;
                // The backend only tracks a focusable node that declares a
                // focus ring, and a keyboard pickup needs a real focus
                // destination, so the two arrive together.
                handle.style.focus = Some(StylePatch {
                    border_color: Some(ctx.theme().resolve_color("color.accent.focusRing")),
                    ..StylePatch::default()
                });
                handle.a11y.role = Some(NodeRole::Button);
                handle.a11y.label = Some(reorder_label(item, i, row_count));
                handle.runtime_id = Some(format!(
                    "editable-list:{}:{}:handle",
                    handlers.instance_id, item.id
                ));
                let mut source = reorder_source(
                    &drag_scope,
                    &item.id,
                    item.label.as_deref().unwrap_or(&item.id),
                );
                source.keyboard_order = Some(i as i32);
                source.instructions =
                    Some("Press space to grab, then arrow keys to move.".to_string());
                attach_source(&mut handle, can_reorder, source);
                row = row.child(handle);
            }

            // Content area: flex-grow, ellipsis overflow.
            let mut content = Node::container();
            {
                let s = &mut content.style;
                // Explicit Row (see switch.rs).
                s.descriptor.layout.direction = LayoutDirection::Row;
                s.descriptor.layout.width = LayoutSizing::Grow;
                s.min_width = Some(0.0);
            }
            let label_text = item
                .label
                .clone()
                .unwrap_or_else(|| format!("Item {}", i + 1));
            let mut label = Node::text(label_text);
            label.style.descriptor.text_color = Some(text_primary);
            label.style.text_size = Some(item_font);
            row = row.child(content.child(label));

            // Remove control: real ghost icon_button (icon `x`, chrome size
            // role). Shown only when editable || removable.
            if show_remove {
                let on_click = handlers.on_remove.as_ref().map(|handler| {
                    let handler = Arc::clone(handler);
                    Arc::new(move || handler(i)) as Arc<dyn Fn() + Send + Sync>
                });
                let remove_btn = icon_button(
                    &IconButtonSpec::new()
                        .with_icon("x")
                        .with_variant(ButtonVariant::Ghost)
                        .with_size(effective_size)
                        .with_size_role(SemanticControlSizeRole::Chrome)
                        .with_density(density)
                        .with_disabled(is_unavailable)
                        .with_aria_label("Remove item"),
                    ctx,
                    on_click,
                );
                let mut slot = Node::container();
                {
                    let s = &mut slot.style;
                    // Explicit Row (see switch.rs).
                    s.descriptor.layout.direction = LayoutDirection::Row;
                    s.flex_shrink_zero = true;
                }
                row = row.child(slot.child(remove_btn));
            }

            // The row is a drop target, so it needs a backend identity of
            // its own; `runtime_id` is what the backend keys elements by.
            row.runtime_id = Some(format!(
                "editable-list:{}:{}:row",
                handlers.instance_id, item.id
            ));
            if spec.is_reorderable && spec.has_embedded_handle {
                let mut source = reorder_source(
                    &drag_scope,
                    &item.id,
                    item.label.as_deref().unwrap_or(&item.id),
                );
                source.keyboard_order = Some(i as i32);
                row.interaction.focusable = can_reorder;
                row.a11y.label = Some(reorder_label(item, i, row_count));
                attach_source(&mut row, can_reorder, source);
            }

            let mut target = reorder_target(
                &drag_scope,
                &item.id,
                item.label.as_deref().unwrap_or(&item.id),
            );
            // Keyboard traversal follows list order, not paint order, so
            // Down from a grabbed row reaches the row below it.
            target.keyboard_order = Some(i as i32);
            let reorder = reorder.clone();
            let values = Arc::clone(&row_values);
            let index = i;
            let count = row_count;
            target.on_drop = Some(Arc::new(move |event| {
                let Some(from) = values.iter().position(|value| *value == event.subject.id) else {
                    return NodeDropCommit::Rejected {
                        reason: Some("That row is no longer in this list".to_string()),
                    };
                };
                let Some(edge) = edge_from_position(&event.intent.position) else {
                    return NodeDropCommit::Rejected {
                        reason: Some("Unknown drop position".to_string()),
                    };
                };
                reorder(from, reorder_destination(from, index, edge, count));
                NodeDropCommit::Committed
            }));
            attach_target(&mut row, can_reorder, target);
            item_list = item_list.child(row);
        }
        root = root.child(item_list);
    }

    // ── Add row (real text_input + primary button primitives) ──
    // Svelte: canAdd = editable && !disabled && under max.

    if spec.can_add() {
        let input = text_input(
            &TextInputSpec::new()
                .with_placeholder(spec.placeholder.clone())
                // The add row's field sits next to an Add button with no
                // visible label of its own.
                .with_aria_label("New item")
                .with_size(effective_size)
                .with_density(density)
                .with_disabled(is_unavailable),
            ctx,
            None,
        );

        let add_btn = button(
            &ButtonSpec::new()
                .with_variant(ButtonVariant::Primary)
                .with_size(effective_size)
                .with_density(density)
                .with_label(spec.add_label.clone())
                // Svelte: add button disabled when input empty/whitespace. No
                // live input value here → render disabled (empty).
                .with_disabled(true),
            ctx,
            None,
        );

        let mut input_slot = Node::container();
        {
            let s = &mut input_slot.style;
            // Explicit Row (see switch.rs).
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.width = LayoutSizing::Grow;
            s.min_width = Some(0.0);
        }
        let mut btn_slot = Node::container();
        {
            let s = &mut btn_slot.style;
            // Explicit Row (see switch.rs).
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.flex_shrink_zero = true;
        }
        let mut add_row = Node::container();
        {
            let s = &mut add_row.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            s.descriptor.layout.spacing.gap = row_gap;
        }
        root = root.child(
            add_row
                .child(input_slot.child(input))
                .child(btn_slot.child(add_btn)),
        );
    }

    // ── Counter (contract: shown only when maxItems is set) ──
    if let Some(max) = spec.max_items {
        let mut counter_row = Node::container();
        {
            let s = &mut counter_row.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.alignment.main = MainAxisAlignment::End;
        }
        let mut counter = Node::text(format!("{row_count}/{max}"));
        counter.style.descriptor.text_color = Some(counter_color);
        counter.style.text_size = Some(label_px);
        root = root.child(counter_row.child(counter));
    }

    // ── Disabled state: list opacity via token (contract §8) ──
    if is_unavailable {
        root.style.descriptor.opacity = ctx.theme().resolve_opacity("state.opacity.disabled");
    }

    if !spec.aria_label.is_empty() {
        root.a11y.label = Some(spec.aria_label.clone());
    }
    root
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_drive_the_counter_and_large_list_warning() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let render = |spec: &EditableListSpec| {
            editable_list(spec, &ctx, EditableListHandlers::new("settings"))
        };
        let mut spec = EditableListSpec {
            is_editable: true,
            max_items: Some(2),
            long_list_threshold: Some(1),
            long_list_warning_text: Some("Review the order before saving".into()),
            ..EditableListSpec::new()
        };
        spec.items = vec![
            EditableListItem::new("first"),
            EditableListItem::new("second"),
        ];

        let node = render(&spec);
        assert!(node.has_text("2/2"));
        assert!(!node.has_text("Add item"));
        let warning = node
            .find(&|node| node.a11y.role == Some(NodeRole::Status))
            .expect("long-list warning");
        assert!(warning.has_text("Review the order before saving"));

        spec.items.pop();
        let node = render(&spec);
        assert!(node.has_text("1/2"));
        assert!(node.has_text("Add item"));
        assert!(!node.has_text("Review the order before saving"));
    }

    #[test]
    fn workflow_chrome_requires_a_handler_and_respects_the_explicit_gate() {
        let theme = crate::test_support::test_theme();
        let ctx = RenderContext::new(&theme);
        let handlers = || EditableListHandlers {
            on_submit: Some(Arc::new(|| {})),
            ..EditableListHandlers::new("settings")
        };
        let spec = EditableListSpec::new();
        assert!(editable_list(&spec, &ctx, handlers()).has_text("Save Order"));

        let dirty = EditableListSpec {
            is_dirty: true,
            ..spec
        };
        assert!(
            !editable_list(&dirty, &ctx, EditableListHandlers::new("settings"))
                .has_text("Save Order")
        );
        let hidden = EditableListSpec {
            shows_workflow_chrome: false,
            ..dirty
        };
        assert!(!editable_list(&hidden, &ctx, handlers()).has_text("Save Order"));
    }
}
