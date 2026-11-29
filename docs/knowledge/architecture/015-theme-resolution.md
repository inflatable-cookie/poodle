# Theme resolution

Status: preview

`poodle-core` and `poodle-headless` resolve themes from six settings. The
scheme is light or dark. Base and accent each take an sRGB colour or
`mono` and an independent blend from 0 to 1. Contrast (0.5 to 2) sets
layer spacing. Even tint is on by default and makes the same colour tint
both schemes more evenly.

The blends add tint symmetrically in OKLab. A blend of zero contributes no
hue, and the larger blend sets ground depth. The result has 44 8-bit RGBA
roles for layers, text, fills, selection, borders, accent, status, syntax,
scrim and shadow. The report records clamped inputs, fitted colours,
warnings and notes. The danger fill uses its own hue anchor, and the
danger foreground and tint share the ground pull used by other statuses.

The resolver fits primary text to 7:1 on canvas, surface and raised, and
primary and secondary text to 4.5:1 on all layers and composited tints.
Accent line reaches 3:1 on every layer. Text on accent fills reaches
4.5:1 in every state and aims for 7:1 within the fill's movement limit.
Checks use the emitted 8-bit colours. Near-white layer spacing can fall
below the study's 0.02 lightness target at lower contrast.

The [TypeScript resolver](../../../packages/core/src/theme-resolver.ts)
and [Rust mirror](../../../packages/contracts/headless/src/theme_resolver.rs)
are pure. The 13 presets live in the token sources
([`theme-presets.json`](../../../packages/tokens/schema/theme-presets.json)),
and the token build generates core's `themePresets` from them. Built-in theme
CSS and Rust literals still come from the authored theme modes.

`effigy theme-resolver:vectors` generates the
[shared vectors](../../../packages/contracts/headless/vectors/theme-resolver.json)
from TypeScript. Both runtimes compare every role and the report against
those vectors. The same selector writes the
[token vectors](../../../packages/core/test/theme-tokens.vectors.json) that pin
each preset's mapping. See the
[theming model study](../research/theming-model/README.md) for derivations,
design trade-offs and the operator rulings.

## Token mapping

[`themeTokens(roles, scheme)`](../../../packages/core/src/theme-tokens.ts) maps
resolved roles to every semantic colour token as a hex literal. Each role feeds
exactly one token:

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
| `status.danger.solid`, `.on`, `.edge` | `status.dangerSolid`, `dangerOn`, `dangerEdge` |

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

## Built-in themes today

Every theme mode declares the new tokens at current paint. No component reads
them yet.

| Token under `color.` | Paints |
| --- | --- |
| `accent.text`, `accent.line` | `accent.base` |
| `accent.on`, `status.dangerOn` | `text.inverse` |
| `status.dangerSolid` | `status.danger` |
| `status.<name>Fill` | `status.<name>` at 10% alpha |
| `text.disabled` | `text.tertiary` |
| `accent.active` | `accent.base` mixed 88% into black |
| `accent.edge`, `status.dangerEdge` | Transparent |
| `shadow.ambient` | The small elevation shadow colour |

A theme that sets the source colour declares the copy as a literal. A theme
that inherits the source declares a `var()` or `color-mix()` of it, as
`select.*` does, so a nested theme paints what its scope paints today. GPUI
cannot parse those expressions and falls back to the baseline constant, which
matches because that theme inherits the same source. Overriding a literal
source such as `--poodle-color-accent-base` at run time does not move its copy.
`accent.focusRing` keeps its authored value.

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
final layers and borders after the resolver applies contrast. The old CSS
contrast anchor applies only to built-in themes.

Existing component CSS still uses local mixes and literal effects, shares
colours between some fills and thin marks, and paints text on accent fills with
`text.inverse`. The preview leaves those rules in place, so the resolver's
contrast guarantees apply to its own roles. Primitive swatches such as the
keyboard's two fixed neutrals also stay fixed. CSS references with no generated
declaration, such as `--poodle-color-text-muted`, keep their existing fallback
behaviour.
