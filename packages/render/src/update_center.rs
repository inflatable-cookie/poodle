//! UpdateCenter — a titlebar trigger whose popover hosts UpdateStatus.
//!
//! Contract: `docs/contracts/components/update-center.md`
//!
//! Presence is an authority read. `hidden` collapses the tree entirely.
//! Attention draws the indicator dot; downloading replaces the glyph with a
//! progress ring (indeterminate when `fraction` is `None`).

use std::sync::Arc;

use poodle_headless::update::{update_download_label, UpdatePresence, UpdateProgressProjection};
use poodle_node::{
    CrossAxisAlignment, LayoutDirection, LayoutSizing, MainAxisAlignment, Node, NodePosition,
};
use poodle_specs::{
    ButtonVariant, IconButtonSpec, PopoverSpec, SemanticControlSizeRole, SpinnerSize, SpinnerSpec,
    SpinnerTone, SpinnerVariant, UpdateCenterSpec,
};

use crate::context::RenderContext;
use crate::floating_overlay::floating_overlay;
use crate::icon_button::icon_button;
use crate::popover::popover_surface;
use crate::presentation::{control_height_rem, rem_to_px};
use crate::spinner::spinner;
use crate::update_status::{update_status, UpdateStatusHandlers};

#[derive(Default)]
pub struct UpdateCenterHandlers {
    pub instance_id: Option<String>,
    pub on_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    pub on_check: Option<Arc<dyn Fn() + Send + Sync>>,
    pub on_install: Option<Arc<dyn Fn() + Send + Sync>>,
    pub on_defer: Option<Arc<dyn Fn() + Send + Sync>>,
    pub on_download_again: Option<Arc<dyn Fn() + Send + Sync>>,
    pub on_confirm_open_change: Option<Arc<dyn Fn(bool) + Send + Sync>>,
}

pub fn update_center(
    spec: &UpdateCenterSpec,
    ctx: &RenderContext<'_>,
    handlers: UpdateCenterHandlers,
) -> Node {
    if spec.presence == UpdatePresence::Hidden {
        return Node::container();
    }

    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);
    let anchor_size = rem_to_px(control_height_rem(effective_size));
    let open = spec.current_open();
    let downloading = matches!(
        spec.progress,
        Some(UpdateProgressProjection::Downloading { .. })
    );
    let download_fraction = match spec.progress {
        Some(UpdateProgressProjection::Downloading { fraction }) => fraction,
        _ => None,
    };
    let trigger_label = if downloading {
        update_download_label(download_fraction)
    } else {
        spec.effective_trigger_label().to_string()
    };

    let open_handler = handlers
        .on_open_change
        .clone()
        .map(|handler| Arc::new(move || handler(!open)) as Arc<dyn Fn() + Send + Sync>);
    let mut trigger_spec = IconButtonSpec::new()
        .with_variant(ButtonVariant::Ghost)
        .with_aria_label(trigger_label)
        .with_tooltip(&spec.title)
        .with_expanded(open)
        .with_size(effective_size)
        .with_size_role(SemanticControlSizeRole::Control)
        .with_density(density);
    if !downloading {
        trigger_spec = trigger_spec.with_icon("download");
    }
    let mut trigger_button = icon_button(&trigger_spec, ctx, open_handler);
    if let Some(scope) = &handlers.instance_id {
        trigger_button.id = Some(format!("{scope}-trigger"));
    } else {
        trigger_button.id = Some("update-center-trigger".to_string());
    }
    if let Some(fraction) = download_fraction {
        let mut ring = Node::progress_ring(fraction as f32);
        ring.style.descriptor.layout.width = LayoutSizing::Fixed(16.0);
        ring.style.descriptor.layout.height = LayoutSizing::Fixed(16.0);
        ring.style.descriptor.border.color = ctx.theme().resolve_color("color.border.subtle");
        ring.style.descriptor.text_color = Some(ctx.theme().resolve_color("color.accent.line"));
        trigger_button = trigger_button.child(ring);
    } else if downloading {
        trigger_button = trigger_button.child(spinner(
            &SpinnerSpec::new()
                .with_variant(SpinnerVariant::Ring)
                .with_size(SpinnerSize::Md)
                .with_tone(SpinnerTone::Accent),
            ctx,
        ));
    }
    let trigger = trigger_with_attention(trigger_button, spec.presence, ctx);

    let surface = open.then(|| {
        let mut header = Node::text(&spec.title);
        header.style.text_size = Some(rem_to_px(1.0));
        header.style.text_weight = Some(600);
        header.style.descriptor.text_color = Some(ctx.theme().resolve_color("color.text.primary"));

        let status = update_status(
            &spec.status_spec(),
            ctx,
            UpdateStatusHandlers {
                instance_id: handlers.instance_id.clone(),
                on_check: handlers.on_check.clone(),
                on_install: handlers.on_install.clone(),
                on_defer: handlers.on_defer.clone(),
                on_download_again: handlers.on_download_again.clone(),
                on_confirm_open_change: handlers.on_confirm_open_change.clone(),
            },
        );

        let mut body = Node::container();
        {
            let s = &mut body.style;
            s.descriptor.layout.direction = LayoutDirection::Column;
            s.descriptor.layout.spacing.gap = ctx.theme().resolve_space("space.stack.md");
        }
        let content = body.child(header).child(status);
        let popover_spec = PopoverSpec::new()
            .with_open(true)
            .with_placement(spec.placement)
            .with_aria_label(spec.effective_aria_label())
            .with_surface_min_width_rem(poodle_specs::Rem::try_new(16.0).expect("valid rem"))
            .with_surface_max_width_rem(poodle_specs::Rem::try_new(24.0).expect("valid rem"));
        popover_surface(&popover_spec, ctx, Some(content))
    });

    let mut root = floating_overlay(
        trigger,
        surface,
        spec.placement,
        anchor_size,
        anchor_size,
        crate::floating_overlay::OVERLAY_GAP_PX,
    );
    root.roles.insert(
        "presence".to_owned(),
        match spec.presence {
            UpdatePresence::Hidden => "hidden".to_string(),
            UpdatePresence::Quiet => "quiet".to_string(),
            UpdatePresence::Attention => "attention".to_string(),
        },
    );
    root
}

