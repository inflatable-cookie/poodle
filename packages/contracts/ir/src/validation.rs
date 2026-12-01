//! Validation — one entry point, every finding at once.
//!
//! [`validate`] walks a whole [`IrModel`](crate::IrModel) and returns
//! **all** findings, never the first (batch card 011: "Validation must
//! report ALL findings at once, not the first"). Every finding carries the
//! offending identifier and an actionable message naming what to fix.
//!
//! Covered rules (card scope): duplicate IDs, invalid references, impossible
//! prop bindings, unsupported cycles, missing accessibility data,
//! undeclared capabilities, and a value outside a component's permitted
//! subset of a shared type (g13-b003 R6.2), plus schema-version and token
//! resolution checks.
//!
//! Validation is pure data inspection — no code generation, no emission,
//! no framework involvement (`NEG-01`).

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::{
    Axes, AxisValues, Identifier, IrModel, PartKind, PermittedSubset, Prop, PropType,
    RecipeLinkKind, SceneAxisKind, SharedType, TokenGroup, Value,
};

/// A validation finding — one violation, with the offending identifier and
/// an actionable message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Finding {
    /// Rule category of the finding.
    pub kind: FindingKind,
    /// The offending identifier — the component, prop, member, binding, or
    /// path that must be fixed. May be `"(model)"` for whole-model rules.
    pub identifier: String,
    /// Actionable message naming what to fix and why.
    pub message: String,
}

/// Category of a validation finding.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum FindingKind {
    /// Serialization schema version mismatch (IR-07).
    #[serde(rename = "schema-version")]
    SchemaVersion,
    /// A declaration identifier has an invalid format.
    #[serde(rename = "invalid-identifier")]
    InvalidIdentifier,
    /// A duplicate identifier in a scope that requires uniqueness.
    #[serde(rename = "duplicate-id")]
    DuplicateId,
    /// A reference to an undefined id (shared type, member, prop, part,
    /// event, state, vector, component, scene, token path, theme name).
    #[serde(rename = "invalid-reference")]
    InvalidReference,
    /// A prop binding that is impossible: unknown prop, type mismatch, or a
    /// do-not-mix controlled pair (`CROSS-04`).
    #[serde(rename = "impossible-binding")]
    ImpossibleBinding,
    /// A cycle among anatomy parents or declared event ordering constraints.
    #[serde(rename = "cycle")]
    Cycle,
    /// Required accessibility data missing (`CROSS-15`; `BTN-21`).
    #[serde(rename = "missing-accessibility")]
    MissingAccessibility,
    /// A capability a declared behavior needs but the component does not
    /// declare (`CROSS-17`, IR-08).
    #[serde(rename = "undeclared-capability")]
    UndeclaredCapability,
    /// A per-runtime capability provision that is incomplete: a runtime
    /// omitted from a declared provision list, or an absence without a
    /// reason (`g13.018` R3 — "not listed" must never silently mean
    /// "absent", and absence must carry a reason).
    #[serde(rename = "incomplete-capability-provision")]
    IncompleteCapabilityProvision,
    /// A value outside a component's permitted subset of a shared type
    /// (g13-b003 R6.2).
    #[serde(rename = "permitted-subset-violation")]
    PermittedSubsetViolation,
    /// A text field that must carry content is empty, e.g. a scene
    /// instance's specimen-section group (added `g14-b005`).
    #[serde(rename = "empty-string")]
    EmptyString,
}

impl Finding {
    /// Builds a finding.
    pub fn new(
        kind: FindingKind,
        identifier: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        Self {
            kind,
            identifier: identifier.into(),
            message: message.into(),
        }
    }
}

/// Validates the whole model, returning every finding at once.
///
/// Ordering is deterministic: model-level rules first (schema version,
/// duplicate ids, references), then per-component rules, then scene rules.
pub fn validate(model: &IrModel) -> Vec<Finding> {
    let mut findings = Vec::new();

    validate_schema_version(model, &mut findings);
    validate_shared_types(model, &mut findings);
    validate_conformance_vectors(model, &mut findings);
    let mut components = BTreeSet::new();
    for component in &model.components {
        validate_identifier(&component.id, component.id.as_str(), &mut findings);
        if !components.insert(&component.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                component.id.as_str(),
                "duplicate component id; component references must resolve unambiguously (CROSS-01)",
            ));
        }
        validate_component(model, component, &mut findings);
    }
    validate_scenes(model, &mut findings);
    validate_registry(model, &mut findings);

    findings
}

