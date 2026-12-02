//! Headless native specimen probe (g15.026) — test-only module.
//!
//! Mounts the production [`PreviewRoot`] on GPUI's in-memory test platform
//! (`TestAppContext` / `VisualTestContext`) and walks
//! `component_registry::CANONICAL_COMPONENTS` directly. Every portable
//! catalogue route must paint a real specimen card, never the
//! `missing_specimen` fallback, and every `Sizes` / `Densities` tab the
//! mounted page advertises must open its pane through real pointer input.
//!
//! This is construction evidence only. It claims nothing about visual parity,
//! arbitrary component interaction, teaching quality, or horizontal overflow;
//! those keep their existing owners (`regressions:native`, the screen-clear
//! review children, and the deferred visual lane).
//!
//! Observation uses GPUI's test-only `debug_selector` markers, which compile
//! to no-ops outside `test-support` builds. Nothing here is a published API.
//!
//! Each route gets a fresh window and root so route and retained specimen
//! state stay isolated; only the `TestAppContext` is reused.

// Explicit imports only: a glob would pull in gpui's `test` proc macro and
// shadow the built-in `#[test]` used by this binary.
// Same discipline as `file_pick_tests` in `main.rs`.
use crate::component_registry::CANONICAL_COMPONENTS;
use crate::style_bridge::color_to_hsla;
use crate::{parse_cli_args, schedule_interaction, wait_for_driver, CliArgs};
use crate::{specimens, PreviewRoot};
use gpui::{
    div, point, px, size, AnyElement, App, AppContext, Bounds, IntoElement, Modifiers, Pixels,
    Size, TestAppContext, VisualTestContext, WindowBounds, WindowOptions,
};
use poodle_adapter::ThemeProvider;
use poodle_gpui_node_backend::bounds_for;
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::mpsc;
use std::sync::RwLock;
use std::time::{Duration, Instant};

// The catalogue's portable-route denominator comes from the generated
// registry itself (`CANONICAL_COMPONENTS.len()`), so a planted portable
// component moves the probe count with no edit here. The web-only
// `MeterSurface` (spec 068) is the single native `n/a` and must never join
// this list.

// The sweep's budget is work, not wall-clock: `record_shard_budget` passes a
// shard when every route in its slice constructed a real specimen and records
// the elapsed time only as evidence. The old two-minute wall-clock ceiling
// failed shards that had built every route because a neighbouring board held
// the machine; the QA board's own per-task timeout still bounds a genuine
// hang.

/// Parallel sweep shards; each runs its own test context on its own thread.
const SWEEP_SHARDS: usize = 4;

/// Exclusion between test threads that render node trees.
///
/// `poodle-gpui-node-backend`'s generated element-id counter is a process
/// global, restarted once per rendered frame by `reset_element_ids`. Two test
/// threads rendering at the same time interleave their resets, so a control
/// that declares no id can take a different `ElementId` between a press and
/// its release — and gpui, which keys the pending mouse-down by that id,
/// silently drops the click. The sweep never clicks a node-backed control, so
/// its shards share this lock; a test that does takes it exclusively.
static NODE_TREE_RENDER: RwLock<()> = RwLock::new(());

/// Share the render lock. Poisoning is irrelevant here — the guard carries no
/// data, and a panicking shard has already failed its own test.
fn shared_render_guard() -> std::sync::RwLockReadGuard<'static, ()> {
    NODE_TREE_RENDER.read().unwrap_or_else(|e| e.into_inner())
}

// Test-only debug selectors, mirrored by the markers in `specimens/mod.rs`
// and `specimens/specimen_layout.rs`.
const CARD: &str = "specimen-card";
const MISSING: &str = "specimen-missing";
const EXAMPLES_TAB: &str = "specimen-tab-examples";
const SIZES_TAB: &str = "specimen-tab-sizes";
const DENSITIES_TAB: &str = "specimen-tab-densities";
const SIZES_PANE: &str = "specimen-pane-sizes";
const DENSITIES_PANE: &str = "specimen-pane-densities";

/// The audit's narrow width. The height keeps the page header, the tab strip,
/// and the top of each axis pane inside the virtualized page list's painted
/// range. The probe proves construction at 768px, not that content avoids
/// horizontal overflow.
fn probe_viewport() -> Size<Pixels> {
    size(px(768.0), px(1200.0))
}

