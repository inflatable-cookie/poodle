# 008 Parity Evidence, Documented Deltas, And Downstream Extension Rules

Status: active

## Parity Evidence Rule

A shared component needs [a public contract](../../contracts/components/README.md),
an identified implementation target, and traceable evidence suited to the
parity claim. The [working rules](../contracts/working-rules.md#runtime-parity-authority)
define the active runtimes and staged admissions.

### Minimum Evidence For `implemented`

The contract names the implementation target, token use, accessibility
expectations, and any known deltas.

### Minimum Evidence For `parity-reviewed`

Review the implementation in each runtime covered by the claim. Link the
evidence from the contract, evidence index, or review so a reader can tell
what ran and what was observed. A contract checklist, targeted tests, manual
review notes, or a visual capture can each support their own observations.
[Spec 025](025-parity-automation-and-harness-boundary.md) defines the limits
of automated harness evidence.

Complete the [Tier 1 parity checklist](../../contracts/template/component-contract-template.md#tier-1-strict-parity)
and check each applicable part of the public contract across the runtimes in
scope:

- Semantic inputs, state transitions, and event meaning and timing.
- Token roles and observable presentation.
- Accessible name, role, state, value, and announcements.
- Keyboard behavior and focus entry, movement, and restoration.

State why a check does not apply. Record approval for any intentional delta.

## Documented Delta Rule

Record each intentional delta in the contract's `Known Deltas` section. Give
the concrete runtime-specific reason, review disposition, and any condition
for revisiting it. Tier 1 semantics must still hold.

- `pending` records an observed delta awaiting review.
- `allowed` records a reviewed delta compatible with the parity model.
- `revisit` records a temporary allowance with a follow-up condition.
- `rejected` records a delta that cannot ship as accepted parity.

The same rule applies to downstream wrappers. A missing required capability
remains a parity gap under the working rules.

## Downstream Extension Rule

Applications can compose Poodle components into product-specific shells,
editors, workflows, and wrappers. They own orchestration such as persistence,
drag and drop engines, and command registries. Use documented token inputs
for product branding and keep canonical token meanings and contract semantics
intact. Record any divergence before relying on it.

The [host and application boundary](../architecture/001-poodle-system-shape.md#host-and-application-boundaries)
places consumer-specific translation in the consumer. A downstream pattern
can move into Poodle when it serves more than one app or shell context, can
be described in shared vocabulary, and composes with the existing layers.
