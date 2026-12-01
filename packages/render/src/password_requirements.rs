//! PasswordRequirements — policy checklist with pass/fail indicators.
//!
//! Contract: `docs/contracts/components/password-requirements.md`

use poodle_node::{ColorValue, CrossAxisAlignment, LayoutDirection, Node, NodeRole};
use poodle_specs::PasswordRequirementsSpec;

use crate::context::RenderContext;
use crate::presentation::rem_to_px;

/// Build a single requirement row with pass/fail indicator.
fn requirement_item(
    label_text: &str,
    is_met: bool,
    met_color: ColorValue,
    unmet_color: ColorValue,
    font_size: f32,
    icon_size: f32,
    gap: f32,
) -> Node {
    let indicator_icon = if is_met { "check" } else { "x" };
    let indicator_color = if is_met { met_color } else { unmet_color };

    let mut row = Node::container();
    // Svelte renders a real `ul`/`li` checklist: each row is a list item
    // whose check/cross indicator plus wording carries the pass/fail state.
    // Contract §6 additionally requires the state as accessible text, which
    // Svelte's class-only treatment omits: the row name reads
    // "{rule} — met" / "{rule} — not met" so status never rides on
    // color or glyph alone.
    row.a11y.role = Some(poodle_node::NodeRole::ListItem);
    row.a11y.label = Some(format!(
        "{} \u{2014} {}",
        label_text,
        if is_met { "met" } else { "not met" }
    ));
    {
        let s = &mut row.style;
        s.descriptor.layout.direction = LayoutDirection::Row;
        s.descriptor.layout.spacing.gap = gap;
        s.descriptor.layout.alignment.cross = CrossAxisAlignment::Center;
    }
    let mut icon = Node::icon(indicator_icon, icon_size);
    icon.style.descriptor.layout.width = poodle_node::LayoutSizing::Fixed(rem_to_px(0.875));
    icon.style.descriptor.text_color = Some(indicator_color);
    let mut label = Node::text(label_text);
    label.style.text_size = Some(font_size);
    label.style.line_height = Some(1.5);
    // The label tracks the indicator colour: a met requirement reads green.
    label.style.descriptor.text_color = Some(indicator_color);
    row.child(icon).child(label)
}

