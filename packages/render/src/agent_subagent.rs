//! AgentSubagent — an inline group for a provider-owned child agent's work in
//! the transcript.
//!
//! Contract: `docs/contracts/components/agent-subagent.md`
//!
//! Identity and status in the header, a one-line activity while the child
//! runs, an expandable detail, and a click-through to the child's work.
//! Observation-only: the only handlers are the disclosure and the
//! click-through — there is no stop, cancel or steer affordance, because
//! controlling a provider-owned child is not the transcript's job.

use std::sync::Arc;

use poodle_headless::agent_subagent::{is_terminal_subagent_status, subagent_status_spins};
use poodle_node::{CrossAxisAlignment, CursorHint, LayoutDirection, Node, NodeRole, StylePatch};
use poodle_specs::{AgentSubagentSpec, SpinnerSpec, SpinnerTone, SpinnerVariant};

use crate::color::TRANSPARENT;
use crate::context::RenderContext;
use crate::presentation::rem_to_px;
use crate::spinner::spinner;

/// Handlers mirror the GPUI target's names.
#[derive(Default)]
pub struct AgentSubagentHandlers {
    /// Fires with the next expanded state when the disclosure is used.
    pub on_toggle: Option<Arc<dyn Fn(bool) + Send + Sync>>,
    /// Fires when the reader clicks through to the child's work.
    pub on_open_child: Option<Arc<dyn Fn() + Send + Sync>>,
    /// Stable native instance scope. Two surfaces showing the same child
    /// would otherwise share one backend focus handle.
    pub instance_id: Option<String>,
}

/// The backend-state id of one subagent action (`toggle` / `open`).
pub fn agent_subagent_action_focus_id(
    instance_id: Option<&str>,
    kind: &str,
    item_id: &str,
) -> String {
    match instance_id {
        Some(scope) => format!("agent-subagent:{scope}:{kind}:{item_id}"),
        None => format!("agent-subagent-{kind}-{item_id}"),
    }
}

fn scoped(instance_id: Option<&str>, part: &str) -> Option<String> {
    instance_id.map(|scope| format!("agent-subagent:{scope}:{part}"))
}

