//! Scene instances, layout, axes, and preview state.

use std::collections::BTreeSet;

use crate::{AxisValues, Identifier, IrModel, PropType, SceneAxisKind};

use super::props::{applicable_subset, prop_by_id, validate_prop_value};
use super::{validate_identifier, Finding, FindingKind};

pub(super) fn validate_scenes(model: &IrModel, findings: &mut Vec<Finding>) {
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

fn scene_size_axis_values<'model>(
    model: &'model IrModel,
    scene: &crate::Scene,
) -> BTreeSet<&'model str> {
    const CONTROL_SIZE_SHARED: &str = "control-size";

    let mut component_specific = BTreeSet::new();
    for instance in &scene.instances {
        let Some(component) = model.component(instance.component.as_str()) else {
            continue;
        };
        let Some(prop) = prop_by_id(component, "size") else {
            continue;
        };
        let PropType::Shared(shared_id) = &prop.prop_type else {
            continue;
        };
        if shared_id.as_str() == CONTROL_SIZE_SHARED {
            continue;
        }
        if let Some(subset) = applicable_subset(prop) {
            component_specific.extend(subset.members.iter().map(Identifier::as_str));
        } else if let Some(shared) = model.shared_type(shared_id.as_str()) {
            component_specific.extend(shared.members.iter().map(|member| member.id.as_str()));
        }
    }

    if component_specific.is_empty() {
        crate::tokens::control_size_names().into_iter().collect()
    } else {
        component_specific
    }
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
                                sizes.iter().copied().collect::<Vec<_>>().join(", ")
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

#[cfg(test)]
mod scene_size_axis_tests {
    use super::*;
    use crate::{
        validate, Accessibility, Axes, AxisValues, ComponentDefinition, ComponentInstance,
        ContractRef, Identifier, Layer, PermittedSubset, Prop, PropType, Scene, SceneAxis,
        SceneAxisKind, SharedType, IR_SCHEMA_VERSION,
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
                bindings: Vec::new(),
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
        assert!(findings.is_empty(), "{findings:#?}");
    }

    #[test]
    fn unrestricted_empty_state_size_axis_accepts_default_and_compact() {
        let mut model = empty_state_model_with_size_axis(&["default", "compact"]);
        model.components[0].props[0].permitted_subset = None;
        let findings = validate(&model);
        assert!(findings.is_empty(), "{findings:#?}");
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
