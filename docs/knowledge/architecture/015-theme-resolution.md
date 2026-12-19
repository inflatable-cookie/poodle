# Theme resolution

Status: preview

`poodle-core` and `poodle-headless` resolve themes from six settings and an even-tint option. The
scheme is light or dark (default dark). Base and accent each take an sRGB
colour or `mono` (default `mono`) and an independent blend from 0 to 1
(defaults 0.25 and 0 respectively). Contrast (0.5 to 2, default 1) sets
layer spacing. Even tint is on by default and makes the same colour tint
both schemes more evenly. Invalid inputs are reported and numeric inputs are
clamped to their ranges.

The blends add tint symmetrically in OKLab. A blend of zero contributes no
hue, and the larger blend sets ground depth. The result has 54 8-bit RGBA
roles for layers, text, fills, selection, borders, accent, status, syntax,
scrim and shadow. The report records clamped inputs, fitted colours,
warnings and notes. The accent fill is the picked colour. The solid status
fills are fixed per scheme, with white labels; their foregrounds and tints
share the ground pull.

The resolver fits primary text to 7:1 on canvas, surface and raised, and
primary and secondary text to 4.5:1 on all layers and composited tints.
Accent line reaches 3:1 on every layer. The accent label is white in light
schemes and dark ink in dark ones, unless that ink is under 3:1 on a custom
accent. Solid labels are not fitted: see the ruled values in the study.
Hover and press darken a solid fill while its label keeps min(rest, 7:1), and
lighten it otherwise.
Checks use the emitted 8-bit colours. Near-white layer spacing can fall
below the study's 0.02 lightness target at lower contrast.

The [TypeScript resolver](../../../packages/core/src/theme-resolver.ts)
and [Rust mirror](../../../packages/contracts/headless/src/theme_resolver.rs)
are pure. The [token mapping](../../../packages/contracts/headless/src/theme_tokens.rs)
has a Rust mirror too. The 13 presets live in the token sources
([`theme-presets.json`](../../../packages/tokens/schema/theme-presets.json)),
and the token build generates core's `themePresets` from them. The same build
resolves them into every built-in theme's CSS, TypeScript and Rust literals.
On the web, the generated CSS also sets `color-scheme` from the preset on
each theme scope, with Iceberg's light scheme on the unthemed root. Native
controls and scrollbars follow the nearest theme scope. `applyCustomTheme`
sets an inline scheme on its target and restores the previous value on cleanup.

`effigy theme-resolver:vectors` generates the
[shared vectors](../../../packages/contracts/headless/vectors/theme-resolver.json)
from TypeScript. Both runtimes compare every role and the report against
those vectors. The same selector writes the
[token vectors](../../../packages/core/test/theme-tokens.vectors.json) that pin
each preset's mapping, and the
[custom token vectors](../../../packages/core/test/theme-tokens.custom.vectors.json)
that pin non-preset settings. Both runtimes compare token literals against
these files. See the
[theming model study](../research/theming-model/README.md) for derivations,
design trade-offs and the operator rulings.

## Token mapping

[`themeTokens(roles, scheme)`](../../../packages/core/src/theme-tokens.ts) maps
resolved roles to every semantic colour token as a hex literal. `themeCssProperties`
and `applyCustomTheme` apply the same mapping to `--poodle-color-*` properties
at run time. Each role feeds exactly one token:

| Role | Token under `color.` |
| --- | --- |
| `layer.canvas`, `layer.surface` | `background.canvas`, `background.surface`; swapped in light schemes |
| `layer.raised`, `layer.overlay` | `background.panel`, `background.elevated` |
| `scrim`, `shadow` | `background.overlay`, `shadow.ambient` |
| `text.primary`, `text.secondary`, `text.disabled` | Same names |
| `fill.*`, `select.*`, `syntax.*`, `border.subtle`, `border.strong` | Same names |
| `accent.fill`, `accent.fill-hover`, `accent.fill-active` | `accent.base`, `accent.hover`, `accent.active` |
| `accent.on`, `accent.text`, `accent.line`, `accent.edge` | Same names |
| `status.<name>.fg`, `status.<name>.bg` | `status.<name>`, `status.<name>Fill` |
| `status.<name>.solid`, `.solid-hover`, `.solid-active`, `.on` (success, warning, danger) | `status.<name>Solid`, `<name>SolidHover`, `<name>SolidActive`, `<name>On` |
| `status.danger.edge` | `status.dangerEdge` |

The other tokens are derived:

| Token under `color.` | Value |
| --- | --- |
| `text.tertiary` | Disabled text fitted to 4.5:1 on the four layers |
| `text.inverse` | The layer furthest from the ink: overlay in light, canvas in dark |
| `border.default` | `border.subtle` |
| `accent.focusRing` | The accent line |
| `icon.primary`, `icon.muted` | Primary and secondary text |
| `surface.hover` | Hover fill |
| `select.accentSubtle`, `accentStrong` | Accent selection at 14/18 and 22/18 of its alpha |
| `select.accentSurface`, `accentSurfaceHover` | The subtle and full selections over `background.surface` |
| `select.accentBorder`, `accentBorderStrong` | Accent text mixed 32% into the subtle border and 42% into the default border |

## Built-in themes

Since [v0.5.3](../../release-notes/0.5.3.md), built-in themes use resolved
presets. No theme colour is authored. The semantic token schema declares each
colour token, and the token build resolves a preset through `themeTokens` to give its
value. Each theme named in
[`themes.json`](../../../packages/tokens/schema/metadata/themes.json) paints
the preset of the same id (all 13 presets, including `solarized-light`), and
the unthemed `:root` paints Iceberg. The Rust typed constants are the same
Iceberg literals.

Every value is a hex literal, derived tokens included, because the native
providers cannot read `color-mix()`. So derived tokens do not follow a run-time
override of their source: overriding `--poodle-color-accent-base` does not move
`select.*` or `accent.focusRing`.

On the web the `--poodle-contrast` setting scales the neutral backgrounds and
borders of the emitted literals, and `1` paints them exactly. The default is
`0.75`; native providers apply the equivalent calculation. This preference is
separate from the resolver contrast input. Derived tokens that composite a
background or border, such as
`select.accentSurface`, stay at their full-contrast value.

A build test holds each theme literal to `themeTokens(resolve(preset))` in
CSS, TypeScript and Rust. `effigy tokens:contrast` gates the study's
minimum-contrast table at full contrast, checks that Chromium, Firefox and
WebKit paint the authored literals, and holds WCAG AA at the softer settings.
It also reads the solid Pill, Callout and RemediationBanner recipes from their
stylesheets and holds their text to 4.5:1 in every theme.

## Live previews (Svelte and React)

Choose **Live theme** from the preview's theme picker to edit the settings
or apply a resolver preset. The URL stores the settings, including even tint.
The style picker works independently. Choosing a built-in theme clears the
live settings and restores the generated CSS. The React preview mirrors the
Svelte one: the same core export, the same URL names and parsing (shared from
`packages/svelte/preview/src/live-theme.ts`), so one URL drives either preview.

The preview sets the
[mapped tokens](#token-mapping) on the document root, so the shell, portals and
the tab-list colour aliases resolve against the same colours. They are the
final layers and borders after the resolver applies contrast. The CSS contrast
setting applies only to built-in themes.

Component CSS still uses local mixes and literal effects, so the resolver's
contrast guarantees apply to its own roles. Primitive swatches such as the
keyboard's two fixed neutrals also stay fixed.