/// Open a fresh window already at the probe viewport with the route selected
/// before the first draw, so the window never pays for the catalogue landing
/// page or a resize redraw.
///
/// A fresh window and root keep route selectors and retained specimen state
/// isolated — no specimen's tab or toggle can leak into another route.
///
/// The caller must close the window with [`close_route_window`] once the
/// route's assertions are done: a live window keeps its `PreviewRoot`
/// rendering, and leaked route windows are what made a later mount's first
/// draw non-terminating (g18.033).
fn open_route_window(
    app: &TestAppContext,
    slug: &str,
) -> (gpui::Entity<PreviewRoot>, VisualTestContext) {
    open_route_window_with_capture(app, slug, false)
}

fn open_capture_route_window(
    app: &TestAppContext,
    slug: &str,
) -> (gpui::Entity<PreviewRoot>, VisualTestContext) {
    open_route_window_with_capture(app, slug, true)
}

fn open_route_window_with_capture(
    app: &TestAppContext,
    slug: &str,
    specimen_capture: bool,
) -> (gpui::Entity<PreviewRoot>, VisualTestContext) {
    let root_holder: Rc<RefCell<Option<gpui::Entity<PreviewRoot>>>> = Rc::default();
    let captured_root = Rc::clone(&root_holder);
    let slug = slug.to_string();
    let frame = crate::specimen_capture_frame();
    let window_size = if specimen_capture {
        size(px(frame.logical_width), px(frame.logical_height))
    } else {
        probe_viewport()
    };
    let window = app.update(|app| {
        app.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds {
                    origin: point(px(0.0), px(0.0)),
                    size: window_size,
                })),
                focus: !specimen_capture,
                ..Default::default()
            },
            move |_window, cx| {
                let root = cx.new(|cx| {
                    let mut root = PreviewRoot::new(cx);
                    root.state.active_component_slug = Some(slug);
                    root.state.specimen_capture = specimen_capture;
                    root
                });
                *captured_root.borrow_mut() = Some(root.clone());
                root
            },
        )
        .expect("probe window opens")
    });
    let root = root_holder
        .borrow_mut()
        .take()
        .expect("probe root captured");
    (root, VisualTestContext::from_window(window.into(), app))
}

#[test]
fn specimen_capture_builds_only_the_examples_frame_without_shell_nodes() {
    let _shared = shared_render_guard();
    let app = TestAppContext::single();
    let (_root, mut cx) = open_capture_route_window(&app, "button");
    settle(&mut cx);

    let frame = cx
        .debug_bounds("specimen-capture-frame")
        .expect("specimen capture frame paints");
    let expected = crate::specimen_capture_frame();
    assert_eq!(f32::from(frame.size.width), expected.logical_width);
    assert_eq!(f32::from(frame.size.height), expected.logical_height);
    assert!(
        cx.debug_bounds(CARD).is_some(),
        "the button specimen paints"
    );
    assert!(cx.debug_bounds("specimen-card-title").is_none());
    assert!(cx.debug_bounds("specimen-pane-examples").is_some());
    assert!(cx.debug_bounds("specimen-tab-examples").is_none());
    for selector in [
        "preview-shell-root",
        "preview-shell-topbar",
        "preview-shell-controls",
        "preview-shell-sidebar",
    ] {
        assert!(
            cx.debug_bounds(selector).is_none(),
            "{selector} is absent in capture mode"
        );
    }

    close_route_window(&mut cx);
}

fn capture_args(slug: &str, extra: &[&str]) -> CliArgs {
    let args = ["--capture-mode", "specimen", "--component", slug]
        .into_iter()
        .chain(extra.iter().copied())
        .map(str::to_owned)
        .collect::<Vec<_>>();
    parse_cli_args(&args).expect("capture args parse")
}

fn run_capture_driver(cx: &mut VisualTestContext, cli: &CliArgs) {
    assert!(cli.one_shot());
    let (completion, finished) = mpsc::channel();
    cx.update(|window, app| schedule_interaction(window, app, cli, completion));
    cx.run_until_parked();
    wait_for_driver(&finished, Duration::ZERO, cli.screenshot.is_some())
        .expect("one-shot driver succeeds without a display frame");
}

#[test]
fn specimen_capture_paints_rest_hover_and_held_press() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    let (root, mut cx) = open_capture_route_window(&app, "icon-button");

    for (state, token) in [
        ("rest", "color.accent.base"),
        ("hover", "color.accent.hover"),
        ("rest", "color.accent.base"),
        ("press", "color.accent.active"),
    ] {
        run_capture_driver(
            &mut cx,
            &capture_args("icon-button", &["--capture-state", state]),
        );
        cx.update(|window, app| {
            let center = bounds_for("specimen-icon-button-add")
                .expect("capture target painted")
                .center()
                .scale(window.scale_factor());
            let expected = color_to_hsla(root.read(app).state.theme.resolve_color(token));
            assert!(
                window.painted_quads().iter().any(|quad| {
                    quad.bounds.contains(&center) && quad.background.as_solid() == Some(expected)
                }),
                "{state} paints {token} under the icon button",
            );
        });
    }

    close_route_window(&mut cx);
}

