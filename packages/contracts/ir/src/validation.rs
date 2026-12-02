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

mod anatomy;
mod component;
mod presentation;
mod props;
mod scenes;

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::{Identifier, IrModel};

use self::{component::validate_component, scenes::validate_scenes};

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
