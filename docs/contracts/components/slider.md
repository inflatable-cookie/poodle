# Slider

Status: approved contract — shared-family implementation queued


## 1. Purpose

- Component name: `Slider`
- Layer: `foundation`
- Summary: a single-value continuous or stepped range control whose default
  horizontal block capsule keeps its visible label fixed and its value
  end-anchored until the thumb would obscure it. Embedded composites can
  use the dense track-and-thumb presentation.
- In scope: current value, min/max bounds, step behavior, keyboard and pointer
  adjustment, value commit semantics, horizontal and vertical orientation,
  block and embedded variants, unipolar and bipolar fill geometry, stable
  visible label/value content, horizontal collision docking, vertical block presentation,
  and `ltr`/`rtl` direction
- Out of scope: dual-thumb range editing (see RangeSlider), knob/fader
  semantics, tick marks, PageUp/PageDown convergence,
  invalid/read-only/indeterminate states, a generic tooltip or public
  fit-metric API

### Slider-family implementation boundary

`Slider` and `RangeSlider` remain separate public components. They do not
inherit from one another and must not collapse into a scalar-or-pair union API.
Their private renderers share one family foundation for size and axis geometry,
capsule/track, fill segments, center markers, handles, text clipping, pointer
coordinates and layout-neutral effective targets. Slider keeps its one-value,
one-focus-stop machine; RangeSlider keeps its ordered pair and two focus stops.
A presentation repair to the shared foundation is therefore a family change,
not a component-local copy. Tom chose to keep Slider and RangeSlider as
separate public components on 2026-09-12 because their value models and focus
stops have different semantics.

## 2. Anatomy

Embedded variant (`variant="embedded"`):

```text
[Root .slider]  <div role="slider">
  └── [Track .slider__track]  <span>
        ├── [Fill .slider__fill]  <span>
        └── [Center .slider__center]  <span>
```

Block variant (`variant="block"`, the default; horizontal form shown):

```text
[Root .slider data-variant="block"]  <div>
  ├── [Capsule .slider__capsule]  <span>
  │     ├── [Selected .slider__fill]  <span>  (selected paint only)
  │     ├── [Remainder .slider__remainder]  <span>  (remainder paint only)
  │     ├── [Inline selected layer .slider__inline--selected]  <span>
  │     │     └── [Row .slider__inline-row]  (label at logical start, value normally at logical end;
  │     │       clipped to the selected span; selected text role)
  │     ├── [Inline remainder layer .slider__inline--remainder]  <span>
  │     │     └── [Row .slider__inline-row]  (same stable row, clipped to the remainder;
  │     │       remainder text role)
  │     └── [Hit .slider__hit]  (44×44 effective target; bounded inset marker line)
```

Vertical block keeps the label centered in the capsule's paint stack. Its
upright value sits in a dedicated row above the capsule.