pub fn agent_subagent(
    spec: &AgentSubagentSpec,
    ctx: &RenderContext<'_>,
    handlers: AgentSubagentHandlers,
) -> Node {
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let density = ctx.resolve_density(spec.density);
    let surface = ctx.theme().resolve_color(spec.surface_token());
    let border = ctx.theme().resolve_color(spec.border_token());
    let label_color = ctx.theme().resolve_color(spec.label_token());
    let activity_color = ctx.theme().resolve_color(spec.activity_token());
    let meta_color = ctx.theme().resolve_color(spec.meta_token());
    let badge_color = ctx.theme().resolve_color(spec.badge_token());
    let radius = ctx.theme().resolve_radius(spec.radius_token());

    let font_size = rem_to_px(spec.font_size_rem(effective_size));
    let gap = rem_to_px(spec.gap_rem(density));
    let inset = rem_to_px(spec.inset_rem(density));
    let hairline = rem_to_px(0.0625);

    let mut root = Node::container();
    {
        let s = &mut root.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        s.fill_width = true;
        s.descriptor.layout.spacing.gap = gap;
        let pad = &mut s.descriptor.layout.spacing.padding;
        pad.left = inset;
        pad.right = inset;
        pad.top = inset;
        pad.bottom = inset;
        s.descriptor.border.width = hairline;
        s.descriptor.border.color = border;
        let c = &mut s.descriptor.corner_radii;
        c.top_left = radius;
        c.top_right = radius;
        c.bottom_right = radius;
        c.bottom_left = radius;
        s.descriptor.background = Some(surface);
    }

    // ── Header: identity + status at a glance ──────────────────
    let mut header = Node::container();
    header.style.descriptor.layout.direction = LayoutDirection::Row;
    header.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
    header.style.descriptor.layout.spacing.gap = rem_to_px(0.5);

    let mut label = Node::text(spec.item.label.clone());
    label.style.text_size = Some(font_size);
    label.style.text_weight = Some(600);
    label.style.descriptor.text_color = Some(label_color);
    let mut header = header.child(label);

    let mut badge = Node::text(spec.status_label().to_string());
    badge.style.text_size = Some(font_size);
    badge.style.text_weight = Some(600);
    badge.style.descriptor.text_color = Some(badge_color);
    header = header.child(badge);

    let mut root = root.child(header);

    // ── Body: the live line, or the settled summary ─────────────
    if is_terminal_subagent_status(spec.item.status) {
        if let Some(summary) = &spec.item.summary {
            let mut text = Node::text(summary.clone());
            text.style.text_size = Some(font_size);
            text.style.descriptor.text_color = Some(activity_color);
            root = root.child(text);
        }
    } else {
        let mut activity = Node::container();
        activity.style.descriptor.layout.direction = LayoutDirection::Row;
        activity.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
        activity.style.descriptor.layout.spacing.gap = rem_to_px(0.375);

        // Only `running` spins: a pending or waiting child is not actively
        // working, and a terminal status never signals ongoing work.
        if subagent_status_spins(spec.item.status) {
            let dots = spinner(
                &SpinnerSpec::new()
                    .with_variant(SpinnerVariant::Dots)
                    .with_tone(SpinnerTone::Muted),
                ctx,
            );
            activity = activity.child(dots);
        }

        if let Some(line) = &spec.item.activity_line {
            let mut text = Node::text(line.clone());
            text.style.text_size = Some(font_size);
            text.style.descriptor.text_color = Some(activity_color);
            activity = activity.child(text);
        }

        if !activity.children.is_empty() {
            root = root.child(activity);
        }
    }

    // ── Expanded detail: recent activity lines ─────────────────
    if spec.is_expanded && !spec.detail_lines.is_empty() {
        let mut detail = Node::container();
        detail.style.descriptor.layout.direction = LayoutDirection::Column;
        detail.style.descriptor.layout.spacing.gap = rem_to_px(0.25);

        for line in &spec.detail_lines {
            let mut text = Node::text(line.clone());
            text.style.text_size = Some(font_size);
            text.style.descriptor.text_color = Some(activity_color);
            detail = detail.child(text);
        }

        root = root.child(detail);
    }

    // ── Actions: disclosure + click-through ────────────────────
    let mut actions = Node::container();
    actions.style.descriptor.layout.direction = LayoutDirection::Row;
    actions.style.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
    actions.style.descriptor.layout.spacing.gap = rem_to_px(0.75);

    let item_id = spec.item.id.clone();
    let instance = handlers.instance_id.clone();
    let action = |kind: &str, label: String, handler: Option<Arc<dyn Fn() + Send + Sync>>| {
        let mut button = Node::button("");
        button.id = Some(format!("agent-subagent-{kind}-{item_id}"));
        button.runtime_id = scoped(instance.as_deref(), &format!("{kind}:{item_id}"));
        button.a11y.label = Some(label.clone());
        button.a11y.role = Some(NodeRole::Button);
        button.style.descriptor.layout.direction = LayoutDirection::Row;
        button.style.descriptor.background = Some(TRANSPARENT);
        button.interaction.focusable = true;
        button.style.focus = Some(StylePatch {
            background: None,
            border_color: Some(ctx.theme().resolve_color("color.accent.focusRing")),
            text_color: None,
            opacity: None,
        });

        let mut text = Node::text(label);
        text.style.text_size = Some(font_size);
        text.style.descriptor.text_color = Some(meta_color);
        let mut button = button.child(text);

        if let Some(handler) = handler {
            button.style.descriptor.cursor = CursorHint::Pointer;
            button.interaction.on_activate = Some(Arc::new(move || handler()));
        }

        button
    };

    // The disclosure is pointless without anything to reveal.
    if spec.shows_toggle() {
        let next = !spec.is_expanded;
        let toggle_label = if spec.is_expanded {
            spec.collapse_label.clone()
        } else {
            spec.expand_label.clone()
        };
        let mut toggle = action(
            "toggle",
            toggle_label,
            handlers.on_toggle.as_ref().map(|handler| {
                let handler = Arc::clone(handler);
                Arc::new(move || handler(next)) as Arc<dyn Fn() + Send + Sync>
            }),
        );
        toggle.a11y.expanded = Some(spec.is_expanded);
        actions = actions.child(toggle);
    }

    let open = action(
        "open",
        spec.open_child_label.clone(),
        handlers.on_open_child,
    );
    actions = actions.child(open);

    root.child(actions)
}

