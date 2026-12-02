//! Prop declarations, value compatibility, and controlled state.

use std::collections::BTreeSet;

use crate::{Identifier, IrModel, PermittedSubset, Prop, PropType, SharedType, Value};

use super::{validate_identifier, Finding, FindingKind};

pub(super) fn prop_by_id<'a>(
    component: &'a crate::ComponentDefinition,
    id: &str,
) -> Option<&'a Prop> {
    component.props.iter().find(|p| p.id.as_str() == id)
}

pub(super) fn validate_prop_value(
    value: &Value,
    prop_type: &PropType,
    shared: Option<&SharedType>,
    subset: Option<&PermittedSubset>,
    location: &str,
    findings: &mut Vec<Finding>,
) {
    match (value, prop_type) {
        (Value::String(_), PropType::String | PropType::Opaque)
        | (Value::Number(_), PropType::Number)
        | (Value::Bool(_), PropType::Bool)
        // Null also represents a controlled empty state (TXT-02).
        | (Value::Null, PropType::String | PropType::Number | PropType::Bool | PropType::Opaque) => {}
        (Value::Member(member), PropType::Shared(_)) => {
            let Some(shared) = shared else {
                // The prop declaration reports the missing shared type.
                return;
            };
            if !shared.members.iter().any(|entry| &entry.id == member) {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    location,
                    format!("'{member}' is not a member of shared type '{}'", shared.id),
                ));
            } else if let Some(subset) = subset.filter(|subset| !subset.members.contains(member)) {
                let allowed: Vec<_> = subset.members.iter().map(Identifier::as_str).collect();
                findings.push(Finding::new(
                    FindingKind::PermittedSubsetViolation,
                    location,
                    format!(
                        "member '{member}' is outside the permitted subset of '{}'; permitted members are [{}] (g13-b003 R6.2)",
                        shared.id,
                        allowed.join(", ")
                    ),
                ));
            }
        }
        (Value::Pair(first, second), PropType::Pair(inner)) => {
            for (index, value) in [first, second].into_iter().enumerate() {
                validate_prop_value(value, inner, shared, None, &format!("{location}[{index}]"), findings);
            }
        }
        (Value::List(items), PropType::List(inner)) => {
            for (index, value) in items.iter().enumerate() {
                validate_prop_value(value, inner, shared, None, &format!("{location}[{index}]"), findings);
            }
        }
        _ => findings.push(Finding::new(
            FindingKind::ImpossibleBinding,
            location,
            format!("value does not match its declared type '{prop_type:?}' (CROSS-02)"),
        )),
    }
}

pub(super) fn validate_component_props(
    model: &IrModel,
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    for prop in &component.props {
        let prop_id = scope("prop", &prop.id);
        validate_identifier(&prop.id, &prop_id, findings);
        if !seen.insert(&prop.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                &prop_id,
                "duplicate prop id; each prop must resolve unambiguously (CROSS-02)",
            ));
        }
        let shared = prop.prop_type.shared_type_id().and_then(|id| {
            let shared = model.shared_type(id.as_str());
            if shared.is_none() {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    &prop_id,
                    format!("prop references undefined shared type '{id}'; define it in shared_types (g13-b003 R6.1)"),
                ));
            }
            shared
        });
        if let Some(subset) = &prop.permitted_subset {
            match &prop.prop_type {
                PropType::Shared(id) if id == &subset.shared_type => {
                    if let Some(shared) = shared {
                        validate_subset(shared, subset, &prop_id, findings);
                    }
                }
                PropType::Shared(id) => findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    &prop_id,
                    format!("permitted subset names shared type '{}'; this prop references '{id}' (g13-b003 R6.2)", subset.shared_type),
                )),
                _ => findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    &prop_id,
                    "a permitted subset requires a direct Shared prop type (g13-b003 R6.2)",
                )),
            }
        }
        if let Some(default) = &prop.default {
            validate_prop_value(
                default,
                &prop.prop_type,
                shared,
                applicable_subset(prop),
                &format!("{prop_id}.default"),
                findings,
            );
        }
    }
}

pub(super) fn applicable_subset(prop: &Prop) -> Option<&PermittedSubset> {
    prop.permitted_subset.as_ref().filter(
        |subset| matches!(&prop.prop_type, PropType::Shared(id) if *id == subset.shared_type),
    )
}

fn validate_subset(
    shared: &SharedType,
    subset: &PermittedSubset,
    where_id: &str,
    findings: &mut Vec<Finding>,
) {
    if subset.members.is_empty() {
        findings.push(Finding::new(
            FindingKind::InvalidReference,
            where_id,
            format!(
                "permitted subset of '{}' is empty; declare at least one member (g13-b003 R6.2)",
                shared.id
            ),
        ));
    }
    for member in &subset.members {
        if !shared.members.iter().any(|entry| &entry.id == member) {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                where_id,
                format!(
                    "permitted subset member '{member}' is not a member of shared type '{}'",
                    shared.id
                ),
            ));
        }
    }
}

pub(super) fn validate_component_controlled_state(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    for state in &component.controlled_state {
        validate_identifier(&state.id, &scope("controlled-state", &state.id), findings);
        if !seen.insert(&state.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope("controlled-state", &state.id),
                "duplicate controlled-state id (CROSS-04)",
            ));
        }
        for (field, label) in [(&state.controlled, "controlled"), (&state.seed, "seed")] {
            if prop_by_id(component, field.as_str()).is_none() {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    scope("controlled-state", &state.id),
                    format!(
                        "{label} prop '{}' does not exist; add the prop or fix the reference \
                         (CROSS-04)",
                        field
                    ),
                ));
            }
        }
        if state.controlled == state.seed {
            findings.push(Finding::new(
                FindingKind::ImpossibleBinding,
                scope("controlled-state", &state.id),
                format!(
                    "controlled and seed reference the same prop '{}'; a controlled/uncontrolled \
                     pair needs two distinct props (CROSS-04)",
                    state.controlled
                ),
            ));
        }
    }
}