The block family uses rounded-square corners and fixed split-colour text
inside the capsule so it stays readable as the fill and thumb move.

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | slider host with relative positioning | sizing, disabled opacity |
| Track | yes, embedded variant | full value range background bar | background, radius |
| Fill | yes | completed value span driven by CSS custom property; selected capsule in block | accent / selected fill, radius |
| Control | yes, embedded variant | adapter-owned value control overlaid on the track | thumb styling, focus ring, appearance reset |
| Capsule | yes, block variant | labelled rounded-square range surface | selected/remainder fill |
| Hit | yes, block variant | measurable 44×44 logical-pixel effective target around a bounded inset marker line | handle fill/border, focus |
| Inline layers | yes, block variant | clipped copies of one text layout above fill and thumb paint; pointer-inert | selected/remainder text |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `value` | `number` | `0` | no | current value |
| `min` | `number` | `0` | no | lower bound |
| `max` | `number` | `100` | no | upper bound |
| `step` | `number` | `1` | no | increment size |
| `variant` | `"block" \| "embedded"` | `"block"` | no | presentation variant. `block` is the ordinary rounded-square capsule; `embedded` is the dense track-and-thumb alternative for composites. The removed `standard`/`track` vocabulary has no alias |
| `direction` | `"ltr" \| "rtl"` | `"ltr"` | no | inline direction. Horizontal geometry mirrors in `rtl`; Left/Down still decrement and Right/Up still increment |
| `visibleLabel` | `string \| null` | `null` | no | visible label for the block variant. Empty text omits the item. Never derived from `ariaLabel` |
| `formatVisibleValue` | `((value: number) => string) \| undefined` | `undefined` | no | **Web targets only** — formats the visible value from the normalized, bounds-guarded, step-snapped number. The custom formatter takes precedence. The default rounds and zero-fills to the decimal precision implied by `min` and a finite positive `step`, normalizes negative zero at that precision, and never exposes binary floating-point debris. Native specs carry the resolved string, not the closure |
| `polarity` | `"unipolar" \| "bipolar"` | `"unipolar"` | no | fill from minimum or from the resolved center |
| `centerValue` | `number \| null` | `null` | no | bipolar fill anchor; defaults to zero when zero is inside the range, otherwise the midpoint |
| `law` | `AudioValueLaw` | `linear` | no | value mapping used by adapter-owned block and embedded controls |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | no | layout and interaction axis |
| `disabled` | `boolean` | `false` | no | disables interaction, applies disabled opacity |
| `ariaLabel` | `string \| null` | `null` | no | accessible name, independent of block `visibleLabel`; `visibleLabel` is never the accessible name |
| `valueText` | `string \| null` | `null` | no | human-readable value text for assistive technology (aria-valuetext) |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"control"` | no | semantic size offset from inherited presentation |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |

Tom chose the breaking `block`/`embedded` variant API and rejected aliases for
the removed `appearance`, `standard`, and `track` vocabulary on 2026-09-11.
Keeping one presentation switch avoids carrying overlapping public mode
systems before v1.0.

### Controlled And Uncontrolled

- bindable value plus callbacks: `value`, `onValueChange`, `onValueCommit`

### Bounds Guard

- When `max <= min`, the effective maximum widens to `min + 1` (`safeMax = max <= min ? min + 1 : max`). `safeMax` is used for `aria-valuemax`, `End` key navigation, value normalization/clamping, and percentage math, so a degenerate or inverted range never produces a divide-by-zero or negative span.

### CSS Custom Properties

| Var | Description |
|-----|-------------|
| `--poodle-slider-percent` | computed from `sliderVisualState` (`valueNorm * 100%`, using the bounds-guarded `safeMax` and configured `law`); drives fill width/height |

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | resting | thumb on track at current value position, fill shows completed range |
| focus | thumb receives focus-visible | focus ring shadow on thumb |
| active | thumb is being dragged or keyboard-adjusted | active interaction state |
| disabled | `disabled=true` | reduced opacity via disabled token |

### Component States

- current value state
- active drag/keyboard-adjustment state (native input handles this)

### Behavior Machine

Behavior classification: machine-backed (`sliderTransition` in
`@inflatable-cookie/poodle-core`)

Keyboard and pointer input stay adapter-owned. The machine owns value
normalization and the change/commit split. Both `block` and `embedded` web
variants and native runtimes convert pointer position into a normalized
coordinate interpreted by `sliderControlTransition`. Direction is applied by
the adapter before that coordinate reaches the machine; the machine stays
direction-agnostic.

Release, cancellation, lost capture, disablement, stale-pointer cleanup, and
teardown share one idempotent terminal on the control machine. The first
terminal emits one commit with the latest accepted value; later terminals are
inert. Cancellation does not roll back. Handled keyboard adjustments (`Arrow*`,
`Home`, `End`) dispatch `INPUT` followed immediately by `COMMIT` on keydown.

- Context: `value` (controllable), `min`, `max`, `step`, `disabled`
- Events: `INPUT { raw }` (native input), `COMMIT { raw }` (native change),
  `SET_VALUE` (programmatic)
- Normalization: exact or out-of-range bound input resolves directly to `min`
  or `safeMax`, so both endpoints remain reachable when `step` does not divide
  the range evenly. Values strictly inside the range snap to step from `min`
  (quantize `(raw - min) / step` to a step index), then clamp into
  `[min, safeMax]` where a degenerate range
  (`max <= min`) widens to `min + 1`; non-positive step passes values through
  unsnapped. The step-index tie law is portable: an index exactly halfway
  between two steps rounds toward positive infinity (JavaScript `Math.round`
  semantics). `poodle-headless` implements the identical law explicitly;
  Rust's `f64::round` (half away from zero) is not the law
- Transitions: `INPUT` sets normalized value, effect
  `emitValueChange(value)`; `COMMIT` sets normalized value, effect
  `emitValueCommit(value)`
- Machinery dependencies: none.

### Embedded Control Variant

`variant="embedded"` is the dense, thumb-light Slider used inside composite
controls. The adapter owns pointer capture and converts the pointer position to
a normalized axis coordinate. The framework-free core owns pointer begin,
move, and end state, law mapping, step constraint, live change, and commit.
Drawing consumes `SliderVisualState`; it never reads machine context.

### Block Variant

`variant="block"` is the default standalone control. It does not fork value
math, polarity, paging, or callback ordering. Both horizontal and vertical
orientations are required in Svelte, React, shared Rust composition, and GPUI.
Vertical implementations use native axis geometry and keep the numeric value
upright. The web label follows the axis of the capsule.

Visible content is a separate channel from accessibility copy:

- `visibleLabel` and `formatVisibleValue` never read `ariaLabel` or `valueText`
  and never write those fields.
- Block `visibleLabel` is not the accessible name. The control still needs
  `ariaLabel` or an external label.
- Formatter input is the normalized, bounds-guarded, step-snapped value.
- Default visible value text is rounded and zero-filled to the decimal precision
  implied by `min` and a finite positive `step`. Exact halfway values round
  away from zero, as in JavaScript's `toFixed`. The formatter normalizes negative
  zero at that precision and omits binary floating-point debris. A custom
  `formatVisibleValue` remains authoritative.
  Empty label or formatter output omits that assigned item.

The visible label is fixed and value-independent. Horizontally, it stays at
logical inline start. The numeric value normally stays at logical inline end.
When the thumb enters that reserved text box, web adapters dock the value 4px
before the thumb until the end anchor clears. Vertically, the value stays
centered above the capsule and the label stays centered inside it.
In-capsule text shares one placement across the selected and remainder
layers. Fill-boundary clipping changes only the foreground, and text paints
over the thumb.

Label fit uses the whole track:

```text
available = floor(text axis span - 2 * content inset)
coexist   iff available >= ceil(label advance) + ceil(value advance)
```

Equality fits. When the strings cannot coexist, the optional label yields.
The full numeric value remains at its assigned anchor. Content inset is an
internal metric.

Block value feedback is static under architecture 012. Add no motion role.

Every Slider control owns a measurable 44×44 logical-pixel effective target at
every size and density. The visible thumb may be smaller. The effective target
must not enlarge the root's layout box, create block-axis padding, or prevent a
block Slider from aligning with a same-size control. Proof covers both the hit
rectangle and the root/capsule layout geometry.

Forced-color roles for the block variant (the text layers carry the
selected/remainder text roles across the clip boundary):

| Role | Web system colors | Native role names |
|------|-------------------|-------------------|
| remainder fill/text | `Canvas` / `CanvasText` | canvas / canvas-text |
| selected fill/text | `Highlight` / `HighlightText` | selection / selection-text |
| handle fill/border | `ButtonFace` / `ButtonText` | control / control-border |
| focus | `Highlight` | focus-highlight |
| disabled text/border | `GrayText` | disabled-content |

Unipolar fill starts at zero clamped to the nearest range edge. This makes
positive-only ranges grow from the minimum and negative-only ranges grow from
the maximum. Bipolar fill starts at the resolved
`centerValue` and expands toward the current value. VisualState publishes
`valueNorm`, `centerNorm`, `fillStartNorm`, `fillSpanNorm`, and `fillTone`, so
renderers do not infer polarity, center geometry, or semantic color. A bipolar
value below center publishes `fillTone="negative"`; its default recipe uses the
negative status color. All other values publish `fillTone="positive"`.

## 5. Callbacks

| Callback | When It Fires | Payload | Notes |
|----------|---------------|---------|-------|
| `onValueChange` | value changes during pointer or keyboard interaction | `number` | fires on pointer down, pointer move, and handled keydown; payload preserves exact bounds (`min` / `safeMax`) and otherwise carries the clamped, step-snapped value, not the raw input value |
| `onValueCommit` | interaction finishes or a keyboard step completes | `number` | fires once on the first pointer terminal (pointer up, pointer cancel, lost pointer capture, disablement, or teardown) and synchronously after `onValueChange` on each handled keydown; payload follows the same bound-preserving normalization |

## 6. Accessibility

### Semantics

- Role: custom `role="slider"` focusable control in both `block` and `embedded`
  web variants; native controls expose the same role
- Every control exposes bounds, current value, optional value text,
  orientation, disabled state, and keyboard behavior on its focusable node
- `aria-label`: from `ariaLabel` prop. Block `visibleLabel` is never the
  accessible name; supply `ariaLabel` or an external label independently
- `aria-valuemin`: from `min` prop
- `aria-valuemax`: from the bounds-guarded `safeMax` (`max <= min ? min + 1 : max`)
- `aria-valuenow`: normalized value from `sliderVisualState` (clamped and step-snapped)
- `aria-valuetext`: from `valueText` prop when provided
- `aria-orientation`: from `orientation` prop (`"horizontal"` or `"vertical"`)
  on both `block` and `embedded` controls
- `aria-disabled`: `"true"` / `"false"` from `disabled` prop; `tabindex` is
  omitted when disabled (`0` when enabled)
- Labeling rules: every variant needs an associated visible label or
  programmatic `ariaLabel`; block `visibleLabel` does not satisfy that rule.

### Keyboard

| Key | Behavior |
|-----|----------|
| `Arrow Left/Down` | decrements value by `step` and emits `onValueChange` then `onValueCommit` |
| `Arrow Right/Up` | increments value by `step` and emits `onValueChange` then `onValueCommit` |
| `Home` | moves to `min` and emits `onValueChange` then `onValueCommit` |
| `End` | moves to `safeMax` (`max <= min ? min + 1 : max`) and emits `onValueChange` then `onValueCommit` |
| `Tab` | moves focus to or from the control (omitted from tab order when disabled) |

All four arrow keys retain the same value mapping in either orientation and
either `direction`: Left/Down decrement and Right/Up increment. Orientation
and direction change layout, pointer normalization, and accessibility
reporting; they do not change numeric key meaning. Disabled controls ignore
all pointer and keyboard input. `PageUp`/`PageDown` are out of scope and
ignored by the custom web control.

### Focus And Announcement

- focus entry: thumb is focusable via native range input; visible focus ring
  via box-shadow on the thumb pseudo-element
- focus exit: focus ring clears while current value remains visible in the fill
- live-region behavior: none; value changes are announced through native slider
  semantics and optional valueText
- GPUI-native accessibility mapping notes: GPUI must expose slider role,
  current value/min/max, value text, orientation, and keyboard adjustment
  semantics through native accessibility APIs

## 7. Layout

### Sizing

- horizontal: width is 100% of parent; cross-size follows the size table
- vertical embedded: cross-size follows the size table; min-height 10rem;
  height is 100%
- vertical block: width follows the block capsule cross-size ladder;
  min-height 10rem; height is parent-owned
- track thickness follows the size axis: 0.1875rem (`xs`), 0.25rem (`sm`),
  0.375rem (`md`), 0.5rem (`lg`), and 0.625rem (`xl`)
- thumb diameter follows the size table (`1rem` at `md`)
- slider length is parent-owned
- embedded variant is valid inside dense grids; its parent owns both axis
  lengths and the root remains the complete hit target

### Composition

- parent expectations: forms, inspectors, settings, value controls, Field
  wrappers
- child expectations: none
- resizing rules: orientation changes axis without changing value semantics;
  vertical orientation uses CSS transform rotate(-90deg) on the native input

## 8. Token Usage — Exact Values

### Recipe hooks

- `--poodle-recipe-slider-track-fill`
- `--poodle-recipe-slider-fill-fill`
- `--poodle-recipe-slider-fill-negative`
- `--poodle-recipe-slider-track-border`
- `--poodle-recipe-slider-center-fill`
- `--poodle-recipe-slider-control-fill`
- `--poodle-recipe-slider-control-thumb-fill`
- `--poodle-recipe-slider-control-shadow`
- `--poodle-recipe-slider-focus-ring`
- `--poodle-recipe-slider-focus-control-shadow`
- `--poodle-recipe-slider-block-selected-fill`
- `--poodle-recipe-slider-block-selected-text`
- `--poodle-recipe-slider-block-remainder-fill`
- `--poodle-recipe-slider-block-remainder-text`
- `--poodle-recipe-slider-block-handle-fill`
- `--poodle-recipe-slider-block-handle-border`
- `--poodle-recipe-slider-block-focus-ring`

There is no public fallback-text recipe hook. The vertical value row uses the
block remainder text role.

### Root `.slider`

| Property | Value |
|----------|-------|
| `position` | `relative` |
| `display` | `inline-flex` |
| `align-items` | `center` |
| `width` | `100%` |
| `min-height` | `var(--poodle-slider-control-min-height)` (`1.5rem` at `md`) |

### Root vertical `[data-orientation="vertical"]`

| Property | Value |
|----------|-------|
| `width` | `var(--poodle-slider-control-min-height)` |
| `min-width` | `var(--poodle-slider-control-min-height)` |
| `min-height` | `10rem` |
| `height` | `100%` |
| `justify-content` | `center` |

### Root disabled `[data-disabled="true"]`

| Property | Value |
|----------|-------|
| `opacity` | `var(--poodle-state-opacity-disabled)` |

### Track `.slider__track`

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `inset` | `50% 0 0` |
| `height` | `var(--poodle-slider-track-thickness)` (`0.375rem` at `md`) |
| `transform` | `translateY(-50%)` |
| `border-radius` | `999px` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-surface) 88%, transparent)` |

