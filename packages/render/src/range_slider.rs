//! RangeSlider — a low and a high value along one track.
//!
//! Contract: `docs/contracts/components/range-slider.md`
//!
//! Reports both values together: the pair is the value. Each thumb drags
//! separately; only the thumbs are draggable, not the window between them.
//! Snapping, clamping and the no-crossing rule come from
//! `poodle_headless::slider::range_slider_transition` — the same machine the
//! web target drives.

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;

use poodle_node::{
    CrossAxisAlignment, CursorHint, LayoutDirection, LayoutSizing, MainAxisAlignment, Node,
    NodePosition, NodeRole, ScrubAxis, ScrubPhase, ShadowValue, StylePatch,
};
use poodle_specs::{ControlSize, Orientation, RangeSliderSpec, SliderVariant};

use crate::color::{edge_hairline, with_alpha};
use crate::context::RenderContext;
use crate::presentation::{node_orientation, rem_to_px};
use crate::slider_block::{
    block_grab_with_axis, block_hit, block_hit_inset, block_surface, block_surface_vertical,
    capsule_height_rem, font_size_rem, fraction_anchor, fraction_anchor_vertical,
    stamp_disabled_roles, stamp_forced_color, visible_thumb,
};
/// Host callbacks: continuous change + end-of-drag commit, both `(low, high)`.
#[derive(Default)]
pub struct RangeSliderHandlers {
    pub on_change: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
    pub on_value_commit: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
}

/// Thumb diameter in rem per the contract §8 size table (same as Slider).
fn thumb_diameter_rem(size: ControlSize) -> f32 {
    match size {
        ControlSize::Xs => 0.75,
        ControlSize::Sm => 0.875,
        ControlSize::Md => 1.0,
        ControlSize::Lg => 1.125,
        ControlSize::Xl => 1.25,
    }
}

/// Visible track thickness in rem per the contract §8 size table.
fn track_thickness_rem(size: ControlSize) -> f32 {
    match size {
        ControlSize::Xs => 0.1875,
        ControlSize::Sm => 0.25,
        ControlSize::Md => 0.375,
        ControlSize::Lg => 0.5,
        ControlSize::Xl => 0.625,
    }
}

