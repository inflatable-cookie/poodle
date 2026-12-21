---
name: Poodle
description: A quiet, precise, adaptable design system for professional web and native tools.
colors:
  iceberg-canvas: "#e7eef5"
  iceberg-surface: "#dce6f1"
  iceberg-panel: "#f2f6fa"
  iceberg-elevated: "#fdfdfe"
  ink-primary: "#1d1f21"
  ink-secondary: "#56595d"
  fill-rest: "#1316190b"
  fill-hover: "#13161912"
  fill-selected: "#1316191a"
  fill-unselected: "#1d1f2124"
  accent: "#1668d6"
  accent-on: "#ffffff"
  success: "#006c35"
  warning: "#7c5600"
  danger: "#a43734"
  eclipse-text: "#edeff0"
  eclipse-accent: "#f0b24d"
typography:
  heading:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: "1.25rem"
  body:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: "1.375rem"
  label:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  caption:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.125rem"
rounded:
  none: "0rem"
  small: "0.1875rem"
  control: "0.375rem"
  surface: "0.625rem"
  pill: "999rem"
spacing:
  "0": "0rem"
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.25rem"
  "6": "1.5rem"
  "8": "2rem"
  "10": "2.5rem"
  "12": "3rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-on}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 0.75rem"
    height: "2.25rem"
  button-secondary:
    backgroundColor: "{colors.fill-rest}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 0.75rem"
    height: "2.25rem"
  text-input:
    backgroundColor: "{colors.fill-rest}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.control}"
    padding: "0.5rem 0.75rem"
    height: "2.25rem"
  card:
    backgroundColor: "{colors.iceberg-panel}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.surface}"
    padding: "1rem"
  card-selected:
    backgroundColor: "{colors.fill-selected}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.surface}"
    padding: "1rem"
  checkbox-unticked:
    backgroundColor: "{colors.fill-unselected}"
    rounded: "0.3125rem"
    size: "1.125rem"
  empty-state:
    backgroundColor: "{colors.iceberg-panel}"
    textColor: "{colors.ink-secondary}"
    rounded: "0.5rem"
    padding: "1.125rem 1rem"
---

# Design System: Poodle

## Overview

**Creative North Star: "The Quiet Workbench"**

Poodle is a calm tool for sustained work: dense enough for real tasks, quiet
enough that nothing competes for attention. The look is sleek and simple, with
subtle fills, few borders, little labelling and little accent. Space and fill
separate things before lines do.

