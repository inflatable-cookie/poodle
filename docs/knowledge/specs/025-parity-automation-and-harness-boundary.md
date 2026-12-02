# 025 Parity Automation And Harness Boundary

Status: active

## Required Automated Baseline

Register each catalogue section participating in parity review, including its
family, package ownership, contract provenance, and a stable preview route.
Classify public Svelte exports as previewed or contract-only. The reproducible
[Svelte parity report](../../../packages/svelte/preview/artifacts/parity-report.json)
records the targets, export coverage, routes, and automated and manual checks.

Each target declares its contract, visual, and interaction coverage as
`automated`, `hybrid`, `manual`, or `not-applicable`.

## Harness Classes

- **Contract.** Check registration, ownership, provenance, routes, and declared
  coverage. Registration is evidence about the review target.
- **Visual.** Use stable routes and explicit appearance settings so reviewers
  can repeat comparisons. Screenshots and visual regression gates attest to
  the captured states and comparisons. Hierarchy, contrast, spacing, and fit
  still need visual review.
- **Interaction.** Exercise observable keyboard, focus, state, and feedback
  behavior on the runtime that owns it. Record the runtime and states tested.

## Preview Route Rule

A Svelte review URL identifies the section, theme, density, and control size.
It must reproduce the state needed for repeat review, including light, dark,
and workstation appearances where relevant.

## Evidence Boundary

Claim only what each observation supports.

- Contract harnesses establish registration and coverage. Visual and runtime
  interaction claims require observations of the corresponding behavior.
- Generating a preview route establishes a reproducible review target.
  Accessibility claims require observations of the relevant semantics and
  behavior.
- A route that can be captured provides a review surface. A visual parity
  claim requires a comparison of the relevant states.

GPUI behavioral claims require [mounted GPUI evidence](../../evidence/gpui/gpui-functionality-census.md).
Node vocabulary proof follows the [native conformance contract](../architecture/009-cross-runtime-component-conformance.md).

Name remaining manual boundaries in the report, including assistive technology
narration, drag or motion nuance, final visual acceptance, and host-owned
behavior when those are outside the harness. Use [spec 008](008-parity-evidence-documented-delta-and-downstream-extension-rules.md)
for the evidence required to claim component parity.
