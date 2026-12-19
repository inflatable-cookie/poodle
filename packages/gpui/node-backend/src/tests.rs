//! Pure-logic tests: the color edge and the animation sampler. Element
//! construction itself needs a GPUI app/window and is proven by the native
//! visual gate, not by unit tests.

use super::*;
use poodle_node::{ShadowLayer, ShadowValue};

/// Round-trip a ColorValue through the backend's conversion and back to
/// Rgba; the path must be an sRGB identity (alpha included). This pins the
/// old tier's `resolve_color` behavior: no transfer function anywhere.
#[test]
fn color_is_a_raw_srgb_passthrough() {
    let cases = [
        ColorValue(0.0, 0.0, 0.0, 0.0),
        ColorValue(1.0, 1.0, 1.0, 1.0),
        ColorValue(0.2, 0.4, 0.6, 0.8),
        ColorValue(0.8906, 0.4062, 0.1797, 0.22), // eclipse border.default-ish
    ];
    for c in cases {
        let back: gpui::Rgba = color(c).into();
        assert!(
            (back.r - c.0).abs() < 1e-6
                && (back.g - c.1).abs() < 1e-6
                && (back.b - c.2).abs() < 1e-6
                && (back.a - c.3).abs() < 1e-6,
            "passthrough broke for {c:?}: got {back:?}"
        );
    }
}

fn spin_anim() -> NodeAnimation {
    NodeAnimation::spin("test-spin", 1.0)
}

#[test]
fn sample_property_interpolates_linearly_between_keyframes() {
    let anim = spin_anim(); // Rotate 0.0 @ 0.0 → TAU @ 1.0
    let mid = sample_property(&anim, AnimProperty::Rotate, 0.5).unwrap();
    assert!((mid - std::f32::consts::PI).abs() < 1e-4, "mid = {mid}");
    let start = sample_property(&anim, AnimProperty::Rotate, 0.0).unwrap();
    assert_eq!(start, 0.0);
    let end = sample_property(&anim, AnimProperty::Rotate, 1.0).unwrap();
    assert!((end - std::f32::consts::TAU).abs() < 1e-4);
}

#[test]
fn sample_property_clamps_outside_keyframe_range_and_skips_absent_properties() {
    let anim = NodeAnimation {
        key: "fade".into(),
        keyframes: vec![
            poodle_node::AnimKeyframe {
                at: 0.25,
                values: vec![(AnimProperty::Opacity, 0.2)],
            },
            poodle_node::AnimKeyframe {
                at: 0.75,
                values: vec![(AnimProperty::Opacity, 0.8)],
            },
        ],
        duration_secs: 0.4,
        easing: AnimEasing::Linear,
        loop_mode: AnimLoop::Once,
    };
    assert_eq!(
        sample_property(&anim, AnimProperty::Opacity, 0.0),
        Some(0.2)
    );
    assert_eq!(
        sample_property(&anim, AnimProperty::Opacity, 1.0),
        Some(0.8)
    );
    let mid = sample_property(&anim, AnimProperty::Opacity, 0.5).unwrap();
    assert!((mid - 0.5).abs() < 1e-6, "mid = {mid}");
    assert_eq!(sample_property(&anim, AnimProperty::Rotate, 0.5), None);
}

#[test]
fn tooltip_forces_element_state() {
    let mut node = Node::button("ok");
    assert!(
        !needs_state(&node),
        "a plain unfocusable button does not need element state"
    );
    node.tooltip = Some("Save".into());
    assert!(
        needs_state(&node),
        "a tooltip must take the stateful path so the backend can attach its lifecycle runtime"
    );
    node.tooltip = Some(String::new());
    assert!(!needs_state(&node), "an empty tooltip is not a tooltip");
}

#[test]
fn focusable_nodes_with_a_focus_patch_are_tracked() {
    let mut node = Node::button("grid");
    node.interaction.focusable = true;
    node.id = Some("segmented:grid".into());
    node.runtime_id = Some("segmented:a:option:grid".into());
    assert!(
        !tracks_focus(&node),
        "without a focus patch the backend never creates a retrievable handle"
    );
    node.style.focus = Some(StylePatch {
        border_color: Some(ColorValue(0.3, 0.6, 1.0, 1.0)),
        ..StylePatch::default()
    });
    assert!(tracks_focus(&node));
    assert_eq!(element_id_string(&node), "segmented:a:option:grid");
}

