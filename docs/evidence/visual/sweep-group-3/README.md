# 391: design sweep group 3, before and after

Before and after captures for the flat buttons, quieter toggles, pills and
tabs sweep (poodle#391), in one light theme (`iceberg`) and one dark theme
(`eclipse`). Each image shows the `before` render on the left and the `after`
render on the right.

- **Before:** `main`'s components and `packages/core/src/styles` at the base
  commit (`f5047d126`), including the old `IconButton` default (`primary`).
- **After:** this branch's components, styles and tokens.
- **Fixture:** the real Svelte components mounted in a Vite page that loads
  the Svelte preview's own stylesheets (`poodle-tokens.css`,
  `poodle-themes.css`, `poodle-styles.css`, the density and control-size
  sheets) with the bundled Inter fonts, and applies the theme through
  `applyThemeAttributes` with the preview's defaults (style `default`, compact
  density, `sm` controls, contrast 0.75). Hover, focus-visible and active
  states are forced through Chromium's CDP pseudo-state API on the rendered
  controls; `pressed` is the components' real toggle prop for Button and
  IconButton, and the active state for SplitButton. Pressed non-primary
  buttons show the neutral selection fill; custom Switch colours use the real
  `onColor`/`offColor` props.

| Image | Components and states shown |
|---|---|
| [`buttons`](./buttons-iceberg.png) | Button, IconButton and SplitButton: every variant (primary, secondary, ghost) × tone (default, danger, success, warning) at rest, hover, pressed, focus and disabled |
| [`pills`](./pills-iceberg.png) | Pill: tint, subtle, solid and badge appearances × neutral, info, success, warning and danger tones, plus muted and custom-accent rows |
| [`selection-controls`](./selection-controls-iceberg.png) | Switch at xs–xl on/off, disabled and read-only, custom colours and tones; Checkbox unticked, ticked, mixed, disabled and custom; Radio unticked/ticked/disabled/custom; RadioGroup vertical, horizontal and disabled; CardRadioGroup selected and disabled |
| [`tabs-and-toggle-group`](./tabs-and-toggle-group-iceberg.png) | Tabs card, pill and block variants with each `activeEdge` (none, outline, underline), plus `activeFill="none"`, `solid` and underline-with-no-fill; ToggleGroup single, multiple and disabled |

The buttons, pills and selection-controls captures were retaken after the
capture review to show the stronger IconButton/SplitButton hover and active
fills, the solid selected radio disc with its readable custom-colour dot, and
the border-box solid Pill fill.

Each image has an `-eclipse` twin.