pub fn range_slider(
    spec: &RangeSliderSpec,
    ctx: &RenderContext<'_>,
    handlers: RangeSliderHandlers,
) -> Node {
    if spec.variant == SliderVariant::Block {
        return range_slider_block(spec, ctx, handlers);
    }
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);

    // Contract §7/§8: thumb diameter, track thickness, and min-height share
    // the size axis.
    let thumb_size = rem_to_px(thumb_diameter_rem(effective_size));
    let track_h = rem_to_px(track_thickness_rem(effective_size));
    // Pill radius (contract: 999px full-pill) and thumb border (0.0625rem).
    let pill = ctx.theme().resolve_radius("radius.pill");
    let border_w = rem_to_px(0.0625);

    let accent = ctx.theme().resolve_color(spec.embedded_fill_token());
    let negative = ctx.theme().resolve_color("color.status.danger");
    let surface = ctx.theme().resolve_color("color.background.surface");
    let border_default = ctx.theme().resolve_color("color.border.default");
    let elevated = ctx.theme().resolve_color("color.background.elevated");

    // Contract §8 track bg = color-mix(surface 88%, transparent).
    let track_bg = with_alpha(surface, surface.3 * 0.88);

    // Display the supplied values as-is. Step snapping belongs to interaction
    // updates; applying it during rendering moves valid off-grid input values.
    let visual = poodle_headless::slider::range_slider_visual_state(
        poodle_headless::slider::RangeSliderControlContext {
            value: (spec.low, spec.high),
            min: spec.min,
            max: spec.max,
            step: spec.step,
            disabled: spec.is_disabled,
            law: spec.law,
            polarity: spec.polarity,
            center_value: spec.center_value,
            pointer_active: false,
            active_thumb: None,
        },
    );
    let lo = visual.lower_norm as f32;
    let hi = visual.upper_norm.max(visual.lower_norm) as f32;

    let thumb_r = thumb_size * 0.5;

    let segment = |fraction: f32, bg: Option<poodle_node::ColorValue>| -> Node {
        let mut seg = Node::container();
        let s = &mut seg.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.width_pct = Some(fraction);
        s.descriptor.layout.height = LayoutSizing::Fixed(track_h);
        s.descriptor.background = bg;
        seg
    };

    let seg_lo = segment(lo, None);
    let mut seg_negative = segment(visual.negative_fill_span_norm as f32, Some(negative));
    let mut seg_positive = segment(visual.positive_fill_span_norm as f32, Some(accent));
    let seg_hi = segment((1.0 - hi).max(0.0), None);
    for fill in [&mut seg_negative, &mut seg_positive] {
        let fill_corners = &mut fill.style.descriptor.corner_radii;
        fill_corners.top_left = pill;
        fill_corners.top_right = pill;
        fill_corners.bottom_right = pill;
        fill_corners.bottom_left = pill;
    }
    if visual.fill_split_at_center {
        seg_negative.style.descriptor.corner_radii.top_right = 0.0;
        seg_negative.style.descriptor.corner_radii.bottom_right = 0.0;
        seg_positive.style.descriptor.corner_radii.top_left = 0.0;
        seg_positive.style.descriptor.corner_radii.bottom_left = 0.0;
    }

    // Contract §8 thumb drop shadow (offset/blur contract-exact rem;
    // black@0.18 is the one noted literal).
    let thumb_shadow = ShadowValue {
        offset_x: 0.0,
        offset_y: rem_to_px(0.125),
        blur: rem_to_px(0.5),
        color: poodle_node::ColorValue(0.0, 0.0, 0.0, 0.18),
    };

    // Thumbs absolutely positioned at the segment junctions, vertically
    // centred on the track. Each thumb is a stable, identified part with its
    // own slider role and accessible name (contract §6; g14.003).
    let thumb_top = -(thumb_r - track_h * 0.5);
    let lower_label = match spec.aria_label.as_deref() {
        Some(label) if !label.is_empty() => format!("{label} minimum"),
        _ => "Minimum value".to_owned(),
    };
    let upper_label = match spec.aria_label.as_deref() {
        Some(label) if !label.is_empty() => format!("{label} maximum"),
        _ => "Maximum value".to_owned(),
    };

    let make_thumb = |id: &str, label: String, value: f64| -> Node {
        let mut thumb = Node::container();
        thumb.id = Some(id.to_owned());
        thumb.position = NodePosition::Absolute {
            top: Some(thumb_top),
            left: None,
            right: Some(-thumb_r),
            bottom: None,
        };
        {
            let s = &mut thumb.style;
            s.descriptor.layout.direction = LayoutDirection::Row;
            s.descriptor.layout.width = LayoutSizing::Fixed(thumb_size);
            s.descriptor.layout.height = LayoutSizing::Fixed(thumb_size);
            let c = &mut s.descriptor.corner_radii;
            c.top_left = thumb_r;
            c.top_right = thumb_r;
            c.bottom_right = thumb_r;
            c.bottom_left = thumb_r;
            s.descriptor.background = Some(elevated);
            s.descriptor.border.width = border_w;
            s.descriptor.border.color = border_default;
            s.descriptor.cursor = CursorHint::Pointer;
            s.descriptor.shadow = Some(thumb_shadow);
        }
        thumb.a11y.role = Some(NodeRole::Slider);
        thumb.a11y.label = Some(label);
        thumb.a11y.value = Some(value);
        thumb.a11y.orientation = Some(node_orientation(spec.orientation));
        if spec.is_disabled {
            thumb.interaction.disabled = true;
        } else {
            thumb.interaction.focusable = true;
            // Focus style is also the GPUI observation channel: `tracks_focus`
            // requires it (or on_focus_change) before a focus handle exists.
            thumb.style.focus = Some(StylePatch {
                background: None,
                border_color: Some(ctx.theme().resolve_color(spec.focus_ring_color_token())),
                text_color: None,
                opacity: None,
            });
        }
        thumb
    };
    let mut thumb_lo = make_thumb("range-slider-lower", lower_label.clone(), spec.low);
    let mut thumb_hi = make_thumb("range-slider-upper", upper_label.clone(), spec.high);

    // One shared pair of values, so dragging either thumb reports both.
    let mut scrub_handler: Option<Arc<dyn Fn(f32, ScrubPhase) + Send + Sync>> = None;
    {
        use poodle_headless::slider::{
            range_slider_control_transition, RangeSliderControlContext, RangeSliderControlEvent,
            RangeSliderEffect, RangeThumb,
        };

        if !(spec.is_disabled
            || (handlers.on_change.is_none() && handlers.on_value_commit.is_none()))
        {
            let low = Arc::new(AtomicU64::new(spec.low.to_bits()));
            let high = Arc::new(AtomicU64::new(spec.high.to_bits()));
            let context = RangeSliderControlContext {
                value: (spec.low, spec.high),
                min: spec.min,
                max: spec.max,
                step: spec.step,
                disabled: false,
                law: spec.law,
                polarity: spec.polarity,
                center_value: spec.center_value,
                pointer_active: false,
                active_thumb: None,
            };

            // Which thumb this gesture owns: 0 = undecided, 1 = lower,
            // 2 = upper. Decided on the press and held for the rest, so a thumb
            // dragged past its partner keeps the gesture instead of handing it
            // over halfway.
            let active = Arc::new(AtomicU8::new(0));
            // gpui delivers a click at the END of a drag as well as for a bare
            // press, so a press arriving after moves is a release, not a new
            // gesture — it must not re-pick the thumb from where the pointer
            // happens to have stopped.
            let dragged = Arc::new(AtomicBool::new(false));

            let on_change = handlers.on_change.clone();
            let on_value_commit = handlers.on_value_commit.clone();
            let rtl = spec.direction.is_rtl();

            let bind_key = |thumb_kind: RangeThumb,
                            target: &mut Node,
                            low: Arc<AtomicU64>,
                            high: Arc<AtomicU64>,
                            on_change: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
                            on_value_commit: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
                            min: f64,
                            max: f64,
                            step: f64| {
                use poodle_headless::slider::{
                    range_slider_transition, RangeSliderContext, RangeSliderEvent,
                };
                use poodle_node::{NodeKey, NodeModifiers};
                target.interaction.on_key =
                    Some(Arc::new(move |key: NodeKey, _mods: NodeModifiers| {
                        let live = (
                            f64::from_bits(low.load(Ordering::SeqCst)),
                            f64::from_bits(high.load(Ordering::SeqCst)),
                        );
                        let current = match thumb_kind {
                            RangeThumb::Lower => live.0,
                            RangeThumb::Upper => live.1,
                        };
                        let direction = match key {
                            NodeKey::ArrowLeft | NodeKey::ArrowDown => -1.0,
                            NodeKey::ArrowRight | NodeKey::ArrowUp => 1.0,
                            _ => 0.0,
                        };
                        let raw = match key {
                            NodeKey::Home => min,
                            NodeKey::End => max,
                            NodeKey::ArrowLeft
                            | NodeKey::ArrowDown
                            | NodeKey::ArrowRight
                            | NodeKey::ArrowUp => current + direction * step,
                            _ => return None,
                        };
                        let context = RangeSliderContext {
                            value: live,
                            min,
                            max,
                            step,
                            disabled: false,
                        };
                        let (changed, change_effects) = range_slider_transition(
                            context,
                            RangeSliderEvent::Input {
                                thumb: thumb_kind,
                                raw,
                            },
                        );
                        let commit_raw = match thumb_kind {
                            RangeThumb::Lower => changed.value.0,
                            RangeThumb::Upper => changed.value.1,
                        };
                        let (committed, commit_effects) = range_slider_transition(
                            changed,
                            RangeSliderEvent::Commit {
                                thumb: thumb_kind,
                                raw: commit_raw,
                            },
                        );
                        low.store(committed.value.0.to_bits(), Ordering::SeqCst);
                        high.store(committed.value.1.to_bits(), Ordering::SeqCst);
                        for effect in change_effects.into_iter().chain(commit_effects) {
                            match effect {
                                poodle_headless::slider::RangeSliderEffect::EmitValueChange {
                                    value,
                                } => {
                                    if let Some(handler) = &on_change {
                                        handler(value.0, value.1);
                                    }
                                }
                                poodle_headless::slider::RangeSliderEffect::EmitValueCommit {
                                    value,
                                } => {
                                    if let Some(handler) = &on_value_commit {
                                        handler(value.0, value.1);
                                    }
                                }
                            }
                        }
                        None
                    }));
            };

            bind_key(
                RangeThumb::Lower,
                &mut thumb_lo,
                Arc::clone(&low),
                Arc::clone(&high),
                on_change.clone(),
                on_value_commit.clone(),
                spec.min,
                spec.max,
                spec.step,
            );
            bind_key(
                RangeThumb::Upper,
                &mut thumb_hi,
                Arc::clone(&low),
                Arc::clone(&high),
                on_change.clone(),
                on_value_commit.clone(),
                spec.min,
                spec.max,
                spec.step,
            );

            let scrub: Arc<dyn Fn(f32, ScrubPhase) + Send + Sync> =
                Arc::new(move |fraction: f32, phase: ScrubPhase| {
                    let live = (
                        f64::from_bits(low.load(Ordering::SeqCst)),
                        f64::from_bits(high.load(Ordering::SeqCst)),
                    );
                    let active_thumb = match active.load(Ordering::SeqCst) {
                        1 => Some(RangeThumb::Lower),
                        2 => Some(RangeThumb::Upper),
                        _ => None,
                    };
                    let value_norm =
                        poodle_headless::slider::physical_to_value_norm(fraction as f64, rtl);
                    let event = match phase {
                        ScrubPhase::Press => {
                            if dragged.swap(false, Ordering::SeqCst) {
                                // The click that ends a drag is not a new press;
                                // commit already landed on Release.
                                return;
                            }
                            RangeSliderControlEvent::PointerBegin {
                                value_norm,
                                thumb: None,
                            }
                        }
                        ScrubPhase::Drag => {
                            dragged.store(true, Ordering::SeqCst);
                            if active_thumb.is_some() {
                                RangeSliderControlEvent::PointerMove { value_norm }
                            } else {
                                RangeSliderControlEvent::PointerBegin {
                                    value_norm,
                                    thumb: None,
                                }
                            }
                        }
                        ScrubPhase::Release => RangeSliderControlEvent::PointerEnd,
                    };

                    let context = RangeSliderControlContext {
                        value: live,
                        pointer_active: active_thumb.is_some(),
                        active_thumb,
                        ..context
                    };
                    let (next, effects) = range_slider_control_transition(context, event);
                    low.store(next.value.0.to_bits(), Ordering::SeqCst);
                    high.store(next.value.1.to_bits(), Ordering::SeqCst);
                    active.store(
                        match next.active_thumb {
                            Some(RangeThumb::Lower) => 1,
                            Some(RangeThumb::Upper) => 2,
                            None => 0,
                        },
                        Ordering::SeqCst,
                    );

                    for effect in effects {
                        match effect {
                            RangeSliderEffect::EmitValueChange { value } => {
                                // Skip no-op moves (pointer still dragging after
                                // clamp): web fires one input per scrub phase;
                                // GPUI mouse_move would otherwise spam the
                                // same pair and break strict event-order cases.
                                if value == live {
                                    continue;
                                }
                                if let Some(handler) = &on_change {
                                    handler(value.0, value.1);
                                }
                            }
                            RangeSliderEffect::EmitValueCommit { value } => {
                                if let Some(handler) = &on_value_commit {
                                    handler(value.0, value.1);
                                }
                            }
                        }
                    }
                });
            scrub_handler = Some(scrub);
        }
    }

    // Full-width 6px pill; percentage segments anchor both thumbs without
    // requiring backend-specific layout bounds.
    let mut track = Node::container();
    track.position = NodePosition::Relative;
    {
        let s = &mut track.style;
        s.fill_width = true;
        s.descriptor.layout.height = LayoutSizing::Fixed(track_h);
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.background = Some(track_bg);
        let c = &mut s.descriptor.corner_radii;
        c.top_left = pill;
        c.top_right = pill;
        c.bottom_right = pill;
        c.bottom_left = pill;
    }
    let mut track = track
        .child(seg_lo)
        .child(seg_negative)
        .child(seg_positive)
        .child(seg_hi);
    let embedded_thumbs = {
        let mut marker = Node::container();
        marker.style.descriptor.layout.width = LayoutSizing::Fixed(border_w);
        marker.style.descriptor.layout.height = LayoutSizing::Fixed(track_h * 3.0);
        marker.style.descriptor.background = Some(border_default);
        marker.position = NodePosition::Absolute {
            top: Some(-track_h),
            left: None,
            right: Some(0.0),
            bottom: None,
        };
        let mut anchor = segment(visual.center_norm as f32, None);
        anchor.position = NodePosition::Relative;
        track = track.child(anchor.child(marker));
        Some((thumb_lo, thumb_hi))
    };

    // The scrub belongs to a full-width grab overlay, not to either thumb: the
    // fraction is measured across whichever node carries it, and a fraction
    // measured across a thumb's own few pixels is meaningless. It also makes
    // the track clickable, which a per-thumb delta could never be. Same shape
    // as Slider's, and as ResizeHandle's contract putting the grab area on an
    // overlay rather than the visible line.
    if let Some(handler) = &scrub_handler {
        let mut grab = Node::container();
        grab.style.fill_width = true;
        grab.position = NodePosition::Absolute {
            top: Some(-thumb_r),
            left: Some(0.0),
            right: Some(0.0),
            bottom: Some(-thumb_r),
        };
        grab.style.descriptor.cursor = CursorHint::Pointer;
        grab.interaction.on_scrub = Some(Arc::clone(handler));
        // This renderer is still horizontal geometry. Vertical RangeSlider
        // layout is a deferred delta; sampling Y here would read the track's
        // few-pixel thickness.
        grab.interaction.scrub_axis = ScrubAxis::Horizontal;
        track = track.child(grab);
    }

    let mut el = Node::container();
    {
        let s = &mut el.style;
        s.fill_width = true;
    }
    el.a11y.role = Some(NodeRole::Group);
    // Token roles mirror web data-* projection for observers.
    el.roles.insert(
        "size".to_owned(),
        match effective_size {
            ControlSize::Xs => "xs",
            ControlSize::Sm => "sm",
            ControlSize::Md => "md",
            ControlSize::Lg => "lg",
            ControlSize::Xl => "xl",
        }
        .to_owned(),
    );
    el.roles.insert(
        "density".to_owned(),
        match density {
            poodle_specs::ControlDensity::Compact => "compact",
            poodle_specs::ControlDensity::Default => "default",
            poodle_specs::ControlDensity::Comfortable => "comfortable",
        }
        .to_owned(),
    );
    el.roles.insert("variant".to_owned(), "embedded".to_owned());
    el.roles.insert(
        "polarity".to_owned(),
        match spec.polarity {
            poodle_specs::SliderPolarity::Unipolar => "unipolar",
            poodle_specs::SliderPolarity::Bipolar => "bipolar",
        }
        .to_owned(),
    );
    let mut el = el.child(track);
    if let Some((lower, upper)) = embedded_thumbs {
        el = el.child(lower).child(upper);
    }

    if spec.is_disabled {
        el.style.descriptor.opacity = ctx.theme().resolve_opacity(spec.disabled_opacity_token());
        el.interaction.disabled = true;
    }

    el
}