/// A declared focus ring is sufficient for focus tracking on its own — the
/// whole point of the channel: a borderless control with no focus patch still
/// gets a real, retrievable handle, so keyboard entry does not depend on a
/// prior pointer press. Bare `focusable` stays untracked.
#[test]
fn a_declared_focus_ring_is_tracked_and_takes_the_stateful_path() {
    let mut node = Node::button("rerun");
    node.interaction.focusable = true;
    assert!(!tracks_focus(&node));
    node.style.focus_ring = Some(FocusRing {
        color: ColorValue(0.3, 0.6, 1.0, 1.0),
        width: 2.0,
        offset: 2.0,
    });
    assert!(tracks_focus(&node));
    assert!(needs_state(&node));

    // Tracking does not require `focusable`: the ring declares the need.
    let mut ring_only = Node::container();
    ring_only.style.focus_ring = node.style.focus_ring;
    assert!(tracks_focus(&ring_only));
    assert!(needs_state(&ring_only));
}

/// Generated identities belong to one GPUI render thread. A second headless
/// app may reset its own frame while this one is still walking a tree; that
/// must not rewind either counter in this app.
#[test]
fn generated_identity_counters_are_isolated_per_thread() {
    use std::sync::{Arc, Barrier};

    let node = Node::button("proof");
    reset_element_ids();
    assert_eq!(element_id_text(&element_id(&node)), "poodle-node-0");
    assert_eq!(next_gesture_id(), "gesture-0");

    let before_worker_reset = Arc::new(Barrier::new(2));
    let after_main_progress = Arc::new(Barrier::new(2));
    let worker_before = Arc::clone(&before_worker_reset);
    let worker_after = Arc::clone(&after_main_progress);
    let worker = std::thread::spawn(move || {
        let node = Node::button("worker");
        reset_element_ids();
        assert_eq!(element_id_text(&element_id(&node)), "poodle-node-0");
        assert_eq!(next_gesture_id(), "gesture-0");
        worker_before.wait();
        worker_after.wait();
        reset_element_ids();
        assert_eq!(element_id_text(&element_id(&node)), "poodle-node-0");
        assert_eq!(next_gesture_id(), "gesture-0");
    });

    before_worker_reset.wait();
    assert_eq!(element_id_text(&element_id(&node)), "poodle-node-1");
    assert_eq!(next_gesture_id(), "gesture-1");
    after_main_progress.wait();
    worker.join().expect("worker identity proof");

    assert_eq!(element_id_text(&element_id(&node)), "poodle-node-2");
    assert_eq!(next_gesture_id(), "gesture-2");
}

// ── Shadow projection ───────────────────────────────────────────────
// The `BoxShadow` refinement carries drop layers only and `inset_shadow`
// retains the established inset band geometry. These tests pin that split.

/// The ring is its own paint channel: declaring one must not disturb the
/// element's shadow stack (or any other refinement) — composition, not
/// replacement.
#[test]
fn a_focus_ring_leaves_the_shadow_stack_untouched() {
    let mut node = Node::button("ok");
    node.style.shadow_layers = vec![ShadowLayer {
        offset_x: 0.0,
        offset_y: 2.0,
        blur: 8.0,
        spread: 1.0,
        color: ColorValue(0.0, 0.0, 0.0, 0.2),
        inset: false,
    }];
    node.style.focus_ring = Some(FocusRing {
        color: ColorValue(0.3, 0.6, 1.0, 1.0),
        width: 2.0,
        offset: 2.0,
    });
    let mut el = apply_paint(div(), &node);
    let shadows = el
        .style()
        .box_shadow
        .as_ref()
        .expect("the shadow stack still projects with a ring declared");
    assert_eq!(shadows.len(), 1);
    assert_eq!(f32::from(shadows[0].offset.y), 2.0);
}

/// Drop layers project into the shadow refinement exactly. Inset layers do
/// not appear there — not because they are lost, but because
/// `inset_shadow::apply` paints them, which the next tests cover.
#[test]
fn the_shadow_refinement_carries_drop_layers_only() {
    let mut node = Node::button("ok");
    node.style.shadow_layers = vec![
        ShadowLayer {
            offset_x: 0.0,
            offset_y: 2.0,
            blur: 8.0,
            spread: 1.0,
            color: ColorValue(0.0, 0.0, 0.0, 0.2),
            inset: false,
        },
        ShadowLayer {
            offset_x: 0.0,
            offset_y: 1.0,
            blur: 0.0,
            spread: 0.0,
            color: ColorValue(1.0, 1.0, 1.0, 0.4),
            inset: true,
        },
    ];
    let mut el = apply_paint(div(), &node);
    let shadows = el
        .style()
        .box_shadow
        .as_ref()
        .expect("the drop layer projects into the refinement");
    assert_eq!(shadows.len(), 1, "the inset layer is not a drop shadow");
    assert_eq!(f32::from(shadows[0].offset.y), 2.0);
    assert_eq!(f32::from(shadows[0].blur_radius), 8.0);
    assert_eq!(f32::from(shadows[0].spread_radius), 1.0);
}

