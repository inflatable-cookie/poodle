# 395: design sweep group 4, before and after

Before and after captures for the quieter cards, media previews, logs and
history sweep (poodle#395), in one light theme (`iceberg`) and one dark theme
(`eclipse`). Each image shows the `before` render on the left and the `after`
render on the right.

- **Before:** `main`'s shared stylesheets at the base commit (`3b56bb7b6`).
- **After:** this branch's stylesheets in `packages/core/src/styles/`.
- **Fixture:** the real Svelte components mounted in a Vite page that loads
  the Svelte preview's own stylesheets (`poodle-tokens.css`,
  `poodle-themes.css`, `poodle-styles.css`, the density and control-size
  sheets) with the bundled Inter fonts, and applies the theme through
  `applyThemeAttributes` with the preview's defaults (style `default`, compact
  density, `sm` controls, contrast 0.75). Hover and focus-visible states are
  forced through Chromium's CDP pseudo-state API. The `BlockEditor` capture
  also includes a `default` density / `md` control-size row where the ghost
  `Select` chevron overlapped its label before this fix (`gapPx: -4` before,
  `8` after).

| Image | Components and states shown |
|---|---|
| [`card`](./card-iceberg.png) | Card: default, outlined and elevated variants at rest, hovered, focused and selected, with and without a footer (no empty footer snippet passed) |
| [`media`](./media-iceberg.png) | MediaPreview: wrapped multi-line metadata, loading and error; standalone MediaThumbnail in error and loading (no pale frame border) |
| [`log-list`](./log-list-iceberg.png) | LogList: stream at every level (`info`, `warn`, `error`) with `All` and `Warn` active filters, audit with pagination, and the empty audit state |
| [`history-center`](./history-center-iceberg.png) | HistoryCenter: open popover with rejection notice, checkpoint pin, current row, future row, fork badge (`2`), and disclosed two-line picker |
| [`history-center-picker`](./history-center-picker-iceberg.png) | HistoryCenter: same state with the picker `Select` dropdown open |
| [`block-editor`](./block-editor-iceberg.png) | BlockEditor: type picker at `compact`/`sm` and `default`/`md` (keyboard-focused) showing the chevron spacing |

Each image has an `-eclipse` twin.

Verified in Chromium alongside the captures:

- `MediaPreview` metadata accessibility snapshot exposes each `listitem`
  without the middot separator (`content: "·" / ""`).
- `LogList` populated audit content height drops below `12rem` (`156px` in the
  capture) while the empty audit state keeps `12rem` (`192px`).
- `Card` hover fills sit between rest and selected for all three variants in
  both themes (`--poodle-style-selection-itemFill` mixed 55% with
  `--poodle-card-fill` for default/elevated; `5% text.primary` over
  `transparent` for outlined), keeping outer card heights unchanged, outlined
  borders intact, and elevated shadows intact. Measured on canvas at contrast
  `0.75`: Iceberg default `1.15 / 1.14`, outlined `1.11 / 1.12`, elevated
  `1.18 / 1.17`; Eclipse default `1.11 / 1.11`, outlined `1.10 / 1.25`,
  elevated `1.06 / 1.08` (`rest/hover` and `hover/selected`). Zero unordered
  themes across all 13 presets at contrast `0.5` and `0.75` (at `1`, only
  `hornet` elevated converges around `1.00–1.01`).
- Standalone `MediaThumbnail` `loading`/`error` frames use a transparent `1px`
  border and transparent background fallback so the `control.fill` state panel
  has no pale halo and keeps the same frame box size.
- `LogList` filter buttons and search resolve to `Inter, system-ui, sans-serif`.
- `BlockEditor` type picker chevron gap moves from `4px` (`compact`/`sm`) and
  `-4px` (`default`/`md`) to `8px` in both configurations.