fn validate_identifier(id: &Identifier, location: &str, findings: &mut Vec<Finding>) {
    if !Identifier::has_valid_format(id.as_str()) {
        findings.push(Finding::new(
            FindingKind::InvalidIdentifier,
            location,
            format!("invalid id '{id}'; start with an ASCII letter and use alphanumeric segments separated by hyphens"),
        ));
    }
}

fn validate_schema_version(model: &IrModel, findings: &mut Vec<Finding>) {
    if model.schema_version != crate::IR_SCHEMA_VERSION {
        findings.push(Finding::new(
            FindingKind::SchemaVersion,
            "(model)",
            format!(
                "schema_version is {}, expected {} (IR_SCHEMA_VERSION); re-encode the model or \
                 migrate it, breaking changes require a migration or a deliberate pre-1.0 \
                 regeneration (IR-07)",
                model.schema_version,
                crate::IR_SCHEMA_VERSION
            ),
        ));
    }
}

fn validate_shared_types(model: &IrModel, findings: &mut Vec<Finding>) {
    let mut seen = BTreeSet::new();
    for shared in &model.shared_types {
        validate_identifier(&shared.id, shared.id.as_str(), findings);
        if !seen.insert(&shared.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                shared.id.as_str(),
                "duplicate shared-type id; ids must be unique across the model so component \
                 references resolve unambiguously (CROSS-01)",
            ));
        }
        let mut members = BTreeSet::new();
        for member in &shared.members {
            validate_identifier(
                &member.id,
                &format!("{}.member.{}", shared.id, member.id),
                findings,
            );
            if !members.insert(&member.id) {
                findings.push(Finding::new(
                    FindingKind::DuplicateId,
                    member.id.as_str(),
                    format!(
                        "duplicate member id on shared type '{}'; each member id must be unique \
                         (g13-b003 R6.1)",
                        shared.id
                    ),
                ));
            }
        }
        if shared.members.is_empty() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                shared.id.as_str(),
                "shared type declares no members; an enumerated shared type must define at \
                 least one member (g13-b003 R6.1)",
            ));
        }
    }
}

fn validate_conformance_vectors(model: &IrModel, findings: &mut Vec<Finding>) {
    let mut seen = BTreeSet::new();
    for vector in &model.conformance_vectors {
        validate_identifier(&vector.id, vector.id.as_str(), findings);
        if !seen.insert(&vector.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                vector.id.as_str(),
                "duplicate conformance-vector id; ids must be unique (CROSS-18)",
            ));
        }
        let mut steps = BTreeSet::new();
        for step in &vector.steps {
            validate_identifier(
                &step.id,
                &format!("{}.step.{}", vector.id, step.id),
                findings,
            );
            if !steps.insert(&step.id) {
                findings.push(Finding::new(
                    FindingKind::DuplicateId,
                    step.id.as_str(),
                    format!(
                        "duplicate step id on vector '{}'; step ids must be unique (CROSS-18)",
                        vector.id
                    ),
                ));
            }
        }
        if vector.applies_to.is_empty() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                vector.id.as_str(),
                "conformance vector declares no runtime targets; add applies_to so each runtime \
                 machine knows it must implement the vector (CROSS-18)",
            ));
        }
    }
}

fn validate_component(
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

fn prop_by_id<'a>(component: &'a crate::ComponentDefinition, id: &str) -> Option<&'a Prop> {
    component.props.iter().find(|p| p.id.as_str() == id)
}

