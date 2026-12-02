# 003 - Native Accessibility

Status: active
Owner: Poodle core
Applies to: every contract with ARIA requirements, on the GPUI target

## The Fact

Poodle's GPUI backend projects direct `poodle-node` roles, accessible names,
states, and values into AccessKit (`effigy test:gpui-ax-windowed` runs the bounded live
`AXUIElement` proof). ID-based relationships (`controls`, `labelled_by`, and
`described_by`) are not translated to AccessKit node IDs yet, and only controls
asserted by the live proof clear their census A2 hold.

| Area | State | Owner / Evidence |
|---|---|---|
| Direct node projection | Roles, names, states, numeric values/bounds, orientation, and flags map to AccessKit; `controls`, `labelled_by`, and `described_by` string IDs stay unprojected. | [`a11y.rs`](../../packages/gpui/node-backend/src/a11y.rs) |
| Live platform proof | `effigy test:gpui-ax-windowed` walks a non-activating `AXWindow` subtree, checks clean names and a planted unnamed control, and clears A2 for `Button`, `Checkbox`, `Slider`, and `Tabs`. Disclosure `AXExpanded`, `Checkbox` mixed-vs-checked `AXValue`, and all other portable components retain A2 holds. | [`gpui-ax-audit.ts`](../../packages/gpui/preview/scripts/gpui-ax-audit.ts), [`native-accessibility-proof.json`](../../packages/gpui/native-accessibility-proof.json), [GPUI functionality census](../evidence/gpui/gpui-functionality-census.md) |
| GPUI dependency range | `gpui-unofficial` uses `~1.30.2` in manifests; lockfiles pin Poodle's builds while consumers resolve their own lockfiles. | [`node-backend/Cargo.toml`](../../packages/gpui/node-backend/Cargo.toml), [System shape](../knowledge/architecture/001-poodle-system-shape.md) |

## What This Means For `aria_label`

`poodle-specs` component structs that accept an accessible name carry
`aria_label`. Handling depends on the target:

- **Svelte and React** consume `ariaLabel` / `aria-label`, verified by the axe
  accessibility suite.
- **GPUI** passes the metadata through `poodle-render` into `poodle-node`, and
  `poodle-gpui-node-backend` projects direct roles, names, states, and values
  into AccessKit. ID-based relationships remain unprojected, and census A2
  holds lift only for components covered by live `effigy test:gpui-ax-windowed`
  assertions.

### The rule for native components

**A spec's `aria_label` names the component as a whole, so it belongs on that
component's root element and nowhere else.** A component that composes another
forwards the spec and lets the inner component attach it; adding it in both
places announces the name twice.

A text label or button can be named by its own text; an icon-only control
needs an explicit label.

## Consequences For Planning

- **Do not claim GPUI A2 from mapping code or headless snapshots.** The
  in-memory test platform (`TestAppContext`) exposes no live accessibility tree;
  never use its snapshots as platform proof.
- **Continue component-level accessibility proof below A2.** Roles, labels,
  states, values, keyboard operation, and focus remain verifiable through the
  mounted node/backend regressions (`effigy regressions:native`).
- **Do not read `native-accessibility-proof.json` as broad assistive-technology
  proof.** Its own `nonGoals` forbid claiming mounted assistive-technology
  proof beyond the live assertions it records; release qualification runs live
  in [evidence](../evidence/README.md) under [release rules](../knowledge/contracts/release.md).

## Extending The GPUI Proof

To clear A2 for another portable component:

1. Add a named fixture for the component and assert its contracted role,
   accessible name, and relevant state or value in
   [`gpui-ax-audit.ts`](../../packages/gpui/preview/scripts/gpui-ax-audit.ts).
2. Keep the clean-tree name audit, planted unnamed-control check, and
   non-activation check passing.
3. Add only that component to `a2ClearedComponents` in
   [`native-accessibility-proof.json`](../../packages/gpui/native-accessibility-proof.json)
   and regenerate the [GPUI functionality census](../evidence/gpui/gpui-functionality-census.md).

## Governed Component Contracts

Component contracts that carry ARIA requirements (for example
[`checkbox.md`](components/checkbox.md) requiring `aria-checked="mixed"` and
native accessibility-tree exposure) remain normative. Native platform gaps and
unverified signals stay recorded as explicit holds or known deltas until live
platform evidence proves them, rather than softening or deleting the contract.