/// An all-inset stack declares no drop shadow at all, so the refinement stays
/// absent rather than becoming an empty shadow list.
#[test]
fn an_all_inset_shadow_stack_declares_no_drop_shadow() {
    let mut node = Node::button("ok");
    node.style.shadow_layers = vec![ShadowLayer {
        offset_x: 0.0,
        offset_y: 1.0,
        blur: 0.0,
        spread: 0.0,
        color: ColorValue(1.0, 1.0, 1.0, 0.4),
        inset: true,
    }];
    let mut el = apply_paint(div(), &node);
    assert!(
        el.style().box_shadow.is_none(),
        "no drop layer means no shadow refinement"
    );
}

#[test]
fn the_fallback_descriptor_shadow_projects_its_single_drop_layer() {
    let mut node = Node::button("ok");
    node.style.descriptor.shadow = Some(ShadowValue {
        offset_x: 0.0,
        offset_y: 3.0,
        blur: 6.0,
        color: ColorValue(0.0, 0.0, 0.0, 0.3),
    });
    let mut el = apply_paint(div(), &node);
    let shadows = el
        .style()
        .box_shadow
        .as_ref()
        .expect("the descriptor shadow projects into the refinement");
    assert_eq!(shadows.len(), 1);
    assert_eq!(f32::from(shadows[0].offset.y), 3.0);
    assert_eq!(f32::from(shadows[0].spread_radius), 0.0);
}

// ── Inset shadow band geometry (g16.005) ────────────────────────────
//
// Every inset layer Poodle declares has `blur == 0`, which makes a CSS inset
// shadow exactly a solid band inside the padding box. These pin the geometry
// against the five real declarations in `poodle-render`.

fn inset(offset_x: f32, offset_y: f32, spread: f32) -> ShadowLayer {
    ShadowLayer {
        offset_x,
        offset_y,
        blur: 0.0,
        spread,
        color: ColorValue(1.0, 1.0, 1.0, 0.4),
        inset: true,
    }
}

/// Tabs drop target, ListCard highlighted, ActionDiscoveryPanel active: a
/// spread-only layer is an even ring on all four sides.
#[test]
fn a_spread_only_inset_layer_is_an_even_inner_ring() {
    let bands = crate::inset_shadow::band_widths(&inset(0.0, 0.0, 2.0));
    assert_eq!(bands.left, 2.0);
    assert_eq!(bands.right, 2.0);
    assert_eq!(bands.top, 2.0);
    assert_eq!(bands.bottom, 2.0);
}

/// Popover and Accordion: a downward offset with no spread is a band along
/// the TOP inner edge only — the highlight line both contracts declare.
#[test]
fn a_downward_offset_inset_layer_is_a_top_edge_band() {
    let bands = crate::inset_shadow::band_widths(&inset(0.0, 1.0, 0.0));
    assert_eq!(bands.top, 1.0);
    assert_eq!(bands.bottom, 0.0, "a negative band never paints");
    assert_eq!(bands.left, 0.0);
    assert_eq!(bands.right, 0.0);
}

/// ListCard active: a leading-edge bar, clipped by the card's radius. That
/// clipping is why the contract uses an inset shadow rather than a child.
#[test]
fn a_rightward_offset_inset_layer_is_a_leading_edge_band() {
    let bands = crate::inset_shadow::band_widths(&inset(3.0, 0.0, 0.0));
    assert_eq!(bands.left, 3.0);
    assert_eq!(bands.right, 0.0);
    assert_eq!(bands.top, 0.0);
    assert_eq!(bands.bottom, 0.0);
}