### Track vertical `[data-orientation="vertical"] .slider__track`

| Property | Value |
|----------|-------|
| `inset` | `0 auto 0 50%` |
| `width` | `var(--poodle-slider-track-thickness)` (`0.375rem` at `md`) |
| `height` | `100%` |
| `transform` | `translateX(-50%)` |

### Fill `.slider__fill`

| Property | Value |
|----------|-------|
| `display` | `block` |
| `width` | `var(--poodle-slider-percent)` |
| `height` | `100%` |
| `border-radius` | `inherit` |
| `background` | `var(--poodle-color-accent-line)` |

### Negative bipolar fill `[data-polarity="bipolar"][data-fill-tone="negative"] .slider__fill`

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-slider-fill-negative, var(--poodle-color-status-danger))` |

### Fill vertical `[data-orientation="vertical"] .slider__fill`

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `bottom` | `0` |
| `width` | `100%` |
| `height` | `var(--poodle-slider-percent)` |

### Control `.slider__control`

| Property | Value |
|----------|-------|
| `position` | `relative` |
| `z-index` | `1` |
| `width` | `100%` |
| `margin` | `0` |
| `background` | `transparent` |
| `appearance` | `none` |
| `-webkit-appearance` | `none` |

### Control vertical `[data-orientation="vertical"] .slider__control`

| Property | Value |
|----------|-------|
| `width` | `10rem` |
| `transform` | `rotate(-90deg)` |

### Control focus-visible `.slider__control:focus-visible`

| Property | Value |
|----------|-------|
| `outline` | `none` |

### Thumb `::-webkit-slider-thumb`

| Property | Value |
|----------|-------|
| `width` | `1rem` |
| `height` | `1rem` |
| `margin-top` | `-0.3125rem` |
| `border` | `0.0625rem solid var(--poodle-color-border-default)` |
| `border-radius` | `999px` |
| `background` | `var(--poodle-color-background-elevated)` |
| `box-shadow` | `0 0.125rem 0.5rem color-mix(in srgb, black 18%, transparent)` |
| `appearance` | `none` |
| `-webkit-appearance` | `none` |

### Thumb `::-moz-range-thumb`

| Property | Value |
|----------|-------|
| `width` | `1rem` |
| `height` | `1rem` |
| `border` | `0.0625rem solid var(--poodle-color-border-default)` |
| `border-radius` | `999px` |
| `background` | `var(--poodle-color-background-elevated)` |
| `box-shadow` | `0 0.125rem 0.5rem color-mix(in srgb, black 18%, transparent)` |
| `appearance` | `none` |

### Thumb focus `:focus-visible::-webkit-slider-thumb`

| Property | Value |
|----------|-------|
| `box-shadow` | `0 0 0 0.1875rem color-mix(in srgb, var(--poodle-color-accent-focusRing) 32%, transparent), 0 0.125rem 0.5rem color-mix(in srgb, black 18%, transparent)` |

### Thumb focus `:focus-visible::-moz-range-thumb`

| Property | Value |
|----------|-------|
| `box-shadow` | `0 0 0 0.1875rem color-mix(in srgb, var(--poodle-color-accent-focusRing) 32%, transparent), 0 0.125rem 0.5rem color-mix(in srgb, black 18%, transparent)` |

### Track pseudo `::-webkit-slider-runnable-track`

| Property | Value |
|----------|-------|
| `height` | `var(--poodle-slider-track-thickness)` |
| `background` | `transparent` |

### Track pseudo `::-moz-range-track`

| Property | Value |
|----------|-------|
| `height` | `var(--poodle-slider-track-thickness)` |
| `background` | `transparent` |

### Size adjustments

| Size | min-height | track thickness | thumb diameter |
|------|------------|-----------------|----------------|
| `xs` | `1.25rem` | `0.1875rem` | `0.75rem` |
| `sm` | `1.375rem` | `0.25rem` | `0.875rem` |
| `md` | `1.5rem` | `0.375rem` | `1rem` |
| `lg` | `1.625rem` | `0.5rem` | `1.125rem` |
| `xl` | `1.75rem` | `0.625rem` | `1.25rem` |

The WebKit thumb margin is derived from the size metrics as
`(thumb diameter - track thickness) / -2`, keeping the thumb centered on the
track at every size.

### Block variant metrics

Block capsule cross-size follows the shared control-height size ladder. The
capsule corner radius resolves the rounded-square control radius
(`--poodle-radius-control` / `radius.control`), not the pill. The visible
block handle is a bounded inset marker line: on the block axis it is
`0.25rem` thick, spans the capsule cross-size minus `0.5rem`, and is clamped
inside the capsule at every value. The effective hit target is 44×44 logical
pixels at every size and density and is not a public metric.

| Size | capsule height | marker length |
|------|--------------------|---------------|
| `xs` | `1.5rem` | `1rem` |
| `sm` | `1.75rem` | `1.25rem` |
| `md` | `2.25rem` | `1.75rem` |
| `lg` | `2.75rem` | `2.25rem` |
| `xl` | `3.25rem` | `2.75rem` |

Content inset used by the fit law is an internal `0.5rem` on each inline edge
of an assigned region. Do not expose it.

### Density And Vertical Padding

- Density must not alter the slider's block-axis padding, measured cross-size,
  or thumb position. Those are size-axis properties. The effective hit target
  may overflow without participating in layout.

### Root block `[data-variant="block"]`

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `flex-direction` | `column` |
| `width` | `100%` |
| `height` | shared control height (`2.25rem` at `md`) |
| `dir` | from `direction` |

Block remainder fill uses `--poodle-recipe-slider-block-remainder-fill` falling back to a surface mix. Selected fill uses `--poodle-recipe-slider-block-selected-fill` falling back to accent. The two inline text layers use the selected/remainder text hooks, crossed at the fill boundary by clipping. The visible handle uses the handle fill/border hooks. The capsule corner radius is `--poodle-radius-control`.

The block handle is a clamped inset line. Its centre resolves
`clamp(offset, value - offset, 100% - offset)` for the default fill tone and
`clamp(offset, value + offset, 100% - offset)` for a negative bipolar tone,
where `offset` is the `0.25rem` marker inset plus half the `0.25rem` marker
thickness. The clamp keeps the line inside the capsule at both extrema; the
44×44 hit target follows the same clamped centre and never participates in
layout.

## 9. Svelte Notes

- Both `block` and `embedded` variants render a custom `<div role="slider">`
  root with pointer capture (`onpointerdown`/`onpointermove`/`onpointerup`/
  `onpointercancel`/`onlostpointercapture`) and `onkeydown`
- CSS custom properties (`--poodle-slider-percent`, `--poodle-slider-fill-start`,
  `--poodle-slider-fill-span`, `--poodle-slider-center`) are derived from
  `sliderVisualState` (using `safeMax` and `law`) and set inline on the root
- Pointer drags emit `onValueChange` on `POINTER_BEGIN` / `POINTER_MOVE` and a
  single `onValueCommit` on the first terminal (`POINTER_END` from pointer up,
  cancel, lost capture, disablement, or unmount); handled keyboard events emit
  `onValueChange` followed immediately by `onValueCommit`
- `aria-valuemin={min}`, `aria-valuemax={safeMax}`, `aria-valuenow={visualState.value}`,
  `aria-orientation={orientation}`, and `aria-disabled={disabled}` are set on
  the root in both variants; `tabindex` is `0` when enabled and omitted when disabled
- `data-orientation`, `data-disabled`, `data-size`, `data-density`,
  `data-variant`, and `data-direction` attributes on root drive layout and
  state styling
- `data-density` — resolved density value (`compact`, `default`, or `comfortable`)
- Block variant sets `dir` from `direction` and uses logical inline
  geometry. The stable text row paints through two layers clipped at the fill
  boundary (`clip-path` inset), mirrored under `[data-direction="rtl"]`.
- Vertical block lays out the capsule and fill along the vertical axis. The
  label is centered inside the capsule and rotated 90° to follow its axis.
  The numeric value stays upright in a row above the capsule.

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::primitives::slider`
- GPUI implementation must intentionally expose control focus, keyboard
  adjustments (all arrows, Home, End), and current value semantics through
  the shared node accessibility intent