#[test]
fn specimen_capture_targets_the_supported_controls() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    for (slug, target) in [
        ("menu", "menu-item:new"),
        ("select", "select:select-custom:trigger"),
        ("tabs", "tabs:specimen-card-default:tab:features"),
        ("icon-button", "specimen-icon-button-add"),
        ("sidebar-nav", "sidebar-nav-button"),
        ("tree", "capture-tree-src"),
        ("breadcrumbs", "capture-breadcrumbs-home"),
    ] {
        let (_root, mut cx) = open_capture_route_window(&app, slug);
        for state in ["hover", "press"] {
            run_capture_driver(&mut cx, &capture_args(slug, &["--capture-state", state]));
            let bounds = bounds_for(target).unwrap_or_else(|| panic!("{target} must paint"));
            assert_eq!(
                cx.update(|window, _| window.mouse_position()),
                bounds.center(),
                "{slug} {state} targets {target}",
            );
        }
        close_route_window(&mut cx);
    }
}

#[test]
fn specimen_capture_paints_open_menu_and_select_popups() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    for (slug, popup) in [
        ("menu", "menu-item:new"),
        ("select", "select:select-custom:listbox"),
    ] {
        let (_root, mut cx) = open_capture_route_window(&app, slug);
        settle(&mut cx);
        assert!(bounds_for(popup).is_none());
        let cli = capture_args(slug, &["--capture-state", "popup-open"]);
        for _ in 0..2 {
            run_capture_driver(&mut cx, &cli);
            assert!(bounds_for(popup).is_some(), "{slug} popup paints");
        }
        close_route_window(&mut cx);
    }
}

#[test]
fn print_state_alone_finishes_without_a_display_frame() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    let (root, mut cx) = open_capture_route_window(&app, "menu");
    cx.update(|_, app| {
        root.update(app, |root, _| {
            root.state
                .specimens
                .toggles
                .insert("menu-file-open".to_owned(), true);
        });
    });
    for extra in [&["--print-state"][..], &["--print-state", "menu-"]] {
        run_capture_driver(&mut cx, &capture_args("menu", extra));
    }
    close_route_window(&mut cx);
}

/// Let queued work land, then flush once more so any state it dirtied is
/// drawn into the rendered frame before assertions read it.
fn settle(cx: &mut VisualTestContext) {
    cx.run_until_parked();
    cx.update(|window, app| {
        window.refresh();
        let _ = window.draw(app);
    });
    cx.run_until_parked();
}

/// Close a route's window once its assertions are done.
///
/// gpui's effect loop redraws every live window until none is dirty, and each
/// drawn `PreviewRoot` registers work for the next pass. Because the probe
/// opens a window per route and never closed them, a shard accumulated live
/// windows until a later mount's first draw looped forever (the g18.033
/// non-termination: `sample` showed repeated `Window::draw` under
/// `open_route_window`). Closing the route's window keeps at most one mounted
/// at a time; the window's root and `debug_bounds` are per-window, so nothing
/// the probe asserts is lost.
fn close_route_window(cx: &mut VisualTestContext) {
    cx.update(|window, _app| window.remove_window());
}

/// The route painted a real specimen card and did not reach the fallback.
fn assert_real_specimen(cx: &mut VisualTestContext, slug: &str) {
    assert!(
        cx.debug_bounds(CARD).is_some(),
        "{slug}: route did not paint a specimen card"
    );
    assert!(
        cx.debug_bounds(MISSING).is_none(),
        "{slug}: route reached the missing_specimen fallback"
    );
}