fn range_slider_block(
    spec: &RangeSliderSpec,
    ctx: &RenderContext<'_>,
    handlers: RangeSliderHandlers,
) -> Node {
    use poodle_headless::slider::{
        layout_range_slider_block, physical_to_value_norm, range_slider_control_transition,
        range_slider_transition, range_slider_visual_state, resolved_visible_text,
        RangeSliderContext, RangeSliderControlContext, RangeSliderControlEvent, RangeSliderEffect,
        RangeSliderEvent, RangeThumb, SLIDER_BLOCK_HIT_PX,
    };
    use poodle_node::{LayoutOverflow, NodeKey, NodeModifiers};

    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);
    let vertical = spec.orientation == Orientation::Vertical;
    let rtl = spec.direction.is_rtl() && !vertical;
    let capsule_cross = rem_to_px(capsule_height_rem(effective_size));
    let font_px = rem_to_px(font_size_rem(effective_size));
    let hit_px = SLIDER_BLOCK_HIT_PX;
    // g18.017: the block family capsule uses the rounded-square control
    // radius. A radius-only change — inline placement and thumbs are unchanged.
    let capsule_radius = ctx.theme().resolve_radius("radius.control");
    let accent = ctx.theme().resolve_color(spec.range_fill_token());
    let negative = ctx.theme().resolve_color("color.status.danger");
    let surface = ctx.theme().resolve_color("color.background.surface");
    let border_default = ctx.theme().resolve_color("color.border.default");
    let elevated = ctx.theme().resolve_color("color.background.elevated");
    let selected_text_color = ctx.theme().resolve_color("color.accent.on");
    let remainder_text_color = ctx.theme().resolve_color("color.text.primary");
    let remainder_fill = with_alpha(surface, surface.3 * 0.88);

    let visual = range_slider_visual_state(RangeSliderControlContext {
        value: (spec.low, spec.high),
        min: spec.min,
        max: spec.max,
        step: spec.step,
        disabled: spec.is_disabled,
        law: spec.law,
        polarity: spec.polarity,
        center_value: spec.center_value,
        pointer_active: false,
        active_thumb: None,
    });
    let lo = visual.lower_norm as f32;
    let hi = visual.upper_norm.max(visual.lower_norm) as f32;
    // Physical positions along the paint axis. Horizontal RTL mirrors so the
    // lower value stays at the logical start; vertical never mirrors.
    let physical_lo = if rtl { 1.0 - hi } else { lo };
    let physical_hi = if rtl { 1.0 - lo } else { hi };
    let physical_lo = physical_lo.min(physical_hi);
    let physical_hi = physical_hi.max(physical_lo);

    let label = spec
        .visible_label
        .as_deref()
        .filter(|text| !text.is_empty())
        .map(ToOwned::to_owned);
    let lower_text = resolved_visible_text(
        visual.value.0,
        spec.min,
        spec.step,
        spec.visible_lower_text.as_deref(),
    );
    let upper_text = resolved_visible_text(
        visual.value.1,
        spec.min,
        spec.step,
        spec.visible_upper_text.as_deref(),
    );
    let (capsule_span, measure) = ctx.require_block_layout("RangeSlider");
    let layout = layout_range_slider_block(
        capsule_span,
        label.as_deref(),
        lower_text.as_deref(),
        upper_text.as_deref(),
        |text| measure(text, font_px),
    );

    let lower_label = match spec.aria_label.as_deref() {
        Some(name) if !name.is_empty() => format!("{name} minimum"),
        _ => "Minimum value".to_owned(),
    };
    let upper_label = match spec.aria_label.as_deref() {
        Some(name) if !name.is_empty() => format!("{name} maximum"),
        _ => "Maximum value".to_owned(),
    };

    let make_hit = |id: &str, thumb_name: &str, name: String, value: f64| -> Node {
        let thumb = visible_thumb(effective_size, elevated, border_default);
        let mut thumb = thumb;
        thumb.id = Some(format!("block-range-slider-{thumb_name}-thumb"));
        let mut hit = block_hit(hit_px, thumb, thumb_name);
        hit.id = Some(id.to_owned());
        hit.a11y.role = Some(NodeRole::Slider);
        hit.a11y.label = Some(name);
        hit.a11y.value = Some(value);
        hit.a11y.orientation = Some(node_orientation(spec.orientation));
        if spec.is_disabled {
            hit.interaction.disabled = true;
            stamp_disabled_roles(&mut hit);
        } else {
            hit.interaction.focusable = true;
            // Focus intent (g18.024 round-2 review note): the focus treatment
            // lives on the hit — the focusable 44×44 element — because the
            // node vocabulary resolves focus painting through the focusable
            // node itself; web styles the thumb as a descendant of its
            // focused control. Both stay visible and unclipped.
            hit.style.focus = Some(StylePatch {
                background: None,
                border_color: Some(ctx.theme().resolve_color(spec.focus_ring_color_token())),
                text_color: None,
                opacity: None,
            });
        }
        hit
    };
    let mut thumb_lo = make_hit("range-slider-lower", "lower", lower_label, spec.low);
    let mut thumb_hi = make_hit("range-slider-upper", "upper", upper_label, spec.high);

    let mut scrub_handler: Option<Arc<dyn Fn(f32, ScrubPhase) + Send + Sync>> = None;
    if !(spec.is_disabled || (handlers.on_change.is_none() && handlers.on_value_commit.is_none())) {
        let low = Arc::new(AtomicU64::new(spec.low.to_bits()));
        let high = Arc::new(AtomicU64::new(spec.high.to_bits()));
        let context = RangeSliderControlContext {
            value: (spec.low, spec.high),
            min: spec.min,
            max: spec.max,
            step: spec.step,
            disabled: false,
            law: spec.law,
            polarity: spec.polarity,
            center_value: spec.center_value,
            pointer_active: false,
            active_thumb: None,
        };
        let active = Arc::new(AtomicU8::new(0));
        let dragged = Arc::new(AtomicBool::new(false));
        let on_change = handlers.on_change.clone();
        let on_value_commit = handlers.on_value_commit.clone();

        let bind_key = |thumb_kind: RangeThumb,
                        target: &mut Node,
                        low: Arc<AtomicU64>,
                        high: Arc<AtomicU64>,
                        on_change: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
                        on_value_commit: Option<Arc<dyn Fn(f64, f64) + Send + Sync>>,
                        min: f64,
                        max: f64,
                        step: f64| {
            target.interaction.on_key =
                Some(Arc::new(move |key: NodeKey, _mods: NodeModifiers| {
                    let live = (
                        f64::from_bits(low.load(Ordering::SeqCst)),
                        f64::from_bits(high.load(Ordering::SeqCst)),
                    );
                    let current = match thumb_kind {
                        RangeThumb::Lower => live.0,
                        RangeThumb::Upper => live.1,
                    };
                    let direction = match key {
                        NodeKey::ArrowLeft | NodeKey::ArrowDown => -1.0,
                        NodeKey::ArrowRight | NodeKey::ArrowUp => 1.0,
                        _ => 0.0,
                    };
                    let raw = match key {
                        NodeKey::Home => min,
                        NodeKey::End => max,
                        NodeKey::ArrowLeft
                        | NodeKey::ArrowDown
                        | NodeKey::ArrowRight
                        | NodeKey::ArrowUp => current + direction * step,
                        _ => return None,
                    };
                    let context = RangeSliderContext {
                        value: live,
                        min,
                        max,
                        step,
                        disabled: false,
                    };
                    let (changed, change_effects) = range_slider_transition(
                        context,
                        RangeSliderEvent::Input {
                            thumb: thumb_kind,
                            raw,
                        },
                    );
                    let commit_raw = match thumb_kind {
                        RangeThumb::Lower => changed.value.0,
                        RangeThumb::Upper => changed.value.1,
                    };
                    let (committed, commit_effects) = range_slider_transition(
                        changed,
                        RangeSliderEvent::Commit {
                            thumb: thumb_kind,
                            raw: commit_raw,
                        },
                    );
                    low.store(committed.value.0.to_bits(), Ordering::SeqCst);
                    high.store(committed.value.1.to_bits(), Ordering::SeqCst);
                    for effect in change_effects.into_iter().chain(commit_effects) {
                        match effect {
                            RangeSliderEffect::EmitValueChange { value } => {
                                if let Some(handler) = &on_change {
                                    handler(value.0, value.1);
                                }
                            }
                            RangeSliderEffect::EmitValueCommit { value } => {
                                if let Some(handler) = &on_value_commit {
                                    handler(value.0, value.1);
                                }
                            }
                        }
                    }
                    None
                }));
        };

        bind_key(
            RangeThumb::Lower,
            &mut thumb_lo,
            Arc::clone(&low),
            Arc::clone(&high),
            on_change.clone(),
            on_value_commit.clone(),
            spec.min,
            spec.max,
            spec.step,
        );
        bind_key(
            RangeThumb::Upper,
            &mut thumb_hi,
            Arc::clone(&low),
            Arc::clone(&high),
            on_change.clone(),
            on_value_commit.clone(),
            spec.min,
            spec.max,
            spec.step,
        );

        scrub_handler = Some(Arc::new(move |fraction: f32, phase: ScrubPhase| {
            let live = (
                f64::from_bits(low.load(Ordering::SeqCst)),
                f64::from_bits(high.load(Ordering::SeqCst)),
            );
            let active_thumb = match active.load(Ordering::SeqCst) {
                1 => Some(RangeThumb::Lower),
                2 => Some(RangeThumb::Upper),
                _ => None,
            };
            let value_norm = physical_to_value_norm(fraction as f64, rtl);
            let event = match phase {
                ScrubPhase::Press => {
                    if dragged.swap(false, Ordering::SeqCst) {
                        return;
                    }
                    RangeSliderControlEvent::PointerBegin {
                        value_norm,
                        thumb: None,
                    }
                }
                ScrubPhase::Drag => {
                    dragged.store(true, Ordering::SeqCst);
                    if active_thumb.is_some() {
                        RangeSliderControlEvent::PointerMove { value_norm }
                    } else {
                        RangeSliderControlEvent::PointerBegin {
                            value_norm,
                            thumb: None,
                        }
                    }
                }
                ScrubPhase::Release => RangeSliderControlEvent::PointerEnd,
            };
            let context = RangeSliderControlContext {
                value: live,
                pointer_active: active_thumb.is_some(),
                active_thumb,
                ..context
            };
            let (next, effects) = range_slider_control_transition(context, event);
            low.store(next.value.0.to_bits(), Ordering::SeqCst);
            high.store(next.value.1.to_bits(), Ordering::SeqCst);
            active.store(
                match next.active_thumb {
                    Some(RangeThumb::Lower) => 1,
                    Some(RangeThumb::Upper) => 2,
                    None => 0,
                },
                Ordering::SeqCst,
            );
            for effect in effects {
                match effect {
                    RangeSliderEffect::EmitValueChange { value } => {
                        if value == live {
                            continue;
                        }
                        if let Some(handler) = &on_change {
                            handler(value.0, value.1);
                        }
                    }
                    RangeSliderEffect::EmitValueCommit { value } => {
                        if let Some(handler) = &on_value_commit {
                            handler(value.0, value.1);
                        }
                    }
                }
            }
        }));
    }

    // ── Fixed whole-capsule anchors (g18.022) ──
    //
    // One stable text layout (lower at the logical start, label centered,
    // upper at the logical end) painted through window/remainder clip
    // containers. Glyph coordinates never depend on the selected window;
    // crossing a fill boundary changes only the painted foreground. Vertical
    // keeps upright text: upper value at the physical top, label centered,
    // lower value at the physical bottom.
    let paint_text = layout.label_inline || layout.lower_inline || layout.upper_inline;
    let row_span = if vertical {
        capsule_cross
    } else {
        capsule_span
    };
    let row_height = if vertical {
        capsule_span
    } else {
        capsule_cross
    };
    let make_row = |role_color: poodle_node::ColorValue, role_fill: &str, role_text: &str| {
        let mut row = Node::container();
        row.style.descriptor.layout.width = LayoutSizing::Fixed(row_span);
        row.style.descriptor.layout.height = LayoutSizing::Fixed(row_height);
        row.style.descriptor.layout.direction = if vertical {
            LayoutDirection::Column
        } else {
            LayoutDirection::Row
        };
        row.style.descriptor.layout.alignment.main = MainAxisAlignment::SpaceBetween;
        row.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        let inset = rem_to_px(0.5);
        row.style.descriptor.layout.spacing.padding.left = inset;
        row.style.descriptor.layout.spacing.padding.right = inset;
        // g18.024: a fixed, value-independent block inset keeps the anchored
        // text fully inside the rail at every shared size.
        if vertical {
            let block_inset = rem_to_px(0.25);
            row.style.descriptor.layout.spacing.padding.top = block_inset;
            row.style.descriptor.layout.spacing.padding.bottom = block_inset;
        }
        let slot = |content: Option<&str>, id: &str| {
            let mut node = Node::text(content.unwrap_or_default().to_owned());
            node.id = Some(id.to_owned());
            node.style.descriptor.text_color = Some(role_color);
            node.style.text_size = Some(font_px);
            node.style.no_wrap = true;
            node.style.flex_none = true;
            node
        };
        // Physical order along the paint axis. Horizontal LTR: lower, label,
        // upper. Horizontal RTL mirrors so lower stays at the logical start.
        // Vertical stays upright: upper at the physical top, label centered
        // on the exact rail middle as an absolute overlay (g18.024, matching
        // the web row), lower at the physical bottom.
        row = if vertical {
            let mut label_wrap = Node::container();
            label_wrap.style.descriptor.layout.direction = LayoutDirection::Column;
            label_wrap.style.descriptor.layout.alignment.main = MainAxisAlignment::Center;
            label_wrap.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
            label_wrap.position = NodePosition::Absolute {
                top: Some(0.0),
                left: Some(0.0),
                right: Some(0.0),
                bottom: Some(0.0),
            };
            let label_wrap = label_wrap.child(slot(
                label.as_deref().filter(|_| layout.label_inline),
                "block-range-slider-label",
            ));
            row.child(slot(
                upper_text.as_deref(),
                "block-range-slider-value-upper",
            ))
            .child(label_wrap)
            .child(slot(
                lower_text.as_deref(),
                "block-range-slider-value-lower",
            ))
        } else if rtl {
            row.child(slot(
                upper_text.as_deref(),
                "block-range-slider-value-upper",
            ))
            .child(slot(
                label.as_deref().filter(|_| layout.label_inline),
                "block-range-slider-label",
            ))
            .child(slot(
                lower_text.as_deref(),
                "block-range-slider-value-lower",
            ))
        } else {
            row.child(slot(
                lower_text.as_deref(),
                "block-range-slider-value-lower",
            ))
            .child(slot(
                label.as_deref().filter(|_| layout.label_inline),
                "block-range-slider-label",
            ))
            .child(slot(
                upper_text.as_deref(),
                "block-range-slider-value-upper",
            ))
        };
        stamp_forced_color(&mut row, role_fill, role_text);
        row
    };

    // Clip containers: each holds the full-capsule row offset so the glyph
    // coordinates stay identical across copies. `clip_origin`/`clip_span`
    // are measured from the logical start (left for horizontal, bottom for
    // vertical). Horizontal pins the row to the capsule's left edge; vertical
    // pins it to the capsule's top edge: the row offset cancels the clip's
    // top-edge distance from the capsule top (g18.024 review fix — reusing
    // the horizontal `-origin` shift misaligned every vertical layer).
    let clip_pair = |row: Node, clip_origin: f32, clip_span: f32| -> Node {
        let mut clip = Node::container();
        clip.style.descriptor.layout.width =
            LayoutSizing::Fixed(if vertical { capsule_cross } else { clip_span });
        clip.style.descriptor.layout.height =
            LayoutSizing::Fixed(if vertical { clip_span } else { capsule_cross });
        clip.style.descriptor.layout.overflow_x = LayoutOverflow::Hidden;
        clip.style.descriptor.layout.overflow_y = LayoutOverflow::Hidden;
        let mut offset_row = row;
        let offset = if vertical {
            clip_origin + clip_span - capsule_span
        } else {
            -clip_origin
        };
        offset_row.position = NodePosition::Absolute {
            top: if vertical { Some(offset) } else { Some(0.0) },
            left: if vertical { Some(0.0) } else { Some(offset) },
            right: None,
            bottom: None,
        };
        clip.child(offset_row)
    };

    let selected_clip = if paint_text {
        let window_span = (physical_hi - physical_lo).max(0.0) * capsule_span;
        let row = make_row(selected_text_color, "selection", "selection-text");
        let mut clip = clip_pair(row, physical_lo * capsule_span, window_span);
        clip.id = Some("block-range-slider-clip-selected".to_owned());
        if vertical {
            // The window is the region [lo, hi] above the logical bottom,
            // mirroring the horizontal `left` offset: the clip hangs
            // `lo` above the capsule's bottom edge (g18.024 review fix).
            clip.position = NodePosition::Absolute {
                top: None,
                left: Some(0.0),
                right: Some(0.0),
                bottom: Some(physical_lo * capsule_span),
            };
        } else {
            clip.position = NodePosition::Absolute {
                top: Some(0.0),
                left: Some(physical_lo * capsule_span),
                right: None,
                bottom: Some(0.0),
            };
        }
        Some(clip)
    } else {
        None
    };
    let remainder_start_clip = if paint_text {
        let start_span = physical_lo * capsule_span;
        let row = make_row(remainder_text_color, "canvas", "canvas-text");
        let mut clip = clip_pair(row, 0.0, start_span);
        clip.id = Some("block-range-slider-clip-remainder-start".to_owned());
        clip.position = if vertical {
            // Vertical remainder-start is the bottom region, below the window.
            NodePosition::Absolute {
                top: None,
                left: Some(0.0),
                right: Some(0.0),
                bottom: Some(0.0),
            }
        } else {
            NodePosition::Absolute {
                top: Some(0.0),
                left: Some(0.0),
                right: None,
                bottom: Some(0.0),
            }
        };
        Some(clip)
    } else {
        None
    };
    let remainder_end_clip = if paint_text {
        let end_span = (capsule_span - physical_hi * capsule_span).max(0.0);
        let row = make_row(remainder_text_color, "canvas", "canvas-text");
        let mut clip = clip_pair(row, physical_hi * capsule_span, end_span);
        clip.id = Some("block-range-slider-clip-remainder-end".to_owned());
        if vertical {
            // Vertical remainder-end is the top region, above the window.
            clip.position = NodePosition::Absolute {
                top: Some(0.0),
                left: Some(0.0),
                right: Some(0.0),
                bottom: None,
            };
        } else {
            clip.position = NodePosition::Absolute {
                top: Some(0.0),
                left: Some(physical_hi * capsule_span),
                right: None,
                bottom: Some(0.0),
            };
        }
        Some(clip)
    } else {
        None
    };

    let mut capsule = Node::container();
    if vertical {
        capsule.style.fill_height = true;
        capsule.style.descriptor.layout.width = LayoutSizing::Fixed(capsule_cross);
        capsule.style.min_width = Some(capsule_cross);
        capsule.style.descriptor.layout.direction = LayoutDirection::Column;
    } else {
        capsule.style.fill_width = true;
        capsule.style.descriptor.layout.height = LayoutSizing::Fixed(capsule_cross);
        capsule.style.min_height = Some(capsule_cross);
        capsule.style.descriptor.layout.direction = LayoutDirection::Row;
    }
    capsule.style.descriptor.background = Some(remainder_fill);
    let corners = &mut capsule.style.descriptor.corner_radii;
    corners.top_left = capsule_radius;
    corners.top_right = capsule_radius;
    corners.bottom_right = capsule_radius;
    corners.bottom_left = capsule_radius;
    capsule.position = NodePosition::Relative;
    stamp_forced_color(&mut capsule, "canvas", "canvas-text");

    let window_fill = if visual.negative_fill_span_norm > 0.0 {
        negative
    } else {
        accent
    };
    // Vertical fills grow along the block axis (height) with the cross axis
    // filled; horizontal fills grow along the inline axis (g18.024 review
    // fix — a width percentage on the vertical capsule grew sideways).
    let selected = || {
        let mut node = Node::container();
        node.id = Some("block-range-slider-fill".to_owned());
        if vertical {
            node.style.height_pct = Some((hi - lo).max(0.0));
            node.style.fill_width = true;
        } else {
            node.style.width_pct = Some((hi - lo).max(0.0));
            node.style.fill_height = true;
        }
        node.style.descriptor.background = Some(window_fill);
        if visual.negative_fill_span_norm <= 0.0 {
            node.style
                .shadow_layers
                .extend(edge_hairline(ctx, "color.accent.edge"));
        }
        stamp_forced_color(&mut node, "selection", "selection-text");
        node
    };
    let remainder = || {
        let mut node = Node::container();
        node.style.flex_fill = true;
        if vertical {
            node.style.fill_width = true;
        } else {
            node.style.fill_height = true;
        }
        node.style.descriptor.background = Some(remainder_fill);
        stamp_forced_color(&mut node, "canvas", "canvas-text");
        node
    };
    // g18.024: the window paints at [lo, hi] along the paint axis, matching
    // the web inset (`inset-inline-start: lo` / `bottom: lo`). A leading or
    // trailing spacer holds the `lo` offset: before the fill for LTR
    // horizontal, after it (from the physical top) for RTL and vertical.
    let window_offset_spacer = || {
        let mut node = Node::container();
        if vertical {
            node.style.height_pct = Some(lo.clamp(0.0, 1.0));
            node.style.fill_width = true;
        } else {
            node.style.width_pct = Some(lo.clamp(0.0, 1.0));
            node.style.fill_height = true;
        }
        node
    };
    // Paint order: window fill, remainder fill, text clips.
    if vertical || rtl {
        capsule = capsule
            .child(remainder())
            .child(selected())
            .child(window_offset_spacer());
    } else {
        capsule = capsule
            .child(window_offset_spacer())
            .child(selected())
            .child(remainder());
    }
    if let Some(clip) = remainder_start_clip {
        capsule = capsule.child(clip);
    }
    if let Some(clip) = selected_clip {
        capsule = capsule.child(clip);
    }
    if let Some(clip) = remainder_end_clip {
        capsule = capsule.child(clip);
    }

    // Signed centre offset for the anchor layers (see the Slider renderer):
    // negative below lg where the hit overflows the capsule, positive at
    // lg/xl where the capsule is the larger of the two (g18.024 review fix).
    let inset = block_hit_inset(hit_px, capsule_cross);
    let anchor_offset = (capsule_cross - hit_px) * 0.5;
    let mut surface = if vertical {
        let mut capsule = capsule;
        capsule.position = NodePosition::Absolute {
            top: Some(0.0),
            left: Some(0.0),
            right: Some(0.0),
            bottom: Some(0.0),
        };
        // Vertical anchors: upper value at the physical top, lower value at
        // the physical bottom, both hung centred on the cross axis. The hit
        // layers overflow centred on the capsule-sized surface (g18.024);
        // the spacers seed `1 - value` from the physical top because the
        // vertical scrub axis is bottom-referenced (g18.024 review fix).
        let lower_anchor =
            fraction_anchor_vertical(1.0 - lo, hit_px, thumb_lo, hit_px * 0.5, anchor_offset);
        let upper_anchor =
            fraction_anchor_vertical(1.0 - hi, hit_px, thumb_hi, hit_px * 0.5, anchor_offset);
        let mut s = block_surface_vertical(capsule_cross);
        s = s.child(capsule).child(lower_anchor).child(upper_anchor);
        s
    } else {
        let mut capsule = capsule;
        capsule.position = NodePosition::Absolute {
            top: Some(0.0),
            left: Some(0.0),
            right: Some(0.0),
            bottom: None,
        };
        let lower_anchor =
            fraction_anchor(physical_lo, hit_px, thumb_lo, hit_px * 0.5, anchor_offset);
        let upper_anchor =
            fraction_anchor(physical_hi, hit_px, thumb_hi, hit_px * 0.5, anchor_offset);
        let mut s = block_surface(capsule_cross);
        s = s.child(capsule).child(lower_anchor).child(upper_anchor);
        s
    };
    if let Some(handler) = scrub_handler {
        let axis = if vertical {
            ScrubAxis::Vertical
        } else {
            ScrubAxis::Horizontal
        };
        let mut grab = block_grab_with_axis(handler, axis, inset);
        grab.id = Some("block-range-slider-grab".to_owned());
        surface = surface.child(grab);
    }

    let mut el = Node::container();
    if vertical {
        el.style.fill_height = true;
        el.style.descriptor.layout.width = LayoutSizing::Fixed(capsule_cross);
        el.style.min_width = Some(capsule_cross);
        el.style.min_height = Some(rem_to_px(10.0));
        el.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
    } else {
        el.style.fill_width = true;
        el.style.descriptor.layout.direction = LayoutDirection::Column;
    }
    el.a11y.role = Some(NodeRole::Group);
    el.roles.insert("appearance".to_owned(), "block".to_owned());
    el.roles.insert(
        "orientation".to_owned(),
        node_orientation(spec.orientation).as_str().to_owned(),
    );
    el.roles.insert(
        "direction".to_owned(),
        if rtl { "rtl" } else { "ltr" }.to_owned(),
    );
    el.roles.insert(
        "size".to_owned(),
        match effective_size {
            ControlSize::Xs => "xs",
            ControlSize::Sm => "sm",
            ControlSize::Md => "md",
            ControlSize::Lg => "lg",
            ControlSize::Xl => "xl",
        }
        .to_owned(),
    );
    el.roles.insert(
        "density".to_owned(),
        match density {
            poodle_specs::ControlDensity::Compact => "compact",
            poodle_specs::ControlDensity::Default => "default",
            poodle_specs::ControlDensity::Comfortable => "comfortable",
        }
        .to_owned(),
    );
    el = el.child(surface);
    if spec.is_disabled {
        el.style.descriptor.opacity = ctx.theme().resolve_opacity(spec.disabled_opacity_token());
        el.interaction.disabled = true;
        stamp_disabled_roles(&mut el);
    }
    el
}

