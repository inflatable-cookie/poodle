//! Event ordering, part topology, and state attributes.

use std::collections::{BTreeMap, BTreeSet};

use crate::{Identifier, PartKind, PropType};

use super::props::prop_by_id;
use super::{validate_identifier, Finding, FindingKind};

pub(super) fn validate_component_events(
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

pub(super) fn validate_component_parts(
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

pub(super) fn validate_component_attributes(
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