/// Open every advertised axis tab through GPUI's real pointer event path and
/// assert its pane paints, returning to `Examples` before advancing. Returns
/// the `(sizes, densities)` tab counts discovered on the mounted page.
fn exercise_axis_tabs(cx: &mut VisualTestContext, slug: &str) -> (usize, usize) {
    let mut counts = (0, 0);
    for (tab, pane) in [(SIZES_TAB, SIZES_PANE), (DENSITIES_TAB, DENSITIES_PANE)] {
        let Some(bounds) = cx.debug_bounds(tab) else {
            continue;
        };
        cx.simulate_click(bounds.center(), Modifiers::none());
        settle(cx);
        assert!(
            cx.debug_bounds(pane).is_some(),
            "{slug}: clicking {tab} did not paint {pane}"
        );
        if tab == SIZES_TAB {
            counts.0 += 1;
        } else {
            counts.1 += 1;
        }
        let examples = cx
            .debug_bounds(EXAMPLES_TAB)
            .unwrap_or_else(|| panic!("{slug}: Examples tab missing after {tab}"));
        cx.simulate_click(examples.center(), Modifiers::none());
        settle(cx);
    }
    counts
}

/// Seam proof 1: an ordinary route mounts through the production
/// `PreviewRoot` and paints a real specimen card, not the fallback.
#[test]
fn ordinary_route_constructs_a_real_specimen_card() {
    let _shared = shared_render_guard();
    let app = TestAppContext::single();
    let (_root, mut cx) = open_route_window(&app, "region");
    settle(&mut cx);
    assert_real_specimen(&mut cx, "region");
    close_route_window(&mut cx);
}

/// Seam proof 2: an axis page discovers its advertised `Sizes` and
/// `Densities` tabs and opens both panes through real pointer input.
#[test]
fn axis_route_opens_every_advertised_pane() {
    let _shared = shared_render_guard();
    let app = TestAppContext::single();
    let (_root, mut cx) = open_route_window(&app, "button");
    settle(&mut cx);
    assert_real_specimen(&mut cx, "button");
    assert_eq!(
        exercise_axis_tabs(&mut cx, "button"),
        (1, 1),
        "button advertises one Sizes tab and one Densities tab"
    );
    close_route_window(&mut cx);
}

/// g16.034 production-host proof: the real `PreviewRoot` builds loading nodes
/// without a clock on its first paint, then marks that frame committed through
/// `Window::on_next_frame` and rebuilds the same route with its loop enabled.
#[test]
fn production_loading_routes_commit_before_starting_full_mode_loops() {
    let _shared = shared_render_guard();
    for slug in ["skeleton", "spinner"] {
        let app = TestAppContext::single();
        poodle_gpui_node_backend::begin_probe_capture();
        let (root, mut cx) = open_route_window(&app, slug);
        let initial = poodle_gpui_node_backend::take_probe_capture();
        assert!(
            !initial.contains(&"surface.animation.scheduled"),
            "{slug}: first production paint must not schedule a loading loop"
        );

        poodle_gpui_node_backend::begin_probe_capture();
        // The test platform intentionally leaves `on_request_frame` inert, so
        // it cannot dispatch Window::on_next_frame. Invoke the exact
        // production callback body through the mounted PreviewRoot entity;
        // the route remains a real PreviewRoot/node-backend paint.
        cx.update(|_window, app| {
            root.update(app, |root, cx| root.commit_first_frame(cx));
        });
        settle(&mut cx);
        let committed = poodle_gpui_node_backend::take_probe_capture();
        assert!(
            committed.contains(&"surface.animation.scheduled"),
            "{slug}: the production first-frame callback must enable the full-mode loop"
        );
        close_route_window(&mut cx);
    }
}

/// Test-only host that paints one pre-built element as a window root, so the
/// production dispatcher's fallback arm can be observed through a real frame.
/// The window draws once when it opens; the `take` serves exactly that frame.
struct FallbackHost {
    content: Option<AnyElement>,
}

impl gpui::Render for FallbackHost {
    fn render(
        &mut self,
        _window: &mut gpui::Window,
        _cx: &mut gpui::Context<Self>,
    ) -> impl IntoElement {
        self.content
            .take()
            .unwrap_or_else(|| div().into_any_element())
    }
}

/// Seam proof 3: dispatching a slug the catalogue does not know reaches the
/// `missing_specimen` arm and paints its marker, never a specimen card.
#[test]
fn unknown_dispatch_paints_the_fallback_marker() {
    let _shared = shared_render_guard();
    let mut app = TestAppContext::single();
    let fallback = {
        let (root, cx) = app.add_window_view(|_window, cx| PreviewRoot::new(cx));
        cx.update(|_window, app: &mut App| {
            root.update(app, |root, cx| {
                let motion_context = root.state.motion_context();
                let _root_context_scope =
                    crate::node_compat::PreviewRootContextScope::enter(&motion_context);
                specimens::render_single_specimen(
                    "not-a-catalogue-route",
                    &root.state,
                    cx,
                    &motion_context,
                )
                .into_any_element()
            })
        })
    };
    let (_host, cx) = app.add_window_view(move |_window, _cx| FallbackHost {
        content: Some(fallback),
    });
    assert!(
        cx.debug_bounds(MISSING).is_some(),
        "unknown dispatch did not paint the missing_specimen fallback"
    );
    assert!(
        cx.debug_bounds(CARD).is_none(),
        "unknown dispatch painted a specimen card"
    );
}