#[cfg(test)]
mod tests {
    use super::*;
    use poodle_node::NodeKind;
    use poodle_specs::{Orientation, RangeSliderSpec};

    use crate::test_support::test_theme as theme;

    fn spec() -> RangeSliderSpec {
        RangeSliderSpec::new(20.0, 80.0).with_bounds(0.0, 100.0)
    }

    /// Records every `(low, high)` the component reports.
    fn armed(spec: &RangeSliderSpec) -> (Node, std::sync::Arc<std::sync::Mutex<Vec<(f64, f64)>>>) {
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = std::sync::Arc::clone(&seen);
        let theme = theme();
        let root = RenderContext::new(&theme);
        let ctx = if spec.variant == poodle_specs::SliderVariant::Block {
            use poodle_headless::slider::measure_block_advance;
            root.with_block_layout(160.0, Arc::new(measure_block_advance))
        } else {
            root
        };
        let node = range_slider(
            spec,
            &ctx,
            RangeSliderHandlers {
                on_change: Some(Arc::new(move |lo, hi| sink.lock().unwrap().push((lo, hi)))),
                ..RangeSliderHandlers::default()
            },
        );
        (node, seen)
    }

    fn scrub(node: &Node) -> Arc<dyn Fn(f32, ScrubPhase) + Send + Sync> {
        Arc::clone(
            node.find(&|n| n.interaction.on_scrub.is_some())
                .expect("something carries the scrub")
                .interaction
                .on_scrub
                .as_ref()
                .unwrap(),
        )
    }

