# Specs

Status: active
Updated: 2026-09-13

Specs define repository-wide rules that are broader than one component:
tokens, artifact generation, parity evidence, accessibility, packaging,
migration, and downstream boundaries.

## When to Use a Spec

- Use a [component contract](../../contracts/components/README.md) for one
  component's inputs, behavior, accessibility, layout, and token use.
- Use a spec when a rule applies across packages or component families.
- Use [architecture](../architecture/README.md) for stable ownership and
  layering decisions.
- Use the Nucleus plan (`plan.get`) for what comes next.

The numbered files in this directory are the complete active spec set. Earlier
specs may describe the baseline that introduced a capability; later architecture
or spec documents can supersede their implementation assumptions. Follow
explicit supersession notices and prefer current architecture for package
shape. The [archive](archive/index.md) preserves superseded specs. Git holds
past delivery plans and evidence snapshots.

Current cross-cutting references:

- [001 Token source and artifacts](001-token-source-and-artifact-contract.md)
- [008 Parity evidence, deltas, and downstream extension](008-parity-evidence-documented-delta-and-downstream-extension-rules.md)
- [015 Loading, empty, error, notification, and remediation surfaces](015-loading-empty-error-notification-and-remediation-rules.md)
- [022 Packaging, versioning, and release channels](022-packaging-versioning-and-release-channel-rules.md)
- [025 Parity automation and harness boundaries](025-parity-automation-and-harness-boundary.md)
- [044 Deprecation, change control, and release-channel operations](044-deprecation-change-control-and-release-channel-operations.md)
- [067 Model connection management](067-model-connection-management.md)
- [068 Batched audio meter surface](068-batched-audio-meter-surface.md)
- [070 Compiled web distribution](070-compiled-web-distribution-contract.md)
- [071 Bounded validation and npm release pipeline](071-fast-validation-and-npm-release-pipeline.md)
