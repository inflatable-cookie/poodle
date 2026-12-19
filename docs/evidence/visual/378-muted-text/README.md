# 378: muted text contrast, before and after

Before and after captures for every rule changed by poodle#378, in one light
theme (`iceberg`) and one dark theme (`eclipse`). Each image shows the
`before` panel on the left and the `after` panel on the right.

- **Before:** `main`'s `packages/core/src/styles` at the base commit.
- **After:** this branch's stylesheets; the loading pagination fixture also
  marks page buttons disabled as the component now does.
- **Fixture:** a standalone HTML page built from the real
  `packages/tokens/artifacts/css` token/theme/style sheets and the real
  component stylesheets, with the component anatomy classes copied from the
  Svelte sources. Hover states are driven with Playwright in a per-state page
  so the hover is active when the capture lands.

| State | What the captures show |
|---|---|
| [`tool-call`](./tool-call-iceberg.png) | ToolCall detail (rest + hovered interactive row) |
| [`list-card`](./list-card-iceberg.png) | ListCard not-live (rest + hovered interactive) |
| [`pagination`](./pagination-iceberg.png) | Pagination loading (info, controls, quiet text) |
| [`relation-picker`](./relation-picker-iceberg.png) | RelationPicker drill count + breadcrumb separator (rest + hovered row) |
| [`calendar`](./calendar-iceberg.png) | Calendar outside-month days (rest + hovered day + in-range) |
| [`model-picker`](./model-picker-iceberg.png) | ModelPicker subdued trigger (bare rest + outlined hovered) |
| [`tree`](./tree-iceberg.png) | Tree muted rows (rest + hovered + selected; muted expanded parent with normal/selected children; icons dimmed at rest) |

The `tokens:contrast` gate checks every one of these token pairs at contrast
0.5, 0.75 and 1 and at each preset's own value.