    /// The fraction is measured across whichever node carries the handler, so
    /// it has to be the full-width grab area. On a thumb it would be measured
    /// across that thumb's own few pixels and jump wildly.
    #[test]
    fn the_grab_overlay_carries_the_scrub_and_the_thumbs_do_not() {
        let (node, _) = armed(&spec());
        let carrier = node
            .find(&|n| n.interaction.on_scrub.is_some())
            .expect("grab area");
        // g18.024: the grab spans the track via opposing inline anchors and
        // overflows the cross axis by the hit inset — no fill sizing, which
        // would win over the insets and leave the overflow band dead.
        match carrier.position {
            NodePosition::Absolute {
                left: Some(left),
                right: Some(right),
                top: Some(top),
                bottom: Some(bottom),
            } => {
                assert_eq!(left, 0.0);
                assert_eq!(right, 0.0);
                assert!(top <= 0.0 && bottom <= 0.0 && top == bottom);
            }
            other => panic!("the grab area is an inset-sized overlay: {other:?}"),
        }
        // Exactly one node scrubs: two would fight over the same gesture.
        fn count_scrubs(node: &Node) -> usize {
            usize::from(node.interaction.on_scrub.is_some())
                + node.children.iter().map(count_scrubs).sum::<usize>()
        }
        assert_eq!(count_scrubs(&node), 1);
        assert_eq!(carrier.interaction.scrub_axis, ScrubAxis::Horizontal);
    }