fn validate_prop_value(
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

fn validate_component_props(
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

fn applicable_subset(prop: &Prop) -> Option<&PermittedSubset> {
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

fn validate_component_controlled_state(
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

fn validate_component_events(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut incoming: BTreeMap<_, usize> = component
        .events
        .iter()
        .map(|event| (&event.id, 0))
        .collect();
    let mut outgoing: BTreeMap<_, Vec<_>> = BTreeMap::new();
    let mut seen = BTreeSet::new();
    for event in &component.events {
        let event_id = scope("event", &event.id);
        validate_identifier(&event.id, &event_id, findings);
        if !seen.insert(&event.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                &event_id,
                "duplicate event id; each event must be uniquely identifiable (CROSS-05)",
            ));
        }
        for ordering in &event.timing.ordering {
            let mut resolves = true;
            for (ref_id, label) in [(&ordering.before, "before"), (&ordering.after, "after")] {
                if !incoming.contains_key(ref_id) {
                    resolves = false;
                    findings.push(Finding::new(
                        FindingKind::InvalidReference,
                        &event_id,
                        format!("ordering constraint names '{ref_id}' as {label}, but no sibling event has that id (CROSS-06)"),
                    ));
                }
            }
            if resolves {
                outgoing
                    .entry(&ordering.before)
                    .or_default()
                    .push(&ordering.after);
                *incoming.entry(&ordering.after).or_default() += 1;
            }
        }
    }

    // Consume the constraints in topological order. A cycle leaves at least
    // one edge outstanding, including when an event orders itself.
    let mut ready: Vec<_> = incoming
        .iter()
        .filter(|(_, count)| **count == 0)
        .map(|(&id, _)| id)
        .collect();
    while let Some(id) = ready.pop() {
        for after in outgoing.remove(id).into_iter().flatten() {
            incoming.entry(after).and_modify(|count| {
                *count -= 1;
                if *count == 0 {
                    ready.push(after);
                }
            });
        }
    }
    if let Some((id, _)) = incoming.into_iter().find(|(_, count)| *count > 0) {
        findings.push(Finding::new(
            FindingKind::Cycle,
            scope("event", id),
            format!("an event ordering cycle blocks '{id}'; remove a conflicting ordering constraint (CROSS-06)"),
        ));
    }
}

fn validate_component_parts(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    let mut part_ids: BTreeSet<String> = BTreeSet::new();
    for part in &component.parts {
        validate_identifier(&part.id, &scope("part", &part.id), findings);
        if !seen.insert(&part.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope("part", &part.id),
                "duplicate part id; anatomy parts must be uniquely identifiable (CROSS-12)",
            ));
        }
        part_ids.insert(part.id.to_string());
    }
    for part in &component.parts {
        if let Some(parent) = &part.parent {
            if !part_ids.contains(&parent.to_string()) {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    scope("part", &part.id),
                    format!(
                        "part parent '{parent}' does not exist; add the parent part or fix the \
                         reference (CROSS-12)"
                    ),
                ));
            }
        }
        match &part.kind {
            PartKind::Conditional { when, .. } => {
                let prop = prop_by_id(component, when.as_str());
                match prop {
                    None => findings.push(Finding::new(
                        FindingKind::InvalidReference,
                        scope("part", &part.id),
                        format!(
                            "conditional part gates on prop '{when}' which does not exist; add \
                             the prop or fix the reference (CROSS-12)"
                        ),
                    )),
                    Some(prop) if prop.prop_type != PropType::Bool => findings.push(Finding::new(
                        FindingKind::ImpossibleBinding,
                        scope("part", &part.id),
                        format!(
                            "conditional part gates on prop '{when}' which is not boolean; a \
                             conditional node needs a boolean condition (CROSS-12)"
                        ),
                    )),
                    _ => {}
                }
            }
            PartKind::ConditionalDocumented { condition, .. } => {
                if condition.trim().is_empty() {
                    findings.push(Finding::new(
                        FindingKind::ImpossibleBinding,
                        scope("part", &part.id),
                        format!(
                            "documented-conditional part '{}' carries an empty condition; the \
                             documented condition must name when the part renders (g13.017 R1 \
                             bucket 2)",
                            part.id
                        ),
                    ));
                }
            }
            PartKind::Identified { instances, .. } => {
                if instances.is_empty() {
                    findings.push(Finding::new(
                        FindingKind::ImpossibleBinding,
                        scope("part", &part.id),
                        format!(
                            "identified part '{}' declares an empty instance list; a fixed set \
                             of identified instances must name at least one instance (g13.018 \
                             R5)",
                            part.id
                        ),
                    ));
                }
                let mut seen_instances = BTreeSet::new();
                for instance in instances {
                    if !seen_instances.insert(instance.clone()) {
                        findings.push(Finding::new(
                            FindingKind::DuplicateId,
                            scope("part", &part.id),
                            format!(
                                "identified part '{}' lists instance '{}' more than once; each \
                                 identified instance must be unique (CROSS-12)",
                                part.id, instance
                            ),
                        ));
                    }
                    if !part_ids.contains(&instance.to_string()) {
                        findings.push(Finding::new(
                            FindingKind::InvalidReference,
                            scope("part", &part.id),
                            format!(
                                "identified part '{}' lists instance '{}' which is not a part in \
                                 this component; each identified instance must be its own part \
                                 with its own identity and declared semantics (g13.018 R5)",
                                part.id, instance
                            ),
                        ));
                    }
                }
            }
            PartKind::Static => {}
        }
    }
    // Parent/child cycles are unsupported (card scope "unsupported cycles").
    for part in &component.parts {
        let mut cursor = part.id.clone();
        let mut hops = 0usize;
        loop {
            let current = component.parts.iter().find(|p| p.id == cursor);
            let Some(current) = current else {
                break; // missing parent already reported above
            };
            let Some(parent) = &current.parent else {
                break;
            };
            if parent == &part.id {
                findings.push(Finding::new(
                    FindingKind::Cycle,
                    scope("part", &part.id),
                    format!(
                        "parent/child cycle detected: part '{}' is reachable from its own \
                         subtree; break the cycle by removing a parent reference (CROSS-12)",
                        part.id
                    ),
                ));
                break;
            }
            cursor = parent.clone();
            hops += 1;
            if hops > component.parts.len() {
                findings.push(Finding::new(
                    FindingKind::Cycle,
                    scope("part", &part.id),
                    format!(
                        "parent chain for part '{}' exceeds the number of parts, so a cycle is \
                         present; break the cycle by removing a parent reference (CROSS-12)",
                        part.id
                    ),
                ));
                break;
            }
        }
    }
}

