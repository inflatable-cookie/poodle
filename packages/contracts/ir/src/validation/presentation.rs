//! Presentation axes, tokens, accessibility, and visual state.

use std::collections::BTreeSet;

use crate::{Axes, Identifier, RecipeLinkKind, TokenGroup};

use super::props::prop_by_id;
use super::{validate_identifier, Finding, FindingKind};

pub(super) fn validate_component_axes(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let Axes {
        size,
        density,
        orientation,
    } = &component.axes;
    if let Some(size_axis) = size {
        let mut rungs = BTreeSet::new();
        for step in &size_axis.ladder {
            if !rungs.insert(step.size) {
                findings.push(Finding::new(
                    FindingKind::DuplicateId,
                    scope("size-step", &Identifier::new(format!("{:?}", step.size))),
                    format!(
                        "duplicate size rung '{:?}' in the size ladder; each ladder rung must \
                         be defined once (CROSS-07)",
                        step.size
                    ),
                ));
            }
        }
    }
    if let Some(density_axis) = density {
        let mut seen = BTreeSet::new();
        for adjustment in &density_axis.adjustments {
            let key = (
                adjustment.density,
                adjustment.applies_to.clone().map(|id| id.to_string()),
            );
            if !seen.insert(key.clone()) {
                findings.push(Finding::new(
                    FindingKind::DuplicateId,
                    scope("density-adjustment", &Identifier::new(format!("{:?}", key))),
                    format!(
                        "duplicate density adjustment for density '{:?}' and part '{}'; merge the \
                         adjustments (CROSS-08)",
                        adjustment.density,
                        adjustment
                            .applies_to
                            .as_ref()
                            .map(|id| id.to_string())
                            .unwrap_or_else(|| "(whole control)".to_owned())
                    ),
                ));
            }
        }
    }
    if let Some(orientation_axis) = orientation {
        if orientation_axis.values.is_empty() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("orientation", &Identifier::new("orientation")),
                "orientation axis declares no values; declare at least horizontal or vertical \
                 (CROSS-11)",
            ));
        }
    }
}

pub(super) fn validate_component_tokens(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    use crate::tokens::resolves_token;

    for token in &component.tokens {
        if !resolves_token(token.group, &token.path) {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("token", &Identifier::new(token.path.clone())),
                format!(
                    "token path '{}' does not resolve in the {:?} group of poodle-tokens (CROSS-09)",
                    token.path, token.group
                ),
            ));
        }
    }
    // Recipe hooks carry their own chain; the terminal token link resolves
    // against the same registry.
    for hook in &component.recipe_hooks {
        if !hook.hook.starts_with("--poodle-recipe-") {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("recipe-hook", &Identifier::new(hook.hook.clone())),
                format!(
                    "recipe hook '{}' does not start with '--poodle-recipe-'; hooks follow the \
                     documented override-chain naming (CROSS-09)",
                    hook.hook
                ),
            ));
        }
        for link in &hook.chain {
            if link.kind == RecipeLinkKind::Token
                && !resolves_token(TokenGroup::Semantic, &link.target)
            {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    scope("recipe-hook", &Identifier::new(&hook.hook)),
                    format!(
                        "recipe token '{}' does not resolve in the semantic registry (CROSS-09)",
                        link.target
                    ),
                ));
            }
        }
    }
}

pub(super) fn validate_component_accessibility(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    use crate::{NameRule, NameSource};
    let a11y = &component.accessibility;
    let mut known: BTreeSet<String> = component.props.iter().map(|p| p.id.to_string()).collect();
    known.extend(component.controlled_state.iter().map(|s| s.id.to_string()));
    // Missing accessibility data: a required name with no source
    // (BTN-21 icon-only requires accessible name).
    if a11y.name_rule == NameRule::Required && a11y.name_source.is_none() {
        findings.push(Finding::new(
            FindingKind::MissingAccessibility,
            component.id.to_string(),
            format!(
                "component '{}' requires an accessible name (name_rule = required) but declares \
                 no name_source; add a content, prop, or external-label name source (BTN-21, \
                 CROSS-15)",
                component.id
            ),
        ));
    }
    if let NameRule::FromProp(prop) = &a11y.name_rule {
        if prop_by_id(component, prop.as_str()).is_none() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("name-rule", prop),
                format!(
                    "name rule references prop '{prop}' which does not exist; add the prop or \
                     fix the reference (CROSS-15)"
                ),
            ));
        }
    }
    if let Some(NameSource::Prop(prop)) = &a11y.name_source {
        if prop_by_id(component, prop.as_str()).is_none() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("name-source", prop),
                format!(
                    "name source references prop '{prop}' which does not exist; add the prop or \
                     fix the reference (CROSS-15)"
                ),
            ));
        }
    }
    for mapping in &a11y.aria {
        if !known.contains(&mapping.source.to_string()) {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("aria-mapping", &Identifier::new(mapping.aria_attr.clone())),
                format!(
                    "aria mapping '{}' derives from '{}' which is neither a prop nor a \
                     controlled state; fix the source (CROSS-15)",
                    mapping.aria_attr, mapping.source
                ),
            ));
        }
    }
}

pub(super) fn validate_component_visual_state(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    for state in &component.visual_state {
        validate_identifier(&state.id, &scope("visual-state", &state.id), findings);
        if !seen.insert(&state.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope("visual-state", &state.id),
                "duplicate visual-state id (CROSS-14)",
            ));
        }
        let mut fields = BTreeSet::new();
        for field in &state.fields {
            let field_id = format!("{}.field.{}", scope("visual-state", &state.id), field.id);
            validate_identifier(&field.id, &field_id, findings);
            if !fields.insert(&field.id) {
                findings.push(Finding::new(
                    FindingKind::DuplicateId,
                    field_id,
                    format!(
                        "duplicate field id '{}' in visual state '{}'; projection fields must be \
                         unique (CROSS-14)",
                        field.id, state.id
                    ),
                ));
            }
        }
    }
}