The look ships as the `default` rendering style: a set of token modes plus
three treatment switches (control fill, surface separation, selected state).
Colour theme is a separate axis; see
[vision](../../docs/knowledge/vision.md#direction). This file follows the
shipped CSS in `src/styles`, the generated tokens in `src/tokens/generated` and
the [approved captures](../../docs/evidence/visual/sweep-group-1/README.md)
(`sweep-group-1` to `sweep-group-4`).

**Key Characteristics:**

- One mark per state.
- Neutral by default; colour means status or an app's own choice.
- Equivalent intent across Svelte, React and GPUI. Svelte is the parity
  authority.

## Colors

Poodle has 13 theme presets, four light and nine dark. A theme is a few
settings, not an authored palette;
[theme resolution](../../docs/knowledge/architecture/015-theme-resolution.md)
derives every role. Iceberg is the unthemed root, and Eclipse is a dark preset.
The values above are base values at contrast 1; CSS falls back to 0.75, which
moves layers around the canvas.

- **Layers:** canvas, surface, panel and elevated, in rising order. Panel is
  the default Card and EmptyState fill. Floating surfaces and elevated Cards
  use elevated. Ink is primary for content and secondary for supporting text
  and neutral icons.
- **Neutral fills:** one translucent ramp of primary ink over any layer. Rest
  is the flat fill of secondary Buttons and inputs. Hover is one step up.
  Selected is the one neutral fill for pressed and selected states, and the
  pressed-down active fill is the same value. Unselected is primary ink at 14%,
  for unticked and off controls.
- **Accent:** the primary action, keyboard focus and on states (a ticked
  Checkbox, an on Switch, a selected Radio). It also tints the pending state
  and ListCard's highlighted state.
- **Status:** success, warning, danger and info show status only, as a tinted
  fill with a coloured icon or label, or a solid fill on a primary tone action.

**The Status Or Chosen Rule.** Colour means status, or a colour the app chose
(`accentColor`, a custom Pill accent, custom Switch colours). Icons are
neutral, with no tinted circle or tile behind them. If a coloured element is
neither, remove the colour.

**The Semantic Color Rule.** Components read roles. They never hard-code a
theme's hue, and no component rule selects on a theme.

## Typography

The sans stack is the system UI font and the mono stack is the system
monospace. An app sets its own with `--poodle-font-sans` and
`--poodle-font-mono`; the preview apps bundle Inter.

- **Page title** (600, 1.875rem, 2.25rem), **section title** (600, 1.1875rem,
  1.5rem) and **card title** (600, 0.9375rem, 1.25rem): headers.
- **Body** (400, 0.9375rem, 1.375rem) and **secondary** (400, 0.8125rem,
  1.125rem): copy.
- **Label** (500, 0.9375rem, 1.25rem at `md`): controls and navigation, scaled
  by control size. **Group label** (600, 0.8125rem, secondary ink): section
  markers.
- **Caption** (500, 0.75rem, 1rem): metadata and counts. **Code** (400,
  0.8125rem, 1.125rem): source text and machine values.

**The Sentence Case Rule.** Labels, titles, table headers and group labels use
sentence case with no letter spacing. Only codes keep capitals: key caps,
language tags, file-type badges, ListCard's corner sash and Pill's badge
appearance.

**The Mono Has Meaning Rule.** Mono is for code and machine data. It never
makes ordinary UI feel technical.

## Layout

The base step is 0.25rem. At default density, panels pad 1rem inline and
0.75rem block, and controls pad 0.75rem inline and 0.5rem block. Compact
density trims both. A `md` control is 2.25rem tall. Responsive behaviour
reflows regions in task order.

**The Two-Axis Rule.** Density (`compact`, `default`, `comfortable`) controls
space; control size (`xs` to `xl`) controls footprint and type. Never merge
them.

## Elevation & Depth

Separation comes from space and fill first: a different layer fill and a gap,
not a line. Shadows explain stacking. In the default style, menus, popovers,
dialogs, drawers, tooltips and toasts take the elevated fill and no shadow,
and modal dialogs sit over a scrim. Shadows are rare:

- **Elevated Card:** a soft two-layer shadow (1px and 6px offsets at 8% and 10%
  black) with no edge.
- **Overlay:** `0 0.75rem 2rem` at 16%, for the date and time pickers, the
  IconButton tooltip and LogList's scroll-to-latest button.
- The Switch thumb keeps a small shadow.

**The Structural Elevation Rule.** Add a shadow only to show stacking or
response, never to make a flat layout look designed.

## Shapes

Corners are gently squared: 0.375rem for controls, 0.625rem for surfaces and
0.1875rem for compact internal parts. Nested media uses the surface radius
minus 0.1875rem. Pills are for badges, tags and binary capsules.

Lines are rare and carry meaning: an outlined Card edge, the underline under
the current tab, a quote line, a table's row rules. Focus is a 0.125rem accent
ring with a 0.125rem offset.

**The No Side Bar Rule.** A coloured bar down one edge of a rounded box (a
card, row or toast) is out. Show the state with a fill, an edge or an icon.
Straight rules on square boxes stay, such as underline tabs and quote lines.

## Components

**The One Mark Rule.** A state is shown by one of a fill, an edge or an icon,
never two together. Where two states combine, each keeps its own mark.

### Buttons

- **Flat.** Secondary is the neutral rest fill with no border or shadow. Ghost
  is transparent at rest. Primary is the accent fill with inverse text, with no
  highlight or shadow because its edge is transparent.
- **Tones.** Danger, success and warning tint the secondary fill with the
  status colour. Primary tones use the solid status fill.
- **States.** Hover steps the fill up. Active steps up again and moves 0.5px.
  A pressed toggle takes the neutral selected fill with primary text, except on
  primary. Disabled is 48% opacity.
- `IconButton` defaults to ghost. `SplitButton` keeps its divider.

### Pills

- **Tint** is the status colour at 14% over the surface. **Solid** is a
  stronger 34% tint, and **badge** is an 18% tint with no backing. All three
  are borderless. **Subtle** (half the tint) and **muted** (no fill) keep a
  status-tinted outline. Only **badge** is in capitals.

### Cards

Each variant differs by one cue. Hover changes the fill only, between rest and
selected.

- **Default:** panel fill, no edge, no shadow.
- **Outlined:** transparent fill and a 16% primary-ink edge. Hover adds 5%
  primary ink.
- **Elevated:** elevated fill and a soft shadow, no edge. Hover is deliberately
  subtle in dark themes, most of all Hornet at full contrast.
- **Selected:** the neutral selected fill. The footer divider is transparent by
  default.
- **ListCard** has three states, each with one mark. Active is the neutral fill
  with a semibold title. Selected is one neutral edge in secondary ink, with
  the fill unchanged. Highlighted is a 10% accent tint (or `accentColor`). Its
  leading icon is neutral, with no circle, unless the app sets `accentColor`.

### Inputs and selection controls

- **Inputs** rest on the neutral fill with no border. Focus is an accent border
  and a 28% ring. Invalid is a danger border, valid a success border and
  pending an accent line.
- **Unticked and off:** an unticked Checkbox, an off Switch track and an
  unselected Radio, RadioGroup or CardRadioGroup indicator share one neutral
  fill, primary ink at 14%, with no outline. This is below 3:1 against the
  page. Tom chose it by eye over an outline and over stronger fills (operator
  ruling 2026-12-21, in [vision](../../docs/knowledge/vision.md#direction)), so
  it is not gated as a mark.
- **Ticked and on** controls take the accent fill. The on Switch is a solid
  track with a thumb inset 2px at every size. A selected Radio is a solid disc
  with a readable dot.

### Navigation and tabs

- **SidebarNav:** quiet transparent rows in secondary ink. The current item is
  the neutral selected fill plus semibold text, with no bar and no ring. A
  transparent 3px left border keeps row height and text position fixed. Group
  labels are sentence case with no letter spacing.
- **Tabs:** the selected item gets one mark. By default it is a neutral fill.
  With `activeEdge="underline"` the underline replaces the fill. `outline` and
  `solid` are opt-in. `ToggleGroup` options rest flat and take the neutral fill
  when selected.

### Lists and tables

- **Lists of rows** have no divider lines by default: ListCard, ListContainer,
  LogList and HistoryCenter. Gaps and fill carry the grouping. A SidebarNav
  group draws a rule only when marked separated.
- **Table** keeps a row rule at 72% of the subtle border, with none after the
  last row. Its header is a slightly deeper fill in secondary ink.
- **DataTable** keeps full-strength row rules, a rule below the toolbar and a
  rule above the footer. Hover uses the neutral hover fill and a selected row
  the neutral selected fill. Zebra stripes are opt-in.

### Notices and empty states

- **Callout and RemediationBanner:** a 10% status tint over panel, no border,
  and a status-coloured icon with no circle. Neutral uses secondary ink.
- **Toast:** the elevated fill, no edge and one status-coloured icon. It has no
  side bar.
- **EmptyState** keeps one neutral panel fill, with no border, dashed line or
  tint. The fill keeps it defined in a grid of cards.

## Do's and Don'ts

### Do:

- **Do** show each state with one mark: a fill, an edge or an icon.
- **Do** separate with space and fill before lines, and lines before shadow.
- **Do** keep icons neutral and capitals for codes only.
- **Do** follow the [component contracts](../../docs/contracts/README.md) so
  Svelte, React and native stay aligned.

### Don't:

- **Don't** put a coloured bar down one edge of a rounded box.
- **Don't** show one state with two marks, or add tinted circles or tiles
  behind icons.
- **Don't** add dividers to a list of rows by default.
- **Don't** use mono, uppercase, letter spacing, shadow or motion as
  decoration, or hard-code one theme's colours in a component.