fn validate_component_attributes(
    component: &crate::ComponentDefinition,
    findings: &mut Vec<Finding>,
    scope: &dyn Fn(&str, &Identifier) -> String,
) {
    let mut seen = BTreeSet::new();
    let mut known: BTreeSet<String> = component.props.iter().map(|p| p.id.to_string()).collect();
    known.extend(component.controlled_state.iter().map(|s| s.id.to_string()));
    // Attribute sources may also name VisualState projection fields, e.g.
    // the RangeSlider fill-geometry custom properties derived from
    // `lowerNorm` (RNG-17) and the TextInput adornment-padding reservation
    // (TXT-16).
    known.extend(
        component
            .visual_state
            .iter()
            .flat_map(|state| state.fields.iter())
            .map(|field| field.id.to_string()),
    );
    for attribute in &component.attributes {
        if !attribute
            .id
            .as_str()
            .strip_prefix("--")
            .is_some_and(Identifier::has_valid_format)
        {
            validate_identifier(&attribute.id, &scope("attribute", &attribute.id), findings);
        }
        if !seen.insert(&attribute.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scope("attribute", &attribute.id),
                "duplicate attribute id; state-derived attributes must be uniquely identifiable \
                 (CROSS-13)",
            ));
        }
        if let Some(source) = &attribute.source {
            if !known.contains(&source.to_string()) {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    scope("attribute", &attribute.id),
                    format!(
                        "attribute source '{source}' is neither a prop, a controlled state, nor \
                         a VisualState field; state-derived attributes must derive from declared \
                         state (CROSS-13)"
                    ),
                ));
            }
        }
        // A valued attribute without a source is runtime-derived (e.g.
        // `data-state` active/idle); its value domain is the description's
        // prose (g13.017 R1 bucket 2 — the expression form is gone).
    }
}

