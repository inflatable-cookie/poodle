# Preview unboxed captures

Before and after captures for the unboxed preview layout (`poodle#399`):
- `before/` — captured on base commit `5dbb6668bd3eed5e45a57faca924439a8ef375ce`
- `after/` — captured after removing `SpecimenGroup` and `SpecimenLayout` boxes, updating code samples to `--poodle-style-control-fill` with no border, updating usage tables to sentence-case headers with header line only and no row lines, and changing sidebar section headings to sentence case without letter spacing.

Viewport: `1440×1000`, `deviceScaleFactor: 1`, `density=compact`, `controlSize=sm`.

## Files

- Svelte (both `iceberg` and `eclipse`): `button`, `card`, `text-input`, `data-table`, `dialog` (overlay), `code-editor` (editor)
- React (both `iceberg` and `eclipse`): `button`, `card`

## Notes from the 181-page audit (both themes)

- Fixed specimen markup where single inline controls stretched across `.poodle-specimen-group__content` (flex-column default `align-items: stretch`): `AlertDialog`, `AudioSwitch`, `CommandPalette`, `ConfirmAction`, `DebugDialog`, `Dialog`, `Drawer`, `FormDialog`, `MediaPicker`, `PageLoading`, `TextLink`, `ToastHost` (both Svelte and React).
- Components left untouched (not restyled in this preview-only PR):
  - `SegmentedControl`: default `equalWidth` stretches the track across the full page width (the box previously bounded it slightly).
  - `LicenceActivation`: form fields and header span the full page width with no internal max-width.
  - `DebugDialog`: the "Hidden when null" example renders no visible content (by design, since `value={null}` hides the component).
  - `Surface`: the "Canvas tone" example intentionally matches the canvas background layer.