/// The other three directions, so the derivation is pinned rather than the
/// two shapes that happen to exist today.
#[test]
fn inset_band_widths_follow_the_shadow_rect_in_every_direction() {
    let up = crate::inset_shadow::band_widths(&inset(0.0, -1.5, 0.0));
    assert_eq!(up.bottom, 1.5);
    assert_eq!(up.top, 0.0);

    let left = crate::inset_shadow::band_widths(&inset(-4.0, 0.0, 0.0));
    assert_eq!(left.right, 4.0);
    assert_eq!(left.left, 0.0);

    // Offset and spread combine: the shadow rect moves AND shrinks, so the
    // near side grows by both and the far side by their difference.
    let both = crate::inset_shadow::band_widths(&inset(0.0, 2.0, 1.0));
    assert_eq!(both.top, 3.0);
    assert_eq!(both.bottom, 0.0, "spread 1 - offset 2 clamps at zero");

    let offset_smaller = crate::inset_shadow::band_widths(&inset(0.0, 1.0, 3.0));
    assert_eq!(offset_smaller.top, 4.0);
    assert_eq!(offset_smaller.bottom, 2.0);
}

#[test]
fn gpui_animation_maps_loop_modes_and_easing() {
    let mut once = spin_anim();
    once.loop_mode = AnimLoop::Once;
    assert!(gpui_animation(&once).oneshot);

    let mut looping = spin_anim();
    looping.loop_mode = AnimLoop::Loop;
    assert!(!gpui_animation(&looping).oneshot);

    // PingPong degrades to Loop because GPUI only exposes repeating playback.
    let mut pingpong = spin_anim();
    pingpong.loop_mode = AnimLoop::PingPong;
    assert!(!gpui_animation(&pingpong).oneshot);

    // Easing endpoints stay pinned regardless of the curve.
    let mut eased = spin_anim();
    eased.easing = AnimEasing::EaseInOut;
    let a = gpui_animation(&eased);
    assert!(((a.easing)(0.0) - 0.0).abs() < 1e-6);
    assert!(((a.easing)(1.0) - 1.0).abs() < 1e-6);
    assert!(((a.easing)(0.5) - 0.5).abs() < 1e-6);
}

// ── g16.008 painted text-state identity ────────────────────────────────────

fn caret_text(id: &str, content: &str) -> Node {
    let mut node = Node::text(content).with_caret(
        (0, 0),
        ColorValue(1.0, 1.0, 1.0, 1.0),
        ColorValue(0.3, 0.6, 1.0, 0.4),
    );
    node.id = Some(id.to_owned());
    node
}

/// Transient text state and undo history are keyed by the node that *paints*
/// the value, and the two shapes disagree about which node that is: a
/// composite field paints a derived value child, a childless input paints
/// itself. Keys and focus land on the root in both cases, so the root has to
/// resolve the difference — in one helper, from the tree's own shape.
#[test]
fn the_painted_text_key_follows_the_node_that_draws_the_value() {
    // Composite field: affixes and a counter around a derived value child.
    let mut composite = Node::input("kick", "Name it");
    composite.id = Some("poodle-input-name".into());
    composite = composite
        .child(Node::icon("search", 12.0))
        .child(caret_text("poodle-input-name-value", "kick"))
        .child(Node::text("4/6"));
    assert_eq!(
        input_text::painted_key(&composite, "poodle-input-name"),
        "poodle-input-name-value",
        "the value child paints, so it owns the measured line and the history"
    );

    // Childless input: native EditableLabel's editing field, which draws its
    // own value. Deriving `-value` here addressed a node that never existed.
    let mut childless = Node::input("kick", "Name it");
    childless.id = Some("track-label".into());
    assert_eq!(
        input_text::painted_key(&childless, "track-label"),
        "track-label",
        "a childless input is its own painted value node"
    );

    // Nothing paints a value: the root id is the only honest answer, and no
    // state is recorded under it either.
    let mut inert = Node::container();
    inert.id = Some("code-input-row".into());
    let inert = inert.child(Node::text("1")).child(Node::text("2"));
    assert_eq!(
        input_text::painted_key(&inert, "code-input-row"),
        "code-input-row"
    );
}

/// The helper resolves an element id the way the rest of the backend does, so
/// a runtime-stamped value node is addressed by the id it actually painted
/// under rather than by the `-value` naming convention.
#[test]
fn the_painted_text_key_uses_the_element_id_the_backend_paints_under() {
    let mut value = caret_text("row-value", "kick");
    value.runtime_id = Some("list:row-7:value".into());
    let mut field = Node::input("kick", "");
    field.id = Some("row".into());
    let field = field.child(value);
    assert_eq!(input_text::painted_key(&field, "row"), "list:row-7:value");

    // A multiline value falls back to the plain wrapped text child, which
    // measures nothing — so it is not a painted text node.
    let mut multiline = Node::input("one\ntwo", "");
    multiline.id = Some("body".into());
    assert_eq!(input_text::painted_key(&multiline, "body"), "body");
}