fn validate_component_axes(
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

fn validate_component_tokens(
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

fn validate_component_accessibility(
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

fn validate_component_visual_state(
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

fn validate_scenes(model: &IrModel, findings: &mut Vec<Finding>) {
    let mut seen_scenes = BTreeSet::new();
    for scene in &model.scenes {
        validate_identifier(&scene.id, scene.id.as_str(), findings);
        if !seen_scenes.insert(&scene.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                scene.id.to_string(),
                "duplicate scene id; scene ids must be unique so shells can cite them \
                 (CROSS-21)",
            ));
        }
        for instance in &scene.instances {
            let instance_id = format!("{}.{}", scene.id, instance.component);
            let Some(component) = model.component(instance.component.as_str()) else {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    instance_id.clone(),
                    format!(
                        "scene '{}' references component '{}' which is not defined; add the \
                         component or fix the reference (CROSS-21)",
                        scene.id, instance.component
                    ),
                ));
                continue;
            };
            validate_instance_bindings(model, component, instance, &instance_id, scene, findings);
            if let Some(group) = &instance.group {
                if group.trim().is_empty() {
                    findings.push(Finding::new(
                        FindingKind::EmptyString,
                        instance_id.clone(),
                        "instance group must not be empty (spec 063 Scene IR groups)",
                    ));
                }
            }
        }
        validate_scene_axes(model, scene, findings);
        validate_scene_layout(model, scene, findings);
        if let Some(preview) = &scene.preview_state {
            validate_preview_state(scene, preview, "preview-state", findings);
        }
        if let Some(parity) = &scene.parity {
            validate_preview_state(scene, &parity.defaults, "parity.defaults", findings);
        }
        let mut captures = BTreeSet::new();
        for capture in &scene.captures {
            let id = format!("{}.capture.{capture}", scene.id);
            validate_identifier(capture, &id, findings);
            if !captures.insert(capture) {
                findings.push(Finding::new(
                    FindingKind::DuplicateId,
                    id,
                    "duplicate capture id in scene",
                ));
            }
        }
    }
}

fn validate_instance_bindings(
    model: &IrModel,
    component: &crate::ComponentDefinition,
    instance: &crate::ComponentInstance,
    instance_id: &str,
    scene: &crate::Scene,
    findings: &mut Vec<Finding>,
) {
    let mut bound = BTreeSet::new();
    for binding in &instance.bindings {
        let binding_id = format!("{instance_id}.binding.{}", binding.prop);
        let Some(prop) = prop_by_id(component, binding.prop.as_str()) else {
            findings.push(Finding::new(
                FindingKind::ImpossibleBinding,
                binding_id.clone(),
                format!(
                    "binding targets prop '{}' which does not exist on component '{}'; add the \
                     prop or fix the binding (CROSS-02)",
                    binding.prop, component.id
                ),
            ));
            continue;
        };
        if !bound.insert(&binding.prop) {
            findings.push(Finding::new(
                FindingKind::ImpossibleBinding,
                binding_id.clone(),
                format!(
                    "prop '{}' is bound more than once in scene '{}'; bind each prop at most \
                     once (CROSS-21)",
                    binding.prop, scene.id
                ),
            ));
        }
        let shared = prop
            .prop_type
            .shared_type_id()
            .and_then(|id| model.shared_type(id.as_str()));
        validate_prop_value(
            &binding.value,
            &prop.prop_type,
            shared,
            applicable_subset(prop),
            &binding_id,
            findings,
        );
    }
    for state in &component.controlled_state {
        if state.controlled != state.seed
            && bound.contains(&state.controlled)
            && bound.contains(&state.seed)
        {
            findings.push(Finding::new(
                FindingKind::ImpossibleBinding,
                format!("{instance_id}.controlled-state.{}", state.id),
                format!(
                    "scene '{}' binds both '{}' and '{}' of controlled state '{}'; these are \
                     mutually exclusive (do-not-mix modes, CROSS-04; T §3)",
                    scene.id, state.controlled, state.seed, state.id
                ),
            ));
        }
    }
}

fn scene_size_axis_values(model: &IrModel, scene: &crate::Scene) -> BTreeSet<String> {
    const CONTROL_SIZE_SHARED: &str = "control-size";

    let control_sizes: BTreeSet<String> = crate::tokens::control_size_names()
        .into_iter()
        .map(String::from)
        .collect();

    let mut component_specific = BTreeSet::new();
    let mut uses_control_size = false;

    for instance in &scene.instances {
        let Some(component) = model.component(instance.component.as_str()) else {
            continue;
        };
        let Some(prop) = component
            .props
            .iter()
            .find(|prop| prop.id.as_str() == "size")
        else {
            continue;
        };
        if let Some(subset) = &prop.permitted_subset {
            if subset.shared_type.as_str() == CONTROL_SIZE_SHARED {
                uses_control_size = true;
            } else {
                for member in &subset.members {
                    component_specific.insert(member.as_str().to_string());
                }
            }
        }
    }

    if !component_specific.is_empty() {
        return component_specific;
    }

    if uses_control_size {
        return control_sizes;
    }

    control_sizes
}