- slider role, value/min/max, and value text must be carried by the shared
  node accessibility intent; native assistive-technology projection remains a
  separately measured backend evidence level
- orientation must affect layout, pointer normalization, and accessibility
  reporting; arrow-value mapping stays fixed across orientations and directions
- pointer/gesture drag behavior is platform-specific but must produce the same
  value snapping and commit semantics
- vertical orientation must be implemented natively rather than via CSS rotation
- native specs carry resolved `visible_label` and `visible_value_text`
  strings, never formatter closures
- the split-colour inline paint is expressed with the shared node substrate:
  two absolutely positioned per-region clip containers
  (`LayoutOverflow::Hidden`) over one full-capsule text layout each, built from
  the block-layout axis span the host supplies. No fallback is permitted
- the block handle is one shared composition (`slider_block::visible_thumb`)
  used by Slider and RangeSlider alike. The current GPUI realization is the
  shared circular thumb; aligning it to the web bounded inset marker line is a
  documented pre-v1 divergence tracked in the Known Deltas table
- GPUI block metadata and hit bounds are not mounted assistive-technology proof

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] value/min/max/step semantics match
- [ ] keyboard adjustment semantics match (arrows, Home, End)
- [ ] onValueChange fires during interaction, onValueCommit fires on release
- [ ] slider accessibility exposure matches (role, value, min, max, valuetext)
- [ ] orientation affects layout, pointer axis, and accessibility reporting
- [ ] disabled behavior matches

