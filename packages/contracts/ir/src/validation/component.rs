//! Per-component validation in deterministic finding order.

use std::collections::BTreeSet;

use crate::{Identifier, IrModel};

use super::anatomy::{
    validate_component_attributes, validate_component_events, validate_component_parts,
};
use super::presentation::{
    validate_component_accessibility, validate_component_axes, validate_component_tokens,
    validate_component_visual_state,
};
use super::props::{validate_component_controlled_state, validate_component_props};
use super::{validate_identifier, Finding, FindingKind};

pub(super) fn validate_component(
    model: &IrModel,
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
) {
    let scope = |kind: &str, id: &Identifier| format!("{}.{kind}.{id}", component.id);

    validate_component_props(model, component, findings, &scope);
    validate_component_controlled_state(component, findings, &scope);
    validate_component_events(component, findings, &scope);
    validate_component_parts(component, findings, &scope);
    validate_component_attributes(component, findings, &scope);
    validate_component_axes(component, findings, &scope);
    validate_component_tokens(component, findings, &scope);
    validate_component_accessibility(component, findings, &scope);
    validate_component_capabilities(component, findings, &scope);
    validate_component_keyboard(component, findings, &scope);
    validate_component_visual_state(component, findings, &scope);
    validate_component_conformance_refs(model, component, findings, &scope);
    validate_component_extensions(component, findings, &scope);
}

fn validate_component_capabilities(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut declared = BTreeSet::new();
    for requirement in &component.capabilities {
        if !declared.insert(requirement.capability) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope(
                    "capability",
                    &Identifier::new(format!("{:?}", requirement.capability)),
                ),
                format!(
                    "capability '{:?}' is declared more than once; merge the requirements \
                     (CROSS-17)",
                    requirement.capability
                ),
            ));
        }
        // Per-runtime provision (g13.018 R3): when a requirement declares
        // any runtime row, it must declare every runtime — "not listed"
        // must never silently mean "absent". Absent rows must carry a
        // reason (R3: make the absent case explicit and make it carry a
        // reason).
        if !requirement.runtimes.is_empty() {
            let mut seen = BTreeSet::new();
            for status in &requirement.runtimes {
                if !seen.insert(status.runtime) {
                    findings.push(Finding::new(
                        FindingKind::DuplicateId,
                        scope(
                            "capability",
                            &Identifier::new(format!("{:?}", requirement.capability)),
                        ),
                        format!(
                            "capability '{:?}' declares runtime '{:?}' more than once; one row \
                             per runtime (g13.018 R3)",
                            requirement.capability, status.runtime
                        ),
                    ));
                }
                if status.provision == crate::CapabilityProvision::Absent
                    && status.reason.trim().is_empty()
                {
                    findings.push(Finding::new(
                        FindingKind::IncompleteCapabilityProvision,
                        scope(
                            "capability",
                            &Identifier::new(format!("{:?}", requirement.capability)),
                        ),
                        format!(
                            "capability '{:?}' declares runtime '{:?}' absent without a reason; \
                             an absence must say what the runtime does instead and what the \
                             component degrades to (g13.018 R3)",
                            requirement.capability, status.runtime
                        ),
                    ));
                }
            }
            for runtime in [
                crate::RuntimeTarget::Svelte,
                crate::RuntimeTarget::React,
                crate::RuntimeTarget::Gpui,
            ] {
                if !seen.contains(&runtime) {
                    findings.push(Finding::new(
                        FindingKind::IncompleteCapabilityProvision,
                        scope(
                            "capability",
                            &Identifier::new(format!("{:?}", requirement.capability)),
                        ),
                        format!(
                            "capability '{:?}' declares per-runtime provision but omits \
                             runtime '{:?}'; every runtime must be listed explicitly — absence \
                             is declared, never inferred from silence (g13.018 R3)",
                            requirement.capability, runtime
                        ),
                    ));
                }
            }
        }
    }
    // Undeclared capabilities: a keyboard command whose delivery needs a
    // capability the component does not declare (IR-08).
    for command in &component.keyboard {
        if let Some(required) = command.requires {
            if !declared.contains(&required) {
                findings.push(Finding::new(
                    FindingKind::UndeclaredCapability,
                    scope("keyboard", &command.id),
                    format!(
                        "keyboard command '{}' requires capability '{:?}' (delivery is \
                         adapter-owned, CROSS-16) but the component does not declare it; add a \
                         CapabilityRequirement or drop the requires (IR-08)",
                        command.id, required
                    ),
                ));
            }
        }
    }
}

fn validate_component_keyboard(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    for command in &component.keyboard {
        validate_identifier(&command.id, &scope("keyboard", &command.id), findings);
        if !seen.insert(&command.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope("keyboard", &command.id),
                "duplicate keyboard command id (CROSS-16)",
            ));
        }
        if command.keys.is_empty() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("keyboard", &command.id),
                format!(
                    "keyboard command '{}' declares no key chords; add at least one chord \
                     (CROSS-16)",
                    command.id
                ),
            ));
        }
    }
}

fn validate_component_conformance_refs(
    model: &IrModel,
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    for vector_id in &component.conformance {
        if model.conformance_vector(vector_id.as_str()).is_none() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                scope("conformance", vector_id),
                format!(
                    "component references conformance vector '{vector_id}' which is not defined; \
                     add it to conformance_vectors (CROSS-18)"
                ),
            ));
        }
    }
}

fn validate_component_extensions(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    for extension in &component.extensions {
        validate_identifier(&extension.id, &scope("extension", &extension.id), findings);
        if !seen.insert(&extension.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope("extension", &extension.id),
                "duplicate extension id (spec 063 capability/escape-hatch rules)",
            ));
        }
    }
}
