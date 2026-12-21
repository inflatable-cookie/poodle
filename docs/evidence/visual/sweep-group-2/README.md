# 389: design sweep group 2, before and after

Before and after captures for the sentence-case labels and titles sweep
(poodle#389), in one light theme (`iceberg`) and one dark theme (`eclipse`).
Each image shows the `before` render on the left and the `after` render on the
right.

- **Before:** `main`'s `packages/core/src/styles` at the base commit
  (`3ec53fed0`).
- **After:** this branch's stylesheets.
- **Fixture:** the real Svelte components, mounted in a Vite page that loads
  the Svelte preview's own stylesheets (`poodle-tokens.css`,
  `poodle-themes.css`, `poodle-styles.css`, the density and control-size
  sheets, and `packages/svelte/preview/src/app.css`) with real Lucide icons
  and applies the theme through `applyThemeAttributes` with the preview's
  defaults (style `default`, compact density, `sm` controls, contrast 0.75).
  The "before" build substitutes `main`'s 21 swept stylesheets verbatim at
  build time, with no override sheet. Dropdowns and panels are opened with
  Playwright clicks.

| Image | Components and states shown |
|---|---|
| [`titles`](./titles-iceberg.png) | `DetailSection` (wide > 28rem using `sectionTitle` and narrow ≤ 28rem using `groupLabel`), `FieldSet`, `InlineListSection`, `Region`, `Eyebrow` (`xs`, `sm`, `md`), `MediaPreview` eyebrow (`xs`, `md`, `xl`), `RelationPicker` drill level label |
| [`select`](./select-iceberg.png) | `Select` open with grouped options |
| [`ref-select`](./ref-select-iceberg.png) | `RefSelect` open with grouped refs (`Branches`, `Tags`, `Recent commits`) |
| [`model-picker`](./model-picker-iceberg.png) | `ModelPicker` open with grouped models (`Atlas`, `Corvid`) and capability axis labels |
| [`filter-builder`](./filter-builder-iceberg.png) | `FilterBuilder` trigger label and open panel |
| [`order-by`](./order-by-iceberg.png) | `OrderBy` trigger label and open panel |
| [`table`](./table-iceberg.png) | `Table` headers (`sm` default and `md`), fill preserved |
| [`field-labels`](./field-labels-iceberg.png) | `MetaItem` (inside `MetaBar`), `DurationInput`, `Calendar` (locale weekdays `Mon`–`Sun`) |
| [`pickers`](./pickers-iceberg.png) | Open `DateTimePicker`, `DateTimeRangePicker`, `DateTimeZonePicker`, `ColorPicker` (RGB mode) |
| [`metric-tile`](./metric-tile-iceberg.png) | `MetricTile` label and trend in body face (up, down, flat, sparklines) |
| [`kept-capitals`](./kept-capitals-iceberg.png) | Unchanged short-code capitals for contrast: `ActionDiscoveryPanel` kbd/badge, `Code` language, `MediaThumbnail` badge, `ListCard` sash, `Pill` badge |

Each image has an `-eclipse` twin.