fn trigger_with_attention(
    trigger: Node,
    presence: UpdatePresence,
    ctx: &RenderContext<'_>,
) -> Node {
    let mut wrapper = Node::container();
    wrapper.position = NodePosition::Relative;
    wrapper.style.descriptor.layout.direction = LayoutDirection::Row;
    wrapper = wrapper.child(trigger);

    if presence != UpdatePresence::Attention {
        return wrapper;
    }

    let mut dot = Node::container();
    dot.position = NodePosition::Absolute {
        top: Some(-rem_to_px(0.1)),
        left: None,
        right: Some(-rem_to_px(0.1)),
        bottom: None,
    };
    {
        let s = &mut dot.style;
        s.descriptor.layout.width = LayoutSizing::Fixed(rem_to_px(0.5));
        s.descriptor.layout.height = LayoutSizing::Fixed(rem_to_px(0.5));
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        s.descriptor.layout.alignment.main = MainAxisAlignment::Center;
        s.descriptor.background = Some(ctx.theme().resolve_color("color.accent.base"));
        s.descriptor.corner_radii.top_left = 999.0;
        s.descriptor.corner_radii.top_right = 999.0;
        s.descriptor.corner_radii.bottom_right = 999.0;
        s.descriptor.corner_radii.bottom_left = 999.0;
    }
    wrapper.child(dot)
}

#[cfg(test)]
mod tests {
    use super::*;
    use poodle_headless::update::{
        OfferReason, UpdateAvailabilityProjection, UpdateControllerStatus,
    };

    use crate::test_support::test_theme as theme;

    fn texts(node: &Node) -> Vec<String> {
        node.texts()
            .into_iter()
            .map(str::to_string)
            .filter(|t| !t.is_empty())
            .collect()
    }

    fn offer() -> UpdateAvailabilityProjection {
        UpdateAvailabilityProjection::Offer {
            version: "1.4.0".to_string(),
            reason: OfferReason::Staged,
            notes: None,
        }
    }

