# 387: design sweep group 1, before and after

Before and after captures for the eight components changed by poodle#387, in
one light theme (`iceberg`) and one dark theme (`eclipse`). Each image shows
the `before` render on the left and the `after` render on the right, one row
per state.

- **Before:** `main`'s `packages/core/src/styles` at the base commit.
- **After:** this branch's stylesheets.
- **Fixture:** the real Svelte components, mounted in a page that loads the
  Svelte preview's own stylesheets (the built `packages/core/dist/styles`, the
  token, theme, density and control-size sheets) and applies the theme through
  `applyThemeAttributes` with the preview's defaults (style `default`, compact
  density, `sm` controls, contrast 0.75). The "before" side swaps the eight
  swept component stylesheets for `main`'s at the base commit, in the same
  page; the before Toast hides the status icon, which did not exist. Hover is
  driven with Playwright. The OrderBy panel is opened with a click, and the
  second item gets the drop-target class.

| Component | States shown |
|---|---|
| [`list-card`](./list-card-iceberg.png) | rest, hover, active, selected, selected + hover, active + selected, highlighted, highlighted + selected, custom accent, custom accent + highlighted, solid leading fill, interactive leading hover |
| [`nav-card`](./nav-card-iceberg.png) | rest, hover, with badge |
| [`sidebar-nav`](./sidebar-nav-iceberg.png) | current item, hover on another item |
| [`callout`](./callout-iceberg.png) | neutral, info, success, warning, danger, pending, solid |
| [`remediation-banner`](./remediation-banner-iceberg.png) | warning, neutral, danger, success, info, pending, solid |
| [`empty-state`](./empty-state-iceberg.png) | neutral, search, firstRun, and in a grid next to ListCards (rest, active, selected) |
| [`toast-stack`](./toast-stack-iceberg.png) | info (with action), success, warning, danger |
| [`order-by`](./order-by-iceberg.png) | panel at rest, drop target |

Each image has an `-eclipse` twin.