/// `forget` is the blur reset. It drops everything that describes the field
/// as it is being edited, and keeps the undo history, which reaches back
/// across a focus excursion for as long as the field is mounted.
#[test]
fn blur_clears_transient_text_state_and_keeps_undo_history() {
    let id = "blur-reset-field";
    input_text::record(id, "kick", (4, 4));
    input_text::record(id, "kicks", (5, 5));
    input_text::set_marked(id, (0, 2));
    input_text::set_composing(id, "ki".to_owned());
    let before = painted_text_state_for(id);
    assert!(before.history && before.marked && before.composing);

    input_text::forget(id);
    let after = painted_text_state_for(id);
    assert_eq!(
        after,
        PaintedTextState {
            history: true,
            ..PaintedTextState::default()
        },
        "blur clears the transient entries and nothing else"
    );
    assert_eq!(
        input_text::undo(id).map(|snapshot| snapshot.value),
        Some("kick".to_owned()),
        "history survives the focus excursion"
    );
}

#[test]
fn tooltip_contract_delay_is_300ms() {
    assert_eq!(
        crate::tooltip::TOOLTIP_DELAY,
        std::time::Duration::from_millis(300),
        "Poodle tooltip open delay contract is exactly 300ms"
    );
}

#[test]
fn tooltip_state_reset_increments_generation_and_clears_fields() {
    let mut state = crate::tooltip::WindowTooltipState {
        target_id: Some("target-1".into()),
        text: Some("Tooltip text".into()),
        target_bounds: Some(gpui::Bounds {
            origin: gpui::point(gpui::px(10.0), gpui::px(20.0)),
            size: gpui::size(gpui::px(100.0), gpui::px(40.0)),
        }),
        bubble: None,
        on_open_change: None,
        generation: 41,
        is_visible: true,
        is_hovered: true,
        is_focused: true,
        painted_this_frame: true,
        task: None,
    };

    state.reset();

    assert_eq!(state.target_id, None);
    assert_eq!(state.text, None);
    assert_eq!(state.target_bounds, None);
    assert!(state.bubble.is_none());
    assert!(state.on_open_change.is_none());
    assert_eq!(state.generation, 42);
    assert!(!state.is_visible);
    assert!(!state.is_hovered);
    assert!(!state.is_focused);
    assert!(!state.painted_this_frame);
    assert!(state.task.is_none());
}

fn drop_target_node(id: &str) -> Node {
    let mut node = Node::container();
    node.interaction.drop_target = Some(poodle_node::NodeDropTarget::new(id, "item", id));
    node
}

/// Children used to re-enter the public `to_gpui` pre-walk, resetting nested
/// drop-target depth to zero. The private recursion entry walks once per tree.
#[test]
fn a_to_gpui_prewalk_runs_once_per_tree_and_keeps_nested_drop_depth() {
    let inner = drop_target_node("inner");
    let mut outer = drop_target_node("outer");
    outer = outer.child(inner).child(Node::text("leaf"));
    let mut root = Node::container();
    root = root.child(outer).child(Node::text("sibling"));

    let _ = take_to_gpui_prewalks();
    let controller = DragDropController::new();
    let _tree = drag_drop_provider(&controller, || div().child(to_gpui(&root)));

    assert_eq!(
        take_to_gpui_prewalks(),
        1,
        "the public pre-walk must run once for the tree, not once per node"
    );
    assert_eq!(controller.drop_target_depth("outer"), Some(0));
    assert_eq!(
        controller.drop_target_depth("inner"),
        Some(1),
        "a nested drop target must keep the depth the outer walk recorded"
    );
}

struct OverlayMount {
    node: Node,
    nested_host: Option<(f32, f32, f32, f32)>,
}