    #[test]
    fn hidden_presence_collapses_the_tree() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = update_center(
            &UpdateCenterSpec::new(UpdatePresence::Hidden)
                .with_status(UpdateControllerStatus::Ready)
                .with_availability(offer()),
            &ctx,
            UpdateCenterHandlers::default(),
        );
        assert!(node.children.is_empty());
        assert!(texts(&node).is_empty());
        assert!(node.roles.get("presence").is_none());
    }

    #[test]
    fn quiet_renders_a_trigger_without_an_attention_dot() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = update_center(
            &UpdateCenterSpec::new(UpdatePresence::Quiet)
                .with_status(UpdateControllerStatus::Ready)
                .with_availability(offer()),
            &ctx,
            UpdateCenterHandlers::default(),
        );
        assert_eq!(
            node.roles.get("presence").map(String::as_str),
            Some("quiet")
        );
        assert_eq!(
            node.children.len(),
            1,
            "quiet is the trigger only — no attention dot"
        );
    }

    #[test]
    fn attention_draws_the_indicator_and_open_hosts_update_status() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = update_center(
            &UpdateCenterSpec::new(UpdatePresence::Attention)
                .with_status(UpdateControllerStatus::Ready)
                .with_availability(offer())
                .with_open(true),
            &ctx,
            UpdateCenterHandlers::default(),
        );
        assert_eq!(
            node.roles.get("presence").map(String::as_str),
            Some("attention")
        );
        let rendered = texts(&node);
        assert!(rendered.iter().any(|t| t == "Updates"));
        assert!(rendered.iter().any(|t| t == "Version 1.4.0 is available"));
    }

    #[test]
    fn downloading_replaces_the_glyph_with_distinct_progress_rings() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let determinate = update_center(
            &UpdateCenterSpec::new(UpdatePresence::Quiet).with_progress(
                UpdateProgressProjection::Downloading {
                    fraction: Some(0.42),
                },
            ),
            &ctx,
            UpdateCenterHandlers::default(),
        );
        fn find_label(node: &Node) -> Option<&str> {
            if node.id.as_deref() == Some("update-center-trigger") {
                return node.a11y.label.as_deref();
            }
            node.children.iter().find_map(find_label)
        }
        assert_eq!(find_label(&determinate), Some("Downloading update, 42%"));
        assert!(determinate
            .find(&|node| {
                matches!(node.kind, poodle_node::NodeKind::ProgressRing { fraction } if fraction == 0.42)
            })
            .is_some());
        assert!(determinate
            .find(&|node| {
                matches!(&node.kind, poodle_node::NodeKind::Icon { name, .. } if name == "download" || name == "spinner")
            })
            .is_none());

        let indeterminate = update_center(
            &UpdateCenterSpec::new(UpdatePresence::Quiet)
                .with_progress(UpdateProgressProjection::Downloading { fraction: None }),
            &ctx,
            UpdateCenterHandlers::default(),
        );
        assert!(indeterminate
            .find(&|node| {
                matches!(&node.kind, poodle_node::NodeKind::Icon { name, .. } if name == "spinner")
                    && node.style.animation.is_none()
            })
            .is_some());
        let after = update_center(
            &UpdateCenterSpec::new(UpdatePresence::Quiet)
                .with_progress(UpdateProgressProjection::Downloading { fraction: None }),
            &ctx.with_first_frame_committed(true),
            UpdateCenterHandlers::default(),
        );
        assert!(after
            .find(&|node| {
                matches!(&node.kind, poodle_node::NodeKind::Icon { name, .. } if name == "spinner")
                    && node.style.animation.is_some()
            })
            .is_some());
        assert!(indeterminate
            .find(&|node| {
                matches!(&node.kind, poodle_node::NodeKind::Icon { name, .. } if name == "download")
                    || matches!(node.kind, poodle_node::NodeKind::ProgressRing { .. })
            })
            .is_none());
    }

    #[test]
    fn non_default_size_role_keeps_anchor_and_trigger_aligned() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let node = update_center(
            &UpdateCenterSpec {
                size_role: SemanticControlSizeRole::Control,
                ..UpdateCenterSpec::new(UpdatePresence::Quiet)
                    .with_size(poodle_specs::ControlSize::Md)
            },
            &ctx,
            UpdateCenterHandlers::default(),
        );
        let trigger = node
            .find(&|child| child.id.as_deref() == Some("update-center-trigger"))
            .expect("trigger");
        assert_eq!(
            node.style.descriptor.layout.width,
            trigger.style.descriptor.layout.width
        );
        assert_eq!(
            node.style.descriptor.layout.height,
            trigger.style.descriptor.layout.height
        );
    }
}