    #[test]
    fn an_embedded_vertical_spec_still_scrubs_the_horizontal_geometry() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let spec = spec()
            .with_orientation(Orientation::Vertical)
            .with_variant(SliderVariant::Embedded);
        let node = range_slider(
            &spec,
            &ctx,
            RangeSliderHandlers {
                on_change: Some(Arc::new(|_, _| {})),
                ..RangeSliderHandlers::default()
            },
        );
        let carrier = node
            .find(&|n| n.interaction.on_scrub.is_some())
            .expect("grab area");
        assert_eq!(carrier.interaction.scrub_axis, ScrubAxis::Horizontal);
        assert!(
            carrier.style.fill_width,
            "vertical embedded layout stays a horizontal overlay"
        );
    }

    /// Pressing the track moves the *nearer* thumb there — the behaviour a
    /// delta could not express at all, because a delta has no idea where the
    /// press landed.
    #[test]
    fn pressing_the_track_moves_the_nearest_thumb_to_the_press() {
        let (node, seen) = armed(&spec());
        scrub(&node)(0.1, ScrubPhase::Press);
        assert_eq!(seen.lock().unwrap().last().copied(), Some((10.0, 80.0)));

        let (node, seen) = armed(&spec());
        scrub(&node)(0.9, ScrubPhase::Press);
        assert_eq!(seen.lock().unwrap().last().copied(), Some((20.0, 90.0)));
    }

    /// Once the press has chosen a thumb, the gesture keeps it. Dragging the
    /// lower thumb up past the upper must not silently hand the drag over.
    #[test]
    fn a_drag_keeps_the_thumb_the_press_chose() {
        let (node, seen) = armed(&spec());
        let scrub = scrub(&node);
        scrub(0.1, ScrubPhase::Press); // grabs the lower thumb
        scrub(0.5, ScrubPhase::Drag);
        scrub(0.95, ScrubPhase::Drag); // past the upper thumb
        let last = seen.lock().unwrap().last().copied().unwrap();
        assert_eq!(
            last.0, 80.0,
            "the lower thumb keeps the gesture, clamped at its partner"
        );
    }

    /// gpui delivers a click at the end of a drag as well as for a bare press.
    /// Treating that as a new press would re-pick a thumb from wherever the
    /// pointer stopped and move it again.
    #[test]
    fn the_click_that_ends_a_drag_changes_nothing() {
        let (node, seen) = armed(&spec());
        let scrub = scrub(&node);
        scrub(0.1, ScrubPhase::Press);
        scrub(0.4, ScrubPhase::Drag);
        let after_drag = seen.lock().unwrap().last().copied().unwrap();
        scrub(0.4, ScrubPhase::Release);
        assert_eq!(seen.lock().unwrap().last().copied(), Some(after_drag));
        scrub(0.4, ScrubPhase::Press); // stray click after release must not move again
        assert_eq!(seen.lock().unwrap().last().copied(), Some(after_drag));
    }

    #[test]
    fn track_thickness_scales_with_size() {
        assert_eq!(track_thickness_rem(ControlSize::Xs), 0.1875);
        assert_eq!(track_thickness_rem(ControlSize::Sm), 0.25);
        assert_eq!(track_thickness_rem(ControlSize::Md), 0.375);
        assert_eq!(track_thickness_rem(ControlSize::Lg), 0.5);
        assert_eq!(track_thickness_rem(ControlSize::Xl), 0.625);
    }

    /// Contract §6 / g14.003: each thumb is an identified slider with its own
    /// accessible name. Default names apply when aria_label is absent, so the
    /// a11y audit never sees an unnamed slider.
    #[test]
    fn each_thumb_exposes_the_slider_role() {
        let named = spec().with_aria_label("Price range");
        let theme = theme();
        use poodle_headless::slider::measure_block_advance;
        let root = RenderContext::new(&theme);
        let ctx = root.with_block_layout(160.0, Arc::new(measure_block_advance));
        let node = range_slider(&named, &ctx, RangeSliderHandlers::default());
        let lower = node
            .find(&|n| n.id.as_deref() == Some("range-slider-lower"))
            .expect("lower thumb");
        let upper = node
            .find(&|n| n.id.as_deref() == Some("range-slider-upper"))
            .expect("upper thumb");
        assert_eq!(lower.a11y.role, Some(NodeRole::Slider));
        assert_eq!(upper.a11y.role, Some(NodeRole::Slider));
        assert_eq!(lower.a11y.label.as_deref(), Some("Price range minimum"));
        assert_eq!(upper.a11y.label.as_deref(), Some("Price range maximum"));
        assert_eq!(lower.a11y.value, Some(20.0));
        assert_eq!(upper.a11y.value, Some(80.0));
        assert!(lower.interaction.focusable);
        assert!(upper.interaction.focusable);
        assert_eq!(node.a11y.role, Some(NodeRole::Group));
    }

    /// g14.004 retained regression. The embedded controls declared no
    /// orientation, so a vertical fader announced itself as a horizontal
    /// slider and arrow-key expectations were unstated. Found through Tabs,
    /// which embeds them; fixed where it belongs.
    #[test]
    fn embedded_thumbs_announce_their_orientation() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        for orientation in [
            poodle_specs::Orientation::Horizontal,
            poodle_specs::Orientation::Vertical,
        ] {
            let embedded = spec()
                .with_embedded_control(poodle_specs::SliderPolarity::Unipolar)
                .with_orientation(orientation);
            let node = range_slider(&embedded, &ctx, RangeSliderHandlers::default());
            let expected = match orientation {
                Orientation::Horizontal => poodle_node::NodeOrientation::Horizontal,
                Orientation::Vertical => poodle_node::NodeOrientation::Vertical,
            };
            for id in ["range-slider-lower", "range-slider-upper"] {
                let thumb = node
                    .find(&|n| n.id.as_deref() == Some(id))
                    .unwrap_or_else(|| panic!("{id} exists"));
                assert_eq!(thumb.a11y.orientation, Some(expected));
            }
        }
    }

    #[test]
    fn unnamed_controls_still_name_their_thumbs() {
        let theme = theme();
        use poodle_headless::slider::measure_block_advance;
        let root = RenderContext::new(&theme);
        let ctx = root.with_block_layout(160.0, Arc::new(measure_block_advance));
        let node = range_slider(&spec(), &ctx, RangeSliderHandlers::default());
        let lower = node
            .find(&|n| n.id.as_deref() == Some("range-slider-lower"))
            .expect("lower thumb");
        assert_eq!(lower.a11y.label.as_deref(), Some("Minimum value"));
        assert_eq!(lower.a11y.role, Some(NodeRole::Slider));
    }

    #[test]
    fn block_hits_are_forty_four() {
        let theme = theme();
        let root = RenderContext::new(&theme);
        let ctx = {
            use poodle_headless::slider::measure_block_advance;
            root.with_block_layout(160.0, Arc::new(measure_block_advance))
        };
        let node = range_slider(
            &RangeSliderSpec {
                size: Some(poodle_specs::ControlSize::Xs),
                ..RangeSliderSpec::new(50.0, 50.0).with_bounds(0.0, 100.0)
            },
            &ctx,
            RangeSliderHandlers {
                on_change: Some(Arc::new(|_, _| {})),
                ..RangeSliderHandlers::default()
            },
        );
        for id in ["range-slider-lower", "range-slider-upper"] {
            let hit = node.find(&|n| n.id.as_deref() == Some(id)).expect(id);
            assert_eq!(hit.style.descriptor.layout.width, LayoutSizing::Fixed(44.0));
            assert_eq!(
                hit.style.descriptor.layout.height,
                LayoutSizing::Fixed(44.0)
            );
            assert_eq!(hit.a11y.role, Some(NodeRole::Slider));
            assert!(hit.interaction.focusable);
        }
        let selected = node
            .find(&|n| n.roles.get("forced-color-fill").map(String::as_str) == Some("selection"));
        let remainder =
            node.find(&|n| n.roles.get("forced-color-fill").map(String::as_str) == Some("canvas"));
        assert!(selected.is_some());
        assert!(remainder.is_some());
        assert_ne!(
            selected.unwrap().roles.get("forced-color-fill"),
            remainder.unwrap().roles.get("forced-color-fill")
        );
    }

    #[test]
    fn block_fit_follows_context_span_and_measure() {
        let theme = theme();
        let spec = RangeSliderSpec {
            visible_lower_text: Some("20".into()),
            visible_upper_text: Some("80".into()),
            ..RangeSliderSpec::new(20.0, 80.0)
                .with_bounds(0.0, 100.0)
                .with_visible_label("AB")
        };
        let measure: crate::context::BlockTextMeasure =
            Arc::new(|text: &str, _font| text.chars().count() as f32 * 30.0);
        let root = RenderContext::new(&theme);
        // Wide capsule: all three fixed anchors coexist.
        let wide = root.with_block_layout(300.0, Arc::clone(&measure));
        let wide_node = range_slider(&spec, &wide, RangeSliderHandlers::default());
        assert!(wide_node
            .find(&|n| n.roles.get("part").map(String::as_str) == Some("fallback"))
            .is_none());
        let label_paints = wide_node
            .find(&|n| matches!(&n.kind, NodeKind::Text { content } if content == "AB"))
            .is_some();
        assert!(label_paints, "the optional label paints when it coexists");

        // Narrow capsule: the optional label is the only item suppressed;
        // the required endpoints keep painting and no fallback line exists.
        let narrow = root.with_block_layout(100.0, measure);
        let narrow_node = range_slider(&spec, &narrow, RangeSliderHandlers::default());
        assert!(narrow_node
            .find(&|n| matches!(&n.kind, NodeKind::Text { content } if content == "AB"))
            .is_none());
        assert!(narrow_node
            .find(&|n| matches!(&n.kind, NodeKind::Text { content } if content == "20"))
            .is_some());
        assert!(narrow_node
            .find(&|n| matches!(&n.kind, NodeKind::Text { content } if content == "80"))
            .is_some());
        assert!(narrow_node
            .find(&|n| n.roles.get("part").map(String::as_str) == Some("fallback"))
            .is_none());
    }

    #[test]
    fn block_pointer_tie_chooses_upper_and_does_not_swap() {
        let theme = theme();
        let root = RenderContext::new(&theme);
        let ctx = {
            use poodle_headless::slider::measure_block_advance;
            root.with_block_layout(160.0, Arc::new(measure_block_advance))
        };
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = std::sync::Arc::clone(&seen);
        let node = range_slider(
            &RangeSliderSpec::new(50.0, 50.0).with_bounds(0.0, 100.0),
            &ctx,
            RangeSliderHandlers {
                on_change: Some(Arc::new(move |lo, hi| sink.lock().unwrap().push((lo, hi)))),
                on_value_commit: None,
            },
        );
        let scrub = scrub(&node);
        scrub(0.5, ScrubPhase::Press);
        scrub(0.8, ScrubPhase::Drag);
        scrub(0.2, ScrubPhase::Drag);
        assert_eq!(
            seen.lock().unwrap().as_slice(),
            &[(50.0, 80.0), (50.0, 50.0)]
        );
        let upper = node
            .find(&|n| n.id.as_deref() == Some("range-slider-upper"))
            .expect("upper");
        assert!(upper.interaction.on_key.is_some());
    }

    #[test]
    fn vertical_range_block_keeps_upright_text_and_a_vertical_scrub() {
        let theme = theme();
        use poodle_headless::slider::measure_block_advance;
        let root = RenderContext::new(&theme);
        let ctx = root.with_block_layout(240.0, Arc::new(measure_block_advance));
        let spec = spec().with_orientation(Orientation::Vertical);
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = std::sync::Arc::clone(&seen);
        let node = range_slider(
            &spec,
            &ctx,
            RangeSliderHandlers {
                on_change: Some(Arc::new(move |lo, hi| sink.lock().unwrap().push((lo, hi)))),
                ..RangeSliderHandlers::default()
            },
        );
        assert_eq!(
            node.find(&|n| n.interaction.on_scrub.is_some())
                .expect("grab area")
                .interaction
                .scrub_axis,
            ScrubAxis::Vertical
        );
        // Upright text: the upper value paints at the physical top, the lower
        // at the physical bottom. Both endpoint strings stay inside the
        // capsule; no fallback exists.
        let texts = node.texts();
        assert!(texts.iter().any(|t| *t == "20"));
        assert!(texts.iter().any(|t| *t == "80"));
        assert!(node
            .find(&|n| n.roles.get("part").map(String::as_str) == Some("fallback"))
            .is_none());
        let lower = node
            .find(&|n| n.id.as_deref() == Some("range-slider-lower"))
            .expect("lower thumb");
        assert_eq!(
            lower.a11y.orientation,
            Some(poodle_node::NodeOrientation::Vertical)
        );
    }
}