impl gpui::Render for OverlayMount {
    fn render(
        &mut self,
        window: &mut gpui::Window,
        cx: &mut gpui::Context<Self>,
    ) -> impl gpui::IntoElement {
        let handle = window.window_handle();
        overlay_frame_begin_for(handle, cx);
        cx.defer(move |_| overlay_frame_end_for(handle));
        reset_element_ids();
        let tree = if let Some((left, top, width, height)) = self.nested_host {
            // CommandPalette hosts `dialog()` as a to_gpui root inside a sized
            // relative slot. Window-filling that root would spill the mount.
            div().size_full().child(
                div()
                    .absolute()
                    .left(px(left))
                    .top(px(top))
                    .w(px(width))
                    .h(px(height))
                    .child(to_gpui(&self.node)),
            )
        } else {
            div().size_full().child(to_gpui(&self.node))
        };
        attach_overlay_host(tree, handle)
    }
}

fn dialog_like_backdrop(surface: Node) -> Node {
    let mut backdrop = Node::container();
    backdrop.id = Some("backdrop".into());
    backdrop.runtime_id = Some("backdrop".into());
    backdrop.style.overlay = true;
    backdrop.position = NodePosition::Absolute {
        top: Some(0.0),
        left: Some(0.0),
        right: Some(0.0),
        bottom: Some(0.0),
    };
    backdrop.style.descriptor.background = Some(ColorValue(0.0, 0.0, 0.0, 0.5));
    backdrop.style.descriptor.layout.direction = LayoutDirection::Row;
    backdrop.style.descriptor.layout.alignment.main = MainAxisAlignment::Center;
    backdrop.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
    backdrop.child(surface)
}

fn run_headless(body: impl FnOnce(&mut gpui::TestAppContext)) {
    reset_focus_registry();
    let mut cx = gpui::TestAppContext::single();
    body(&mut cx);
    cx.dispatcher.run_until_parked();
    cx.background_executor.forbid_parking();
    cx.quit();
    cx.dispatcher.run_until_parked();
}

fn paint_mount(cx: &mut gpui::VisualTestContext, root: &gpui::Entity<OverlayMount>) {
    root.update(cx, |_root, cx| cx.notify());
    cx.update(|window, cx| {
        window.refresh();
        let _ = window.draw(cx);
    });
    cx.run_until_parked();
}

/// Before: Absolute inset-0 used the sibling row as containing block, so the
/// backdrop collapsed to the trigger height. After: an overlay+inset-0 that
/// shares a parent with an in-flow sibling layouts against the window viewport.
#[test]
fn a_dialog_backdrop_covers_the_window_with_a_sibling_trigger_mounted() {
    run_headless(|cx| {
        let mut trigger = Node::container();
        trigger.id = Some("trigger".into());
        trigger.runtime_id = Some("trigger".into());
        trigger.style.descriptor.layout.width = LayoutSizing::Fixed(80.0);
        trigger.style.descriptor.layout.height = LayoutSizing::Fixed(32.0);

        let mut surface = Node::container();
        surface.id = Some("surface".into());
        surface.runtime_id = Some("surface".into());
        surface.style.descriptor.layout.width = LayoutSizing::Fixed(120.0);
        surface.style.descriptor.layout.height = LayoutSizing::Fixed(80.0);

        let mut row = Node::container();
        row.style.descriptor.layout.direction = LayoutDirection::Row;
        row = row.child(trigger).child(dialog_like_backdrop(surface));

        let (root, cx) = cx.add_window_view(|window, _cx| {
            window.refresh();
            OverlayMount {
                node: row,
                nested_host: None,
            }
        });
        paint_mount(cx, &root);

        let viewport = cx.update(|window, _| window.viewport_size());
        let backdrop = bounds_for("backdrop").expect("backdrop painted");
        let trigger = bounds_for("trigger").expect("trigger painted");
        let surface = bounds_for("surface").expect("surface painted");

        assert_eq!(f32::from(backdrop.origin.x), 0.0);
        assert_eq!(f32::from(backdrop.origin.y), 0.0);
        assert_eq!(f32::from(backdrop.size.width), f32::from(viewport.width));
        assert_eq!(f32::from(backdrop.size.height), f32::from(viewport.height));
        assert!(
            f32::from(trigger.size.height) < f32::from(viewport.height) / 2.0,
            "the sibling trigger must stay its own row, not the backdrop containing block: trigger={trigger:?} viewport={viewport:?}"
        );
        assert!(
            f32::from(surface.origin.x) >= f32::from(backdrop.origin.x)
                && f32::from(surface.origin.y) >= f32::from(backdrop.origin.y)
                && f32::from(surface.origin.x) + f32::from(surface.size.width)
                    <= f32::from(backdrop.origin.x) + f32::from(backdrop.size.width)
                && f32::from(surface.origin.y) + f32::from(surface.size.height)
                    <= f32::from(backdrop.origin.y) + f32::from(backdrop.size.height),
            "surface {surface:?} must sit on the window-sized backdrop {backdrop:?}"
        );
    });
}