/// Record one shard's result and assert only the work it did: every route in
/// the slice must have constructed a real specimen card. Wall-clock is
/// printed as evidence and never asserted — a loaded host stretches identical
/// work, and the old fixed ceiling failed shards that had built everything.
/// A route that did not construct fails here (and as a missing card in
/// [`assert_real_specimen`]).
fn record_shard_budget(
    shard: usize,
    constructed: usize,
    expected: usize,
    sizes_tabs: usize,
    densities_tabs: usize,
    elapsed: Duration,
) {
    eprintln!(
        "probe shard {shard}: {constructed}/{expected} routes constructed; \
         {sizes_tabs} Sizes tabs and {densities_tabs} Densities tabs opened; \
         test body {:.1}s",
        elapsed.as_secs_f64()
    );
    assert_eq!(
        constructed, expected,
        "probe shard {shard} constructed {constructed} of {expected} routes; \
         the sweep budget is the work it completed, and a route that did not \
         construct is the only thing it may fail on"
    );
}

/// The durable sweep, sharded so wall time stays far under the two-minute
/// budget on slower CI machines: each shard walks its contiguous slice of the
/// canonical registry, and every shard re-asserts that the registry carries no
/// web-only route so a registry change cannot silently shrink coverage.
/// Between them the shards visit every route exactly once.
fn sweep_shard(shard: usize, routes: &'static [crate::component_registry::CanonicalComponent]) {
    assert!(
        CANONICAL_COMPONENTS
            .iter()
            .all(|component| component.slug != "meter-surface"),
        "MeterSurface is web-only (spec 068) and must stay out of the native denominator"
    );

    let _shared = shared_render_guard();
    let app = TestAppContext::single();
    let started = Instant::now();
    let mut constructed = 0usize;
    let mut sizes_tabs = 0usize;
    let mut densities_tabs = 0usize;

    for component in routes {
        let slug = component.slug;
        // Last-route marker in captured output, so a panic still names its slug.
        eprintln!("probe: mounting {slug}");
        let (_root, mut cx) = open_route_window(&app, slug);
        settle(&mut cx);
        assert_real_specimen(&mut cx, slug);
        let (sizes, densities) = exercise_axis_tabs(&mut cx, slug);
        sizes_tabs += sizes;
        densities_tabs += densities;
        // Close before the next mount: a live route window keeps drawing, and
        // leaked windows are the g18.033 non-termination.
        close_route_window(&mut cx);
        app.update(|app| {
            assert_eq!(
                app.windows().len(),
                0,
                "probe: the {slug} route window was not closed; a leaked window \
                 keeps its PreviewRoot drawing and can make a later mount's \
                 first draw non-terminating"
            );
        });
        constructed += 1;
    }

    let elapsed = started.elapsed();
    record_shard_budget(
        shard,
        constructed,
        routes.len(),
        sizes_tabs,
        densities_tabs,
        elapsed,
    );
}

/// Contiguous per-shard slices of the canonical registry.
fn sweep_shards() -> Vec<&'static [crate::component_registry::CanonicalComponent]> {
    let shard_len = CANONICAL_COMPONENTS.len().div_ceil(SWEEP_SHARDS);
    CANONICAL_COMPONENTS.chunks(shard_len).collect()
}

/// Sweep shard 1 of 4.
#[test]
fn canonical_catalogue_constructs_every_route_and_axis_pane_1() {
    sweep_shard(1, sweep_shards()[0]);
}

/// Sweep shard 2 of 4.
#[test]
fn canonical_catalogue_constructs_every_route_and_axis_pane_2() {
    sweep_shard(2, sweep_shards()[1]);
}

/// Sweep shard 3 of 4.
#[test]
fn canonical_catalogue_constructs_every_route_and_axis_pane_3() {
    sweep_shard(3, sweep_shards()[2]);
}

/// Sweep shard 4 of 4.
#[test]
fn canonical_catalogue_constructs_every_route_and_axis_pane_4() {
    sweep_shard(4, sweep_shards()[3]);
}

// ── g15.042 Stepper adapter and specimen seam ──────────────────────────────

