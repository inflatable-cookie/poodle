**Built-in themes repaint from the theme model.** All twelve themes and the
unthemed `:root` (now Iceberg) resolve their colours from presets, in CSS,
TypeScript and Rust; `--poodle-contrast` keeps its range; its default moves from 0.5 to 0.75.

- Derived colour tokens are hex literals. Overriding
  `--poodle-color-accent-base` no longer moves `select.*`.
- `accent-base` is a fill. Read `accent-text` for accent text and
  `accent-line` for accent borders and rings. `text-inverse` is a surface
  colour, dark in dark themes and light in light themes; read `accent-on` for
  text on accent fills.
- Primary hover and press read `accent-hover` and `accent-active`. Solid success
  and warning buttons take `background-canvas` text. Filled controls draw the
  `accent-edge` and `status-dangerEdge` hairlines when a theme turns them on.
- `muted` Pills drop their fill and use secondary text at full opacity.
- Thin accent marks (progress, embedded slider and range fills, meters, faders,
  knobs, upload bars, audio traces) read `accent-line` and hold 3:1. The
  progress indicator is now solid. Block slider fills stay `accent-base`.
- Solid Pill, Callout and RemediationBanner surfaces tint
  `background-surface` instead of `border-default`, so their text holds 4.5:1.
- Component styles no longer read undefined colour names
  (`text-muted`, `border-focus`, `background-subtle` and others), so those
  colours now paint.
- Avatar's accent initials, ListCard's solid leading and sash, and the
  MessageCenter count use the ink paired with their fill.