fn validate_scene_axes(model: &IrModel, scene: &crate::Scene, findings: &mut Vec<Finding>) {
    let mut seen = BTreeSet::new();
    for axis in &scene.axes {
        if !seen.insert(axis.kind) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                format!("{}.axis.{:?}", scene.id, axis.kind),
                format!(
                    "scene '{}' declares axis '{:?}' more than once; declare each axis at most \
                     once (spec 063 Scene IR)",
                    scene.id, axis.kind
                ),
            ));
        }
        match (&axis.kind, &axis.values) {
            (SceneAxisKind::Contrast, AxisValues::Continuous { min, max, default }) => {
                if ![min, max, default]
                    .into_iter()
                    .all(|value| value.is_finite())
                {
                    findings.push(Finding::new(
                        FindingKind::ImpossibleBinding,
                        format!("{}.axis.contrast", scene.id),
                        "contrast axis bounds and default must be finite (CROSS-10, SHELL-04)",
                    ));
                    continue;
                }
                if min > max {
                    findings.push(Finding::new(
                        FindingKind::ImpossibleBinding,
                        format!("{}.axis.contrast", scene.id),
                        format!(
                            "contrast axis range is inverted (min {min} > max {max}); min must \
                             be ≤ max (CROSS-10, SHELL-04)"
                        ),
                    ));
                }
                if !(min <= default && default <= max) {
                    findings.push(Finding::new(
                        FindingKind::ImpossibleBinding,
                        format!("{}.axis.contrast", scene.id),
                        format!(
                            "contrast axis default {default} is outside [{min}, {max}]; move the \
                             default inside the range (CROSS-10, SHELL-04)"
                        ),
                    ));
                }
            }
            (SceneAxisKind::Contrast, AxisValues::Named(_)) => {
                findings.push(Finding::new(
                    FindingKind::ImpossibleBinding,
                    format!("{}.axis.contrast", scene.id),
                    "contrast is a continuous axis (neutral-contrast override, CROSS-10); use \
                     continuous values, not named values (SHELL-04)",
                ));
            }
            (SceneAxisKind::Theme, AxisValues::Named(values)) => {
                let themes: BTreeSet<&str> = crate::tokens::theme_names().into_iter().collect();
                for value in values {
                    if !themes.contains(value.as_str()) {
                        findings.push(Finding::new(
                            FindingKind::InvalidReference,
                            format!("{}.axis.theme.{}", scene.id, value),
                            format!(
                                "theme '{}' is not a poodle-tokens theme preset; available \
                                 presets are [{}] (SHELL-01, CROSS-09)",
                                value,
                                themes.iter().copied().collect::<Vec<_>>().join(", ")
                            ),
                        ));
                    }
                }
            }
            (SceneAxisKind::Size, AxisValues::Named(values)) => {
                let sizes = scene_size_axis_values(model, scene);
                for value in values {
                    if !sizes.contains(value.as_str()) {
                        findings.push(Finding::new(
                            FindingKind::InvalidReference,
                            format!("{}.axis.size.{}", scene.id, value),
                            format!(
                                "size axis value '{}' is not in the scene's allowed size domain \
                                 [{}] (SHELL-02, CROSS-07)",
                                value,
                                sizes
                                    .iter()
                                    .map(String::as_str)
                                    .collect::<Vec<_>>()
                                    .join(", ")
                            ),
                        ));
                    }
                }
            }
            (SceneAxisKind::Density, AxisValues::Named(values)) => {
                let densities: BTreeSet<&str> =
                    crate::tokens::density_names().into_iter().collect();
                for value in values {
                    if !densities.contains(value.as_str()) {
                        findings.push(Finding::new(
                            FindingKind::InvalidReference,
                            format!("{}.axis.density.{}", scene.id, value),
                            format!(
                                "density '{}' is not a poodle-tokens density preset; available \
                                 presets are [{}] (SHELL-03, CROSS-08)",
                                value,
                                densities.iter().copied().collect::<Vec<_>>().join(", ")
                            ),
                        ));
                    }
                }
            }
            (SceneAxisKind::Orientation, AxisValues::Named(values)) => {
                for value in values {
                    if !matches!(value.as_str(), "horizontal" | "vertical") {
                        findings.push(Finding::new(
                            FindingKind::InvalidReference,
                            format!("{}.axis.orientation.{value}", scene.id),
                            "orientation axis values must be horizontal or vertical (CROSS-11)",
                        ));
                    }
                }
            }
            (
                kind @ (SceneAxisKind::Theme
                | SceneAxisKind::Size
                | SceneAxisKind::Density
                | SceneAxisKind::Orientation),
                AxisValues::Continuous { .. },
            ) => {
                findings.push(Finding::new(
                    FindingKind::ImpossibleBinding,
                    format!("{}.axis.{kind:?}", scene.id),
                    format!("the {kind:?} axis requires named values (spec 063 Scene IR)"),
                ));
            }
        }
    }
}