/// Open a route in a window tall enough for the whole page to paint, and keep
/// the root entity so retained specimen state can be read back.
///
/// `debug_bounds` reports geometry, not retained state, so read the component
/// state from its root entity.
fn open_stateful_route_window(
    app: &TestAppContext,
    slug: &str,
    height: f32,
) -> (gpui::Entity<PreviewRoot>, VisualTestContext) {
    let holder: Rc<RefCell<Option<gpui::Entity<PreviewRoot>>>> = Rc::default();
    let captured = Rc::clone(&holder);
    let window = app.update(|app| {
        app.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds {
                    origin: point(px(0.0), px(0.0)),
                    size: size(px(768.0), px(height)),
                })),
                ..Default::default()
            },
            move |_window, cx| {
                let root = cx.new(|cx| {
                    let mut root = PreviewRoot::new(cx);
                    root.state.active_component_slug = Some(slug.to_string());
                    root
                });
                *captured.borrow_mut() = Some(root.clone());
                root
            },
        )
        .expect("stateful probe window opens")
    });
    let root = holder.borrow_mut().take().expect("root entity captured");
    (root, VisualTestContext::from_window(window.into(), app))
}

/// Seam proof 4 (g15.042): the Stepper page's live controls run through the
/// preview adapter's builders and land in retained specimen state.
///
/// The mounted regressions in `tests/headless_regressions.rs` drive
/// `poodle_render::stepper` directly, so they prove the shared renderer and
/// the backend and would stay green if `node_compat::Stepper::on_change` or
/// `on_rerun` were replaced with a no-op body. This one would not: every
/// click here travels the specimen's `Stepper::from_spec(..).on_change(..)`
/// builders, `IntoElement`, the node backend, and the specimen event queue
/// before it becomes retained text. It is the original defect, stated as a
/// test.
#[test]
fn stepper_route_selection_and_rerun_run_through_the_preview_adapter() {
    use crate::specimens::stepper::{RERUN_MARKER, WIZARD_MARKER};
    use poodle_render::presentation::rem_to_px;
    use poodle_specs::StepperSpec;

    // Exclusive: this is the one probe that clicks controls the shared render
    // gives no id, so no other thread may restart the id counter mid-click.
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    let (root, mut cx) = open_stateful_route_window(&app, "stepper", 3200.0);
    settle(&mut cx);
    assert_real_specimen(&mut cx, "stepper");

    let retained = |cx: &mut VisualTestContext, key: &str| -> Option<String> {
        let key = key.to_string();
        cx.update(|_window, app| root.read(app).state.specimens.text.get(&key).cloned())
    };

    assert_eq!(
        retained(&mut cx, "stepper-current"),
        None,
        "the page opens on its declared default, with nothing retained yet"
    );

    let sizing = StepperSpec::new(Vec::new());
    let theme = poodle_gpui::GpuiThemeProvider::new();
    let ctx = poodle_render::RenderContext::new(&theme);
    let marker = rem_to_px(sizing.marker_size_rem(ctx.base_size(sizing.size)));
    // Trailing inset of a step's rerun control: the contract's inline padding
    // plus half the marker square it is sized by (`stepper.md` §8).
    let inset =
        rem_to_px(sizing.padding_inline_rem(ctx.resolve_density(sizing.density))) + marker / 2.0;

    // Every click resets the virtualized page's measurements, so bounds are
    // re-read each time rather than carried across a repaint.
    let bounds = |cx: &mut VisualTestContext, marker: &'static str| {
        cx.debug_bounds(marker)
            .unwrap_or_else(|| panic!("{marker} paints"))
    };

    // The wizard's four steps share the track evenly, so the first step is
    // the first quarter of the mounted control.
    let wizard = bounds(&mut cx, WIZARD_MARKER);
    let column = f32::from(wizard.size.width) / 4.0;
    cx.simulate_click(
        point(wizard.origin.x + px(column * 0.5), wizard.center().y),
        Modifiers::none(),
    );
    settle(&mut cx);
    assert_eq!(
        retained(&mut cx, "stepper-current").as_deref(),
        Some("state"),
        "clicking the first step selected it — `on_change` reached the host"
    );

    // The last step is disabled, so the fourth quarter must change nothing.
    let wizard = bounds(&mut cx, WIZARD_MARKER);
    cx.simulate_click(
        point(wizard.origin.x + px(column * 3.5), wizard.center().y),
        Modifiers::none(),
    );
    settle(&mut cx);
    assert_eq!(
        retained(&mut cx, "stepper-current").as_deref(),
        Some("state"),
        "the disabled step is not a control, even with the handler wired"
    );

    // Two equal columns, both complete, so both carry a rerun control. The
    // second step's trigger sits well inside its own column.
    let group = bounds(&mut cx, RERUN_MARKER);
    let half = f32::from(group.size.width) / 2.0;
    cx.simulate_click(
        point(group.origin.x + px(half + inset), group.center().y),
        Modifiers::none(),
    );
    settle(&mut cx);
    assert_eq!(
        retained(&mut cx, "stepper-rerun-current").as_deref(),
        Some("extract"),
        "selecting the second step moved that group's current step"
    );
    assert_eq!(
        retained(&mut cx, "stepper-rerun-last"),
        None,
        "and re-ran nothing"
    );

    // The first step's rerun sits at that column's trailing edge. It is a
    // fixed square, so it rides the top of its row rather than filling it —
    // the row's mid-line misses it entirely.
    let group = bounds(&mut cx, RERUN_MARKER);
    let half = f32::from(group.size.width) / 2.0;
    cx.simulate_click(
        point(
            group.origin.x + px(half - inset),
            group.origin.y + px(1.0 + marker / 2.0),
        ),
        Modifiers::none(),
    );
    settle(&mut cx);
    assert_eq!(
        retained(&mut cx, "stepper-rerun-last").as_deref(),
        Some("read"),
        "the rerun control recorded its own step — `on_rerun` reached the host"
    );
    assert_eq!(
        retained(&mut cx, "stepper-rerun-current").as_deref(),
        Some("extract"),
        "and re-running left the current step where selection put it"
    );
    close_route_window(&mut cx);
}