### Tier 2: Visual Parity

- [ ] all five sizes visually match (height, padding, font-size per size table)
- [ ] track thickness follows the `xs`–`xl` size table and border-radius
  remains 999px
- [ ] thumb diameter follows the `xs`–`xl` size table
- [ ] thumb border, background (elevated), and box-shadow match
- [ ] embedded fill uses accent-line, block fill accent-base; the block fill carries the `accent-edge` inset hairline
- [ ] track background uses semi-transparent surface color-mix
- [ ] focus ring uses compound box-shadow with focusRing 32% opacity
- [ ] disabled opacity uses state-opacity-disabled
- [ ] vertical layout dimensions match (1.5rem width, 10rem min-height)

### Tier 3: Implementation Freedom

- [ ] native range input vs GPUI custom control internals
- [ ] CSS rotation for vertical vs native vertical implementation
- [ ] webkit/moz thumb pseudo-elements are Svelte-specific
- [ ] pointer/gesture drag feel is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| pointer drag feel may differ slightly | input-engine internals are runtime-specific | allowed | keep keyboard and value semantics strict |
| vertical via CSS rotation vs native | Svelte uses rotate(-90deg); GPUI implements natively | allowed | same visual and interaction result required |
| webkit/moz thumb pseudo-elements | browser-specific CSS selectors | allowed | GPUI renders thumb directly |
| color-mix formulas | GPUI must achieve same visual result by any means | allowed | verify visual parity |
| Page Up/Down increment amount | native range inputs keep browser-owned paging behavior | allowed | strict parity covers arrows, Home, and End |
| horizontal block numeric collision docking | web prevents marker occlusion; GPUI still uses the fixed end anchor | provisional operator-approved UX | mirror docking in GPUI before visual-parity closure |
| block handle realization | web paints the bounded inset marker line; GPUI paints the shared circular thumb for both families | documented pre-v1 divergence | align GPUI to the inset marker line before visual-parity closure |

