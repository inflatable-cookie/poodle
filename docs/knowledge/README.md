# Knowledge index

Each topic has one owning file. Link to it when referring to its rules.
Use the Nucleus plan (`plan.get`) for lane order and commitments, and Git
or the [spec archive](specs/archive/index.md) for execution history.

| Topic | Owner |
| --- | --- |
| Vision, direction and non-goals | [vision.md](vision.md) |
| System shape and ownership | [architecture/001-poodle-system-shape.md](architecture/001-poodle-system-shape.md) |
| Product guardrails | [architecture/product-guardrails.md](architecture/product-guardrails.md) |
| Narrower architecture decisions | [architecture/](architecture/README.md) |
| Active cross-cutting specs | [Spec index](specs/README.md) |
| Working rules: parity authority, specimens, validation budgets | [contracts/working-rules.md](contracts/working-rules.md) |
| Agent-local paths and worktrees | [contracts/agent-local-paths.md](contracts/agent-local-paths.md) |
| Internal writing style | [contracts/writing-style.md](contracts/writing-style.md) |
| How we release | [contracts/release.md](contracts/release.md) |
| GPUI capture research | [Offscreen feasibility](research/gpui-offscreen-capture-feasibility.md), [non-activating capture](research/gpui-cratesio-nonactivating-capture.md) |
| Theme research | [Theming model](research/theming-model/README.md) |
| Typography research | [Type scale](research/type-scale/README.md) |
| Questions and decision pointers | [questions.md](questions.md) |

Product documentation for users or consumers lives outside `docs/knowledge/`:

| Product docs | Location |
| --- | --- |
| Component contracts: public inputs, states, events, accessibility, layout, tokens | [`docs/contracts/`](../contracts/README.md) |
| Cross-component contracts: overlays, native accessibility, shared control types | [`docs/contracts/`](../contracts/README.md) |
| Developer guides and pattern recipes | [`docs/guides/`](../guides/README.md) |
| Release notes | [`docs/release-notes/`](../release-notes/README.md) |

Executable evidence lives in [`docs/evidence/`](../evidence/README.md). GPUI
census output is regenerated, never hand-edited. Nucleus receipts are frozen
history: they still validate, and they no longer pin current source.