// ── Sweep budget (work, not wall-clock) ────────────────────────────────────

/// The probe shards run in parallel on a shared machine. A shard that built
/// every route has done its job; the elapsed time is evidence, never a
/// failure. The old `elapsed < 120s` assertion failed exactly this case when a
/// neighbour held the host.
#[test]
fn a_slow_shard_that_constructed_every_route_still_passes() {
    record_shard_budget(1, 44, 44, 3, 2, Duration::from_secs(600));
}

/// The other direction: a route that never constructed is the only thing the
/// work budget may fail on, and the message names the shortfall.
#[test]
#[should_panic(expected = "constructed 43 of 44 routes")]
fn a_shard_that_missed_a_route_fails() {
    record_shard_budget(1, 43, 44, 3, 2, Duration::from_secs(1));
}

fn click_shared_node(cx: &mut VisualTestContext, id: &str) {
    let bounds =
        poodle_gpui_node_backend::bounds_for(id).unwrap_or_else(|| panic!("{id} did not paint"));
    cx.simulate_click(bounds.center(), Modifiers::none());
    settle(cx);
}

fn shared_painted_text(id: &str) -> Vec<String> {
    poodle_gpui_node_backend::painted_node_for(id)
        .unwrap_or_else(|| panic!("{id} did not paint"))
        .texts
}

#[test]
fn shared_button_mount_repaints_the_click_readout() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    poodle_gpui_node_backend::begin_probe_capture();
    let (_root, mut cx) = open_capture_route_window(&app, "button");
    settle(&mut cx);

    click_shared_node(&mut cx, "specimen-button-save-changes");
    click_shared_node(&mut cx, "specimen-button-primary");
    let text = shared_painted_text("specimen-button-examples");
    assert!(text.iter().any(|line| line == "Clicks: 2"));
    assert!(text.iter().any(|line| line == "Last clicked: Primary"));

    close_route_window(&mut cx);
    let _ = poodle_gpui_node_backend::take_probe_capture();
}

#[test]
fn shared_select_mount_applies_focus_effects_and_commits_an_option() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    poodle_gpui_node_backend::begin_probe_capture();
    let (_root, mut cx) = open_stateful_route_window(&app, "select", 1600.0);
    settle(&mut cx);

    let scope = "select-searchable";
    let trigger = poodle_render::select_trigger_focus_id(scope);
    let search = poodle_render::select_search_focus_id(scope);
    click_shared_node(&mut cx, &trigger);
    assert_eq!(
        poodle_gpui_node_backend::focus_state_for(&search),
        Some(true)
    );

    cx.simulate_input("s");
    settle(&mut cx);
    assert!(shared_painted_text(&search).iter().any(|text| text == "s"));

    cx.simulate_keystrokes("down");
    settle(&mut cx);
    cx.simulate_keystrokes("enter");
    settle(&mut cx);
    assert_eq!(
        poodle_gpui_node_backend::focus_state_for(&trigger),
        Some(true)
    );
    assert!(shared_painted_text("specimen-select-examples")
        .iter()
        .any(|text| text == "Selected: solid"));

    close_route_window(&mut cx);
    let _ = poodle_gpui_node_backend::take_probe_capture();
}