/// CommandPalette converts `dialog()` as a `to_gpui` root inside a sized host
/// slot. Window-filling every overlay+inset-0 spilled those roots across the
/// mount; a conversion root with no in-flow sibling stays in the host.
#[test]
fn a_dialog_root_overlay_stays_inside_its_host_slot() {
    run_headless(|cx| {
        let mut surface = Node::container();
        surface.id = Some("surface".into());
        surface.runtime_id = Some("surface".into());
        surface.style.descriptor.layout.width = LayoutSizing::Fixed(80.0);
        surface.style.descriptor.layout.height = LayoutSizing::Fixed(40.0);

        let (root, cx) = cx.add_window_view(|window, _cx| {
            window.refresh();
            OverlayMount {
                node: dialog_like_backdrop(surface),
                nested_host: Some((32.0, 48.0, 200.0, 120.0)),
            }
        });
        paint_mount(cx, &root);

        let viewport = cx.update(|window, _| window.viewport_size());
        let backdrop = bounds_for("backdrop").expect("backdrop painted");
        assert_eq!(f32::from(backdrop.origin.x), 32.0);
        assert_eq!(f32::from(backdrop.origin.y), 48.0);
        assert_eq!(f32::from(backdrop.size.width), 200.0);
        assert_eq!(f32::from(backdrop.size.height), 120.0);
        assert!(
            f32::from(backdrop.size.width) < f32::from(viewport.width),
            "a conversion-root overlay must not fill the window: backdrop={backdrop:?} viewport={viewport:?}"
        );
    });
}

/// An SVG icon that opts in with its own hover text patch, under a
/// container whose hover patch carries a text colour, takes that tint as
/// a group hover tied to the container's hitbox — so it follows anywhere
/// over the container, not just over the icon's own bounds (GPUI SVG
/// tint does not inherit ancestor text style). The opt-in scopes the
/// carry: a patchless icon under a hovered container declares nothing
/// and keeps its explicit colour, as does an opted-in icon with no
/// hovered ancestor or a disabled icon.
#[test]
fn ancestor_hover_text_colour_is_carried_to_a_descendant_icon() {
    let hover_red = || {
        Some(StylePatch {
            text_color: Some(ColorValue(1.0, 0.0, 0.0, 1.0)),
            ..StylePatch::default()
        })
    };
    let icon = || {
        let mut icon = Node::icon("file-text", 12.0);
        icon.style.descriptor.text_color = Some(ColorValue(0.0, 0.0, 1.0, 1.0));
        icon
    };

    // Nearest ancestor entry wins, and a disabled ancestor contributes none.
    let mut row = Node::container();
    row.id = Some("row".into());
    row.style.hover = hover_red();
    let entry = hover_group_entry(&row, "row");
    assert_eq!(
        entry,
        Some(("row".to_owned(), ColorValue(1.0, 0.0, 0.0, 1.0)))
    );
    row.interaction.disabled = true;
    assert_eq!(hover_group_entry(&row, "row"), None);

    // Conversion of a hovered container with a patchless icon records
    // nothing: the carry is opt-in, so every other component's icon keeps
    // its explicit colour under an ancestor hover.
    let mut hovered = Node::container();
    hovered.style.hover = hover_red();
    hovered = hovered.child(icon());
    begin_probe_capture();
    let _ = to_gpui(&hovered);
    assert!(
        !take_probe_capture().contains(&"surface.state-patches.hover-inherited-icon"),
        "a patchless icon must not gain a group hover from its ancestor"
    );

    // An opted-in icon (its own hover text patch) under a hovered
    // container records the group hover on the icon leaf.
    let mut opted = Node::container();
    opted.style.hover = hover_red();
    let mut opted_icon = icon();
    opted_icon.style.hover = hover_red();
    let opted = opted.child(opted_icon);
    begin_probe_capture();
    let _ = to_gpui(&opted);
    let channels = take_probe_capture();
    assert!(
        channels.contains(&"surface.state-patches.hover-inherited-icon"),
        "an opted-in icon must receive its hover tint as a group hover: {channels:?}"
    );
    assert!(
        nearest_hover_group().is_none(),
        "the scope stack must be balanced after conversion"
    );

    // Opted in, but no ancestor hover patch registers a group: nothing is
    // carried (the icon keeps its own-hover path over its own bounds).
    let plain = Node::container().child({
        let mut patched = icon();
        patched.style.hover = hover_red();
        patched
    });
    begin_probe_capture();
    let _ = to_gpui(&plain);
    assert!(
        !take_probe_capture().contains(&"surface.state-patches.hover-inherited-icon"),
        "an opted-in icon without a hovered ancestor must not gain a group hover"
    );

    // A disabled opted-in icon keeps its baked style.
    let mut disabled = Node::container();
    disabled.style.hover = hover_red();
    let mut disabled_icon = icon();
    disabled_icon.style.hover = hover_red();
    disabled_icon.interaction.disabled = true;
    let disabled = disabled.child(disabled_icon);
    begin_probe_capture();
    let _ = to_gpui(&disabled);
    assert!(
        !take_probe_capture().contains(&"surface.state-patches.hover-inherited-icon"),
        "a disabled icon must not gain a group hover"
    );
}

