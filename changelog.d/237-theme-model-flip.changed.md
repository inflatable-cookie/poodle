**Built-in themes repaint from the theme model.** All twelve themes and the
unthemed `:root` (now Iceberg) resolve their colours from presets, in CSS,
TypeScript and Rust; `--poodle-contrast` keeps its range; its default moves from 0.5 to 0.75.

- Derived colour tokens are hex literals. Overriding
  `--poodle-color-accent-base` no longer moves `select.*`.
- `accent-base` is a fill. Read `accent-text` for accent text and
  `accent-line` for accent borders and rings. `text-inverse` is a surface
  colour, dark in dark themes and light in light themes; read `accent-on` for
  text on accent fills.
- `accent-base` is the theme's picked accent, with a white label in light
  themes and dark ink in dark ones.
- Solid success, warning and danger buttons read new `status-<name>Solid`,
  `SolidHover`, `SolidActive` and `On` tokens: one set of fills for light themes
  and one for dark, with white labels. Success and warning labels, and some
  light primary labels, are under 4.5:1 by design choice.
- Primary hover and press read `accent-hover` and `accent-active`. Filled
  controls draw the `accent-edge` and `status-dangerEdge` hairlines when a theme
  turns them on.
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