#[test]
fn shared_select_mount_batches_closed_to_open_enter_without_reopening() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    poodle_gpui_node_backend::begin_probe_capture();
    let (_root, mut cx) = open_stateful_route_window(&app, "select", 1600.0);
    settle(&mut cx);

    let scope = "select-native";
    let trigger = poodle_render::select_trigger_focus_id(scope);
    let handle = poodle_gpui_node_backend::focus_handle_for(&trigger).expect("trigger focus");
    cx.update(|window, cx| handle.focus(window, cx));
    settle(&mut cx);
    assert_eq!(
        poodle_gpui_node_backend::focus_state_for(&trigger),
        Some(true)
    );

    // Send full key-down + key-up for ArrowDown, End, and Enter against the
    // same closed painted tree without settling between them. Enter key-up
    // must not synthesize a duplicate click that reopens the Select after
    // committing the last option.
    for key in ["down", "end", "enter"] {
        let keystroke = gpui::Keystroke::parse(key).expect("keystroke parses");
        cx.simulate_event(gpui::KeyDownEvent {
            keystroke: keystroke.clone(),
            is_held: false,
            prefer_character_input: false,
        });
        cx.simulate_event(gpui::KeyUpEvent { keystroke });
    }
    settle(&mut cx);

    let option_id = poodle_render::select_option_id(scope, "elderberry");
    let painted = shared_painted_text("specimen-select-examples");
    assert!(
        painted.iter().any(|text| text == "Selected: elderberry"),
        "closed-to-open batch should commit the last option, saw {painted:?}"
    );
    assert!(
        poodle_gpui_node_backend::bounds_for(&option_id).is_none(),
        "Enter key-up must not reopen the committed Select, saw {painted:?}"
    );

    // Pressing Enter (key-down + key-up) on the now-closed trigger opens it
    // cleanly without double-toggling back closed.
    let enter = gpui::Keystroke::parse("enter").expect("enter parses");
    cx.simulate_event(gpui::KeyDownEvent {
        keystroke: enter.clone(),
        is_held: false,
        prefer_character_input: false,
    });
    cx.simulate_event(gpui::KeyUpEvent { keystroke: enter });
    settle(&mut cx);

    let painted = shared_painted_text("specimen-select-examples");
    assert!(
        poodle_gpui_node_backend::bounds_for(&option_id).is_some(),
        "Enter on closed trigger should open the listbox, saw {painted:?}"
    );

    close_route_window(&mut cx);
    let _ = poodle_gpui_node_backend::take_probe_capture();
}

#[test]
fn shared_data_table_mount_sorts_and_selects_through_pointer_input() {
    let _exclusive = NODE_TREE_RENDER.write().unwrap_or_else(|e| e.into_inner());
    let app = TestAppContext::single();
    poodle_gpui_node_backend::begin_probe_capture();
    let (_root, mut cx) = open_stateful_route_window(&app, "data-table", 1800.0);
    settle(&mut cx);

    let table_id = "specimen-data-table-live";
    let table = poodle_gpui_node_backend::bounds_for(table_id).expect("live table paints");
    // The live table begins with four data headings and a trailing action
    // column. The left inset is inside Name, the first heading.
    cx.simulate_click(
        point(table.origin.x + px(30.0), table.origin.y + px(12.0)),
        Modifiers::none(),
    );
    settle(&mut cx);
    let text = shared_painted_text(table_id);
    let index = |name| text.iter().position(|label| label == name).unwrap();
    assert!(index("Eve Nakamura") < index("Alice Chen"));

    let table = poodle_gpui_node_backend::bounds_for(table_id).expect("sorted table paints");
    // The first row's Open action is at the trailing edge and now belongs
    // to Eve (row 5).
    cx.simulate_click(
        point(table.right() - px(20.0), table.origin.y + px(42.0)),
        Modifiers::none(),
    );
    settle(&mut cx);
    let text = shared_painted_text("specimen-data-table-examples");
    assert!(text.iter().any(|text| text == "Clicked row 5"));
    assert!(text.iter().any(|text| text == "1 of 5 selected"));

    close_route_window(&mut cx);
    let _ = poodle_gpui_node_backend::take_probe_capture();
}