fn validate_scene_layout(model: &IrModel, scene: &crate::Scene, findings: &mut Vec<Finding>) {
    let Some(layout) = &scene.layout else {
        return;
    };
    for group in layout.sections.iter().flat_map(|section| &section.groups) {
        for component_id in &group.components {
            if model.component(component_id.as_str()).is_none() {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    format!("{}.group.{}", scene.id, group.title),
                    format!(
                        "navigation group '{}' references component '{component_id}' which is \
                         not defined (SHELL-05)",
                        group.title
                    ),
                ));
            }
        }
    }
}

fn validate_preview_state(
    scene: &crate::Scene,
    preview: &crate::PreviewState,
    field: &str,
    findings: &mut Vec<Finding>,
) {
    let id = |name: &str| format!("{}.{field}.{name}", scene.id);
    if let Some(theme) = &preview.theme {
        let themes: BTreeSet<&str> = crate::tokens::theme_names().into_iter().collect();
        if !themes.contains(theme.as_str()) {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                id("theme"),
                format!("preview state theme '{theme}' is not a poodle-tokens preset (SHELL-08)"),
            ));
        }
    }
    if let Some(density) = &preview.density {
        let densities: BTreeSet<&str> = crate::tokens::density_names().into_iter().collect();
        if !densities.contains(density.as_str()) {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                id("density"),
                format!(
                    "preview state density '{density}' is not a poodle-tokens preset (SHELL-08)"
                ),
            ));
        }
    }
    if let Some(size) = &preview.control_size {
        let sizes: BTreeSet<&str> = crate::tokens::control_size_names().into_iter().collect();
        if !sizes.contains(size.as_str()) {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                id("control-size"),
                format!(
                    "preview state control size '{size}' is not a poodle-tokens control size \
                     (SHELL-08)"
                ),
            ));
        }
    }
    if let Some(contrast) = preview.contrast {
        let bounds = scene
            .axes
            .iter()
            .find_map(|axis| match (&axis.kind, &axis.values) {
                (SceneAxisKind::Contrast, AxisValues::Continuous { min, max, .. }) => {
                    Some(*min..=*max)
                }
                _ => None,
            });
        if !contrast.is_finite() || bounds.is_some_and(|range| !range.contains(&contrast)) {
            findings.push(Finding::new(
                FindingKind::ImpossibleBinding,
                id("contrast"),
                format!("contrast {contrast} must be finite and within the scene's contrast range (SHELL-04)"),
            ));
        }
    }
}

fn validate_registry(model: &IrModel, findings: &mut Vec<Finding>) {
    let Some(registry) = &model.specimen_registry else {
        return;
    };
    let mut seen = BTreeSet::new();
    for entry in &registry.entries {
        validate_identifier(&entry.id, entry.id.as_str(), findings);
        if !seen.insert(&entry.id) {
            findings.push(Finding::new(
                FindingKind::DuplicateId,
                entry.id.to_string(),
                "duplicate specimen-registry entry id (SHELL-10)",
            ));
        }
        if model.component(entry.component.as_str()).is_none() {
            findings.push(Finding::new(
                FindingKind::InvalidReference,
                entry.id.to_string(),
                format!(
                    "specimen-registry entry references component '{}' which is not defined \
                     (SHELL-10)",
                    entry.component
                ),
            ));
        }
        for scene_id in &entry.scenes {
            if model.scene(scene_id.as_str()).is_none() {
                findings.push(Finding::new(
                    FindingKind::InvalidReference,
                    entry.id.to_string(),
                    format!(
                        "specimen-registry entry references scene '{scene_id}' which is not \
                         defined (SHELL-10)"
                    ),
                ));
            }
        }
    }
}