/// A nested public conversion must not clear the outer conversion's hover
/// scope. Host compositions convert subtrees with `to_gpui` while an outer
/// conversion is in flight — the tracked-scroll adapter converts its
/// content that way, as tooltip and measured-node hosts do from paint. The
/// outer conversion is held open here with the same guard and scope push
/// `apply_shared` performs for a hovered container; the nested call then
/// runs through the tracked-scroll path, with an opted-in icon inside it
/// and another after it, still under the outer hovered ancestor. A
/// clear-on-entry regression empties the scope at the nested call and
/// loses both icons' group hovers.
#[test]
fn nested_conversion_keeps_the_outer_hover_scope() {
    let hover_red = || {
        Some(StylePatch {
            text_color: Some(ColorValue(1.0, 0.0, 0.0, 1.0)),
            ..StylePatch::default()
        })
    };
    let opted_icon = || {
        let mut icon = Node::icon("file-text", 12.0);
        icon.style.descriptor.text_color = Some(ColorValue(0.0, 0.0, 1.0, 1.0));
        icon.style.hover = hover_red();
        icon
    };

    let mut outer = Node::container();
    outer.id = Some("outer-row".into());
    outer.style.hover = hover_red();
    let outer_entry = hover_group_entry(&outer, "outer-row").expect("hovered outer row");
    let _outer_guard = HoverConversionGuard::new();
    HOVER_GROUP_SCOPE.with(|scope| scope.borrow_mut().push(outer_entry));

    // Inside the nested tracked-scroll conversion: its content converts
    // through public `to_gpui` at depth 2.
    let state = TrackedScrollState::new();
    let content = Node::container().child(opted_icon());
    let jump = Node::container();
    begin_probe_capture();
    let _region = tracked_vertical_scroll(
        &content,
        &jump,
        &state,
        TrackedScrollOptions {
            viewport_id: "nested-viewport",
            jump_id: "nested-jump",
            pin_threshold: 24.0,
            auto_follow: false,
            is_empty: true,
        },
    );
    let inside = take_probe_capture();
    assert!(
        inside.contains(&"surface.state-patches.hover-inherited-icon"),
        "the opted-in icon inside the nested conversion must keep the outer group: {inside:?}"
    );

    // After the nested call, still inside the outer conversion: the outer
    // entry must still be the nearest hover group.
    assert_eq!(
        nearest_hover_group().map(|(group, _)| group),
        Some("outer-row".to_owned()),
        "the nested conversion must not clear the outer hover scope"
    );
    begin_probe_capture();
    let _after = to_gpui(&Node::container().child(opted_icon()));
    let after = take_probe_capture();
    assert!(
        after.contains(&"surface.state-patches.hover-inherited-icon"),
        "the opted-in icon after the nested conversion must keep the outer group: {after:?}"
    );

    // Balance: pop the outer entry as `apply_shared` would, end the guard,
    // and the depth counter returns to zero.
    HOVER_GROUP_SCOPE.with(|scope| {
        scope.borrow_mut().pop();
    });
    drop(_outer_guard);
    assert_eq!(
        HOVER_CONVERSION_DEPTH.with(|depth| depth.get()),
        0,
        "conversion depth must balance after nested conversions"
    );
    assert!(
        nearest_hover_group().is_none(),
        "the hover scope must be empty after the outer conversion ends"
    );
}
