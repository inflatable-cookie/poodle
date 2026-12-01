# Theming model study

Status: implemented. Adopted by the operator as the direction for Poodle's
themes; see [vision](../../vision.md#direction). The function is implemented in
core (`packages/core/src/theme-resolver.ts`) and headless
(`packages/contracts/headless/src/theme_resolver.rs`); see
[architecture 015](../../architecture/015-theme-resolution.md). The study record
below stays as the decision history.

A theme is six settings: scheme, base colour, base blend, accent colour,
accent blend and contrast. One pure function derives every colour role and
holds text contrast. Every named theme is a preset of those settings.

## What is here

- [model.md](model.md): the model after six rounds, with the rules for
  layers, fills, text, the accent and the status colours.
- [fidelity.md](fidelity.md): how close the Nord and Solarized presets come
  to their source palettes.
- `index.html`: a self-contained page that runs the function. Open it
  in a browser. It has the six controls, a preset row, a live contrast
  readout and a preview drawn in the quiet direction.
- `tools/`: the scripts that tested the prototype's function: the blend
  invariants, the random contrast sweep, the accent rules and the preset
  solver. They read `index.html` beside them and run under Node, for
  example `node tools/invariant.cjs`. `unchanged.cjs` compares against the
  round-five copy, which is not kept here, so it does not run in this
  repository. The study's screenshot scripts are not kept.

The figures in `model.md` come from result files in the study's scratch folder.
Those files are not kept; the figures are quoted in the text.

## Operator rulings on the model (2026-11-25)

- A named preset need not match its source palette exactly.
- At a blend of zero, a colour has no effect on any neutral.
- Even tint between light and dark is on.
- The accent fill stays as picked wherever its text can reach 7:1; only
  mid-tones move. A separate accent line colour serves thin marks.
- A fill gets a hairline edge only when it would vanish against its layer.
- Hover and pressed states darken the fill and keep text at 7:1 or more.
- The danger button follows the accent rule.
- The two blends are independent: each works alone, and at zero each
  removes its colour from the neutrals whatever the other is set to. The
  accent blend adds its tint to the base's, and the depth of the ground
  follows the larger blend.
- "No effect on a neutral" means no hue. A picked accent may still move a
  text lightness by one step to hold contrast.
- The danger button has its own edge role, shown only when the fill would
  vanish against a layer.

The 2026-11-30 ruling below replaces the accent-fill 7:1 rule and the danger
button rule.

One ruling is not in `index.html`: the danger fill takes no pull
toward the ground's tint, so that red stays red on yellow, green and brown
grounds. The prototype still applies the half pull that the other status
colours keep. The port into the packages implements the ruling.

## Rulings on the role mapping (Tom, 2026-11-29)

The role mapping study (poodle#228) asked how the resolver's roles feed the
`--poodle-color-*` names, which stay the public contract (ruled 2026-11-27).

- D1: light themes keep today's layer order. In light only,
  `background.canvas` takes the surface layer and `background.surface` the
  canvas layer.
- D2: `text.tertiary` is derived and fitted to 4.5:1 on the four layers.
- D3: `color.accent.on` is added for text on accent fills. `text.inverse`
  keeps its surface meaning, so it does not flip in Clay, Meadow or
  Solarized Light.
- D4: `border.default` equals `border.subtle`; the two tiers merge.
- D5: the unthemed `:root` is the Iceberg preset.
- `--poodle-contrast` stays as a user preference, unchanged (Tom, 2026-11-29,
  correcting the earlier removal): 1 is the full designed ramp, lower values
  flatten it and higher values strengthen it.
- The default is 0.75 (Tom, 2026-11-30, after seeing the resolved themes at
  0.5, 0.75 and 1). The earlier default, 0.5, was chosen on the former themes
  because full contrast looked too strong.

## Solid button fills (Tom, 2026-11-30)

Chosen by eye in a colour lab.

- The accent fill is the theme's picked accent, not darkened. Its label is
  white in light themes and dark ink in dark themes. `accent.text`,
  `accent.line` and the focus ring keep their fitted values.
- The solid status fills are fixed per scheme, with white labels:

  | Scheme | Success | Warning | Danger |
  | --- | --- | --- | --- |
  | Light | `#1fa74b` | `#fcae00` | `#e3000a` |
  | Dark | `#15a246` | `#f1a700` | `#e5000a` |

- Hover and press derive from each fill as the accent's do. Faded variants are
  unchanged.
- Labels under 4.5:1 are a named exception in `effigy tokens:contrast`
  (`RULED_LABELS`): light primaries other than Iceberg, and success and warning
  in every theme.

The resolver adds one rule the ruling does not cover: a custom accent that the
scheme's ink cannot reach 3:1 on takes the other ink. No built-in theme does.

D1–D5 and the `--poodle-contrast` default of `0.75` are implemented across the
token build, CSS, TypeScript and Rust literals for all 13 presets (including
`solarized-light`). The implemented mapping and built-in theme resolution are
in [architecture 015](../../architecture/015-theme-resolution.md#token-mapping).

## What the study did not verify

The Rust port has since landed (architecture 015). The study checked only
Chromium. Hover was checked
on a states sheet, not live. The tolerances (how far a fill may move, when
the edge appears) are judgement calls.