#[cfg(test)]
mod scene_size_axis_tests {
    use super::*;
    use crate::{
        Accessibility, Axes, AxisValues, ComponentDefinition, ComponentInstance, ContractRef,
        Identifier, Layer, PermittedSubset, Prop, PropBinding, PropType, Scene, SceneAxis,
        SceneAxisKind, SharedType, Value, IR_SCHEMA_VERSION,
    };

    fn a11y() -> Accessibility {
        Accessibility {
            role: crate::A11yRole::Group,
            name_rule: crate::NameRule::FromContent,
            name_source: None,
            aria: Vec::new(),
            native: Vec::new(),
            description: "fixture".to_owned(),
        }
    }

    fn empty_state_model_with_size_axis(values: &[&str]) -> IrModel {
        let empty_state_size = SharedType {
            id: Identifier::new("empty-state-size"),
            name: "EmptyStateSize".to_owned(),
            description: "fixture".to_owned(),
            canonical_ref: ContractRef {
                path: "docs/contracts/components/empty-state.md".to_owned(),
                section: None,
            },
            members: vec![
                crate::SharedEnumMember {
                    id: Identifier::new("default"),
                    name: "Default".to_owned(),
                    description: "fixture".to_owned(),
                },
                crate::SharedEnumMember {
                    id: Identifier::new("compact"),
                    name: "Compact".to_owned(),
                    description: "fixture".to_owned(),
                },
            ],
        };
        let component = ComponentDefinition {
            id: Identifier::new("empty-state"),
            name: "EmptyState".to_owned(),
            layer: Layer::Foundation,
            contract: ContractRef {
                path: "docs/contracts/components/empty-state.md".to_owned(),
                section: None,
            },
            description: "fixture".to_owned(),
            props: vec![Prop {
                id: Identifier::new("size"),
                name: "size".to_owned(),
                prop_type: PropType::Shared(Identifier::new("empty-state-size")),
                default: None,
                required: false,
                web_only: false,
                description: "fixture".to_owned(),
                permitted_subset: Some(PermittedSubset::new(
                    "empty-state-size",
                    ["default", "compact"],
                )),
            }],
            controlled_state: Vec::new(),
            events: Vec::new(),
            parts: Vec::new(),
            attributes: Vec::new(),
            axes: Axes::default(),
            tokens: Vec::new(),
            recipe_hooks: Vec::new(),
            accessibility: a11y(),
            capabilities: Vec::new(),
            keyboard: Vec::new(),
            visual_state: Vec::new(),
            conformance: Vec::new(),
            extensions: Vec::new(),
        };
        let scene = Scene {
            id: Identifier::new("empty-state-specimen"),
            name: "EmptyState".to_owned(),
            description: "fixture".to_owned(),
            instances: vec![ComponentInstance {
                component: Identifier::new("empty-state"),
                bindings: vec![PropBinding {
                    prop: Identifier::new("title"),
                    value: Value::string("No projects yet"),
                    description: None,
                }],
                caption: Some("fixture".to_owned()),
                group: None,
            }],
            axes: vec![SceneAxis {
                kind: SceneAxisKind::Size,
                values: AxisValues::Named(values.iter().map(|v| Identifier::new(*v)).collect()),
                description: "fixture".to_owned(),
            }],
            layout: None,
            tabs: None,
            search: None,
            preview_state: None,
            parity: None,
            captures: Vec::new(),
        };
        IrModel {
            schema_version: IR_SCHEMA_VERSION,
            shared_types: vec![empty_state_size],
            components: vec![component],
            conformance_vectors: Vec::new(),
            scenes: vec![scene],
            specimen_registry: None,
        }
    }

    #[test]
    fn empty_state_size_axis_accepts_default_and_compact() {
        let model = empty_state_model_with_size_axis(&["default", "compact"]);
        let findings = validate(&model);
        assert!(
            findings
                .iter()
                .all(|f| f.kind != FindingKind::InvalidReference),
            "expected no invalid size axis refs: {findings:#?}"
        );
    }

    #[test]
    fn empty_state_size_axis_rejects_control_size_values() {
        let model = empty_state_model_with_size_axis(&["xs", "default", "compact"]);
        let findings = validate(&model);
        assert!(
            findings.iter().any(|f| {
                f.kind == FindingKind::InvalidReference && f.identifier.contains("axis.size.xs")
            }),
            "control-size xs must be rejected on EmptyState scene axis: {findings:#?}"
        );
    }
}