## 13. Specimen Definitions

All preview apps must render the following specimens identically.

### Default

One basic slider:

| Label | Min | Max | Value | Step |
|-------|-----|-----|-------|------|
| Volume | 0 | 100 | 65 | 1 |

### With step

One slider with explicit step:

| Label | Min | Max | Value | Step |
|-------|-----|-----|-------|------|
| Opacity | 0 | 100 | 100 | 10 |

### Disabled

One disabled slider:

| Label | Min | Max | Value | Props |
|-------|-----|-----|-------|-------|
| Disabled | 0 | 100 | 40 | `disabled: true` |

### Block variant

Render horizontal and vertical block sliders with explicit visible labels.
Include unipolar and bipolar controls and values that cross the center.

| Label | Min | Max | Value | Props |
|-------|-----|-----|-------|-------|
| Blur | 0 | 100 | 67 | `visibleLabel: "Blur"` |
| Balance | -1 | 1 | -0.35 | `polarity: "bipolar"`, `centerValue: 0`, `visibleLabel: "Balance"` |
| Vertical gain | 0 | 100 | 67 | `orientation: "vertical"`, `visibleLabel: "Gain"` |

### Embedded controls

One unipolar `0..1` control and one bipolar `-1..1` control. Both use
`variant="embedded"`, expose size and density axes, and render only from
`SliderVisualState`.

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: settings, inspectors, value controls, Field-wrapped
  form inputs
- future follow-up: coordinate with `RangeSlider` for dual-thumb variant;
  consider value-label wrapper once forms/composites deepen