pub fn password_requirements(spec: &PasswordRequirementsSpec, ctx: &RenderContext<'_>) -> Node {
    // ── Token resolution ──
    let fill = ctx.theme().resolve_color(spec.fill_token());
    let border_color = ctx.theme().resolve_color(spec.border_token());
    let title_color = ctx.theme().resolve_color(spec.title_color_token());
    let text_color = ctx.theme().resolve_color(spec.text_color_token());
    let met_color = ctx.theme().resolve_color(spec.met_color_token());
    let error_color = ctx.theme().resolve_color(spec.error_color_token());

    // ── Sizing (contract §7 ladder, resolved via effective size) ──
    let effective_size = ctx.resolve_size(spec.size, spec.size_role);
    let title_size = rem_to_px(PasswordRequirementsSpec::title_size_rem(effective_size));
    let body_size = rem_to_px(PasswordRequirementsSpec::body_size_rem(effective_size));
    let icon_size = body_size; // indicator tracks body type size
    let title_gap = rem_to_px(PasswordRequirementsSpec::hint_gap_rem(effective_size));
    let description_gap = rem_to_px(PasswordRequirementsSpec::description_gap_rem(
        effective_size,
    ));
    let hint_gap = rem_to_px(PasswordRequirementsSpec::hint_gap_rem(effective_size));
    let item_gap = rem_to_px(0.375); // indicator↔label gap
    let padding = rem_to_px(PasswordRequirementsSpec::padding_rem(effective_size));
    let border_width = ctx.theme().resolve_space(spec.border_width_token());
    let radius = ctx.theme().resolve_radius(spec.radius_token());

    // ── Root container ──
    let mut root = Node::container();
    {
        let s = &mut root.style;
        s.descriptor.layout.direction = LayoutDirection::Column;
        let pad = &mut s.descriptor.layout.spacing.padding;
        pad.left = padding;
        pad.right = padding;
        pad.top = padding;
        pad.bottom = padding;
        let c = &mut s.descriptor.corner_radii;
        c.top_left = radius;
        c.top_right = radius;
        c.bottom_right = radius;
        c.bottom_left = radius;
        s.descriptor.background = Some(fill);
        s.descriptor.border.width = border_width;
        s.descriptor.border.color = border_color;
    }

    let text = |content: &str, size: f32, color: ColorValue| {
        let mut t = Node::text(content);
        t.style.text_size = Some(size);
        t.style.descriptor.text_color = Some(color);
        t
    };

    // ── Loading state (no title — matches the reference) ──
    // Svelte marks the panel aria-live="polite"; natively the polite
    // live region is a Status, never an Alert.
    if spec.is_loading {
        let mut loading = text(&spec.loading_label, body_size, text_color);
        loading.style.line_height = Some(1.5);
        let mut panel = root.child(loading);
        panel.a11y.role = Some(NodeRole::Status);
        return panel;
    }

    // ── Requirements checklist (title lives only in this branch) ──
    if let Some(ref policy) = spec.requirements {
        let mut title = text(&format!("{}:", spec.title), title_size, title_color);
        title.style.text_weight = Some(600);
        title.style.descriptor.layout.spacing.margin.bottom = title_gap;
        root = root.child(title);

        let mut list = Node::container();
        list.a11y.role = Some(poodle_node::NodeRole::List);
        list.style.descriptor.layout.direction = LayoutDirection::Column;
        list.style.descriptor.layout.spacing.gap = rem_to_px(0.125);
        list = list.child(requirement_item(
            &format!("At least {} characters", policy.min_length),
            spec.length_met(),
            met_color,
            text_color,
            body_size,
            icon_size,
            item_gap,
        ));

        if policy.require_mixed_case {
            list = list.child(requirement_item(
                "Mix of uppercase and lowercase letters",
                spec.mixed_case_met(),
                met_color,
                text_color,
                body_size,
                icon_size,
                item_gap,
            ));
        }

        if policy.require_digit {
            list = list.child(requirement_item(
                "At least one number",
                spec.digit_met(),
                met_color,
                text_color,
                body_size,
                icon_size,
                item_gap,
            ));
        }

        if policy.require_special {
            list = list.child(requirement_item(
                "At least one special character",
                spec.special_met(),
                met_color,
                text_color,
                body_size,
                icon_size,
                item_gap,
            ));
        }

        root = root.child(list);

        if let Some(ref description) = policy.description {
            let mut d = text(description.as_str(), body_size, text_color);
            d.style.line_height = Some(1.5);
            d.style.descriptor.layout.spacing.margin.top = description_gap;
            root = root.child(d);
        }

        // Hint — only inside the requirements branch (matches the reference).
        if let Some(ref hint) = spec.hint {
            let mut h = text(hint.as_str(), body_size, text_color);
            h.style.line_height = Some(1.5);
            h.style.descriptor.layout.spacing.margin.top = hint_gap;
            root = root.child(h);
        }
    } else if let Some(ref error) = spec.error {
        // ── Error state (no requirements, no title) ──
        // Contract §6: the error announces assertively — the one state
        // that owns the Alert role.
        let mut e = text(error.as_str(), body_size, error_color);
        e.style.line_height = Some(1.5);
        root = root.child(e);
        root.a11y.role = Some(NodeRole::Alert);
        return root;
    }

    // The ordinary checklist (and the empty panel) stays a polite live
    // region like Svelte's aria-live="polite" panel: Status, not Alert.
    root.a11y.role = Some(NodeRole::Status);
    root
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::test_theme;
    use poodle_node::NodeKind;
    use poodle_specs::PasswordRequirementsPolicy;

    /// Every string the tree shows or announces.
    fn strings(node: &Node, out: &mut Vec<String>) {
        if let NodeKind::Text { content } = &node.kind {
            out.push(content.clone());
        }
        out.extend(node.a11y.label.clone());
        out.extend(node.a11y.value_text.clone());
        for child in &node.children {
            strings(child, out);
        }
    }

    #[test]
    fn a_short_non_ascii_password_renders_unmet_and_is_never_carried() {
        let spec = PasswordRequirementsSpec::new()
            .with_password("ééééé")
            .with_requirements(PasswordRequirementsPolicy::new(8));
        let node = password_requirements(&spec, &RenderContext::new(&test_theme()));
        let mut out = Vec::new();
        strings(&node, &mut out);
        assert!(
            out.contains(&"At least 8 characters \u{2014} not met".to_string()),
            "{out:?}"
        );
        assert!(!out.iter().any(|text| text.contains('é')), "{out:?}");
    }
}