#[cfg(test)]
mod tests {
    use super::*;
    use poodle_headless::agent_subagent::{AgentSubagentItem, AgentSubagentStatus};

    use crate::test_support::test_theme as theme;

    fn spec() -> AgentSubagentSpec {
        AgentSubagentSpec::new(AgentSubagentItem {
            id: "scout".to_string(),
            label: "Scout".to_string(),
            status: AgentSubagentStatus::Running,
            activity_line: Some("Searching".to_string()),
            summary: None,
        })
        .with_detail_lines(vec!["Matched".to_string()])
    }

    #[test]
    fn running_status_uses_accent_text_and_the_inherited_size_role() {
        use poodle_specs::{ControlDensity, ControlSize, SemanticControlSizeRole};

        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let scope = ctx.scoped(ControlSize::Lg, ControlDensity::Default);
        let mut spec = spec();
        spec.size_role = SemanticControlSizeRole::Chrome;
        let badge_style = |node: Node| {
            let badge = node
                .find(&|node| node.has_text("Running") && node.children.is_empty())
                .expect("running badge");
            (badge.style.text_size, badge.style.descriptor.text_color)
        };
        let inherited = badge_style(agent_subagent(
            &spec,
            &scope,
            AgentSubagentHandlers::default(),
        ));
        let medium = badge_style(agent_subagent(
            &spec.clone().with_size(ControlSize::Md),
            &ctx,
            AgentSubagentHandlers::default(),
        ));
        let large = badge_style(agent_subagent(
            &spec.with_size(ControlSize::Lg),
            &ctx,
            AgentSubagentHandlers::default(),
        ));
        assert_eq!(inherited, medium);
        assert_ne!(inherited.0, large.0);
        assert_eq!(
            inherited.1,
            Some(ctx.theme().resolve_color("color.accent.text"))
        );
    }

    #[test]
    fn an_instance_scope_isolates_backend_state_ids() {
        let theme = theme();
        let ctx = RenderContext::new(&theme);
        let scoped = |scope: &str| AgentSubagentHandlers {
            instance_id: Some(scope.to_string()),
            ..AgentSubagentHandlers::default()
        };
        let first = agent_subagent(&spec(), &ctx, scoped("first"));
        let second = agent_subagent(&spec(), &ctx, scoped("second"));
        let toggle = agent_subagent_action_focus_id(Some("first"), "toggle", "scout");
        assert!(first
            .find(&|n| n.runtime_id.as_deref() == Some(toggle.as_str()))
            .is_some());
        assert!(first
            .find(&|n| n.runtime_id.as_deref()
                == Some(agent_subagent_action_focus_id(Some("second"), "toggle", "scout").as_str()))
            .is_none());
        assert!(first
            .find(&|n| n.id.as_deref() == Some("agent-subagent-toggle-scout"))
            .is_some());
        assert!(second
            .find(&|n| n.runtime_id.as_deref()
                == Some(agent_subagent_action_focus_id(Some("second"), "open", "scout").as_str()))
            .is_some());
    }
}
