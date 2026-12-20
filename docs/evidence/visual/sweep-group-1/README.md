# 387: design sweep group 1, before and after

Before and after captures for the eight components changed by poodle#387, in
one light theme (`iceberg`) and one dark theme (`eclipse`). Each image shows
the `before` render on the left and the `after` render on the right, one row
per state.

- **Before:** `main`'s `packages/core/src/styles` at the base commit.
- **After:** this branch's stylesheets.
- **Fixture:** a standalone page built from the real `packages/tokens/artifacts/css`
  token, theme and style sheets and the real component stylesheets. The markup
  is the real Svelte component output, rendered to HTML. The "before" Toast
  drops the status icon, which did not exist. Hover states are driven with
  Playwright, so the hover is active when the capture lands. The OrderBy panel
  is shown static (its anchored positioning is a runtime concern), with the
  drop-target class set on the second item.

| Component | States shown |
|---|---|
| [`list-card`](./list-card-iceberg.png) | rest, hover, active, selected, selected + hover, active + selected, highlighted, highlighted + selected, custom accent, custom accent + highlighted, solid leading fill, interactive leading hover |
| [`nav-card`](./nav-card-iceberg.png) | rest, hover, with badge |
| [`sidebar-nav`](./sidebar-nav-iceberg.png) | current item, hover on another item |
| [`callout`](./callout-iceberg.png) | neutral, info, success, warning, danger, pending, solid |
| [`remediation-banner`](./remediation-banner-iceberg.png) | warning, neutral, danger, success, info, pending, solid |
| [`empty-state`](./empty-state-iceberg.png) | neutral, search, firstRun |
| [`toast-stack`](./toast-stack-iceberg.png) | info (with action), success, warning, danger |
| [`order-by`](./order-by-iceberg.png) | panel at rest, drop target |

Each image has an `-eclipse` twin.
