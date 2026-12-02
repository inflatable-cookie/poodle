# Range Slider

Status: approved contract


## 1. Purpose

- Component name: `RangeSlider`
- Layer: `foundation`
- Summary: a dual-thumb range control whose default rounded-square block keeps
  lower/upper values and its label fixed while selected paint crosses them; a
  dense track-and-thumb presentation remains for embedded composite use
- In scope: lower/upper value pair, min/max bounds, stepped adjustment,
  separate thumb focus, horizontal and vertical orientation, value commit
  semantics, block and embedded variants, unipolar and bipolar reference
  geometry, fixed visible label/endpoint content, horizontal and vertical block
  presentation, and `ltr`/`rtl` direction
- Out of scope: histogram overlays, arbitrary multi-thumb editing beyond two
  thumbs, single-value selection (see Slider), PageUp/PageDown convergence,
  invalid/read-only/indeterminate states, a generic tooltip or public
  fit-metric API

### Slider-family implementation boundary

`RangeSlider` extends the Slider family through composition, not public
inheritance. It keeps its tuple value, active-thumb selection, non-crossing
bounds, group semantics and two independently named slider focus stops. Its
private renderer composes the same size/axis, capsule/track, fill, center,
handle, text-clipping, pointer-coordinate and effective-target foundation as
`Slider`, rendering the shared handle primitive twice. Only genuine two-thumb
modifiers may remain RangeSlider-specific.

## 2. Anatomy

Embedded variant (`variant="embedded"`):

```text
[Root .range-slider]  <div role="group">
  ├── [Track .range-slider__track]  <span>
  │     ├── [Negative Fill .range-slider__fill--negative]  <span>
  │     ├── [Positive Fill .range-slider__fill--positive]  <span>
  │     └── [Center .range-slider__center]  <span>
  ├── [Lower Control .range-slider__embedded-control--lower]  <div role="slider"> (lower thumb)
  └── [Upper Control .range-slider__embedded-control--upper]  <div role="slider"> (upper thumb)
```

Block variant (`variant="block"`, the default; horizontal form shown):

```text
[Root .range-slider data-variant="block"]  <div>
  ├── [Capsule .range-slider__capsule]  <span>
  │     ├── [Remainder text layer] lower start · label center · upper end
  │     ├── [Selected text layer] same fixed layout, clipped to selected window
  │     ├── [Lower hit .range-slider__hit--lower]  (44×44)
  │     └── [Upper hit .range-slider__hit--upper]  (44×44)
```

Vertical block keeps the label centered in the capsule's paint stack. Upright
endpoint values sit in dedicated rows above and below the capsule.

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | range slider host with relative positioning | sizing, disabled opacity |
| Track | yes, embedded variant | full available range background bar | background, radius |
| Fill | yes, embedded variant | selected range window between lower and upper values | accent color, positioning |
| Lower Control | yes, embedded variant | adapter-owned lower bound thumb | thumb styling, focus ring |
| Upper Control | yes, embedded variant | adapter-owned upper bound thumb | thumb styling, focus ring |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `value` | `[number, number]` | `[0, 100]` | no | controlled lower/upper pair |
| `min` | `number` | `0` | no | lower bound |
| `max` | `number` | `100` | no | upper bound |
| `step` | `number` | `1` | no | increment size |
| `variant` | `"block" \| "embedded"` | `"block"` | no | presentation variant. `block` is the ordinary rounded-square capsule; `embedded` is the dense track-and-thumb alternative for composites. The removed `standard`/`track` vocabulary has no alias |
| `direction` | `"ltr" \| "rtl"` | `"ltr"` | no | inline direction. Horizontal geometry mirrors in `rtl`; Left/Down still decrement and Right/Up still increment |
| `visibleLabel` | `string \| null` | `null` | no | centered visible label for the block variant. Empty text omits it. Never derived from `ariaLabel` |
| `formatVisibleValue` | `((value: number, thumb: "lower" \| "upper") => string) \| undefined` | `undefined` | no | **Web targets only** — formats a per-thumb visible value from the normalized, bounds-guarded, step-snapped number. The custom formatter takes precedence. The default rounds and zero-fills to the decimal precision implied by `min` and a finite positive `step`, normalizes negative zero at that precision, and never exposes binary floating-point debris. Native specs carry resolved strings |
| `polarity` | `"unipolar" \| "bipolar"` | `"unipolar"` | no | ordinary range or range with an explicit bipolar center reference |
| `centerValue` | `number \| null` | `null` | no | bipolar reference; defaults to zero when zero is inside the range, otherwise the midpoint |
| `law` | `AudioValueLaw` | `linear` | no | value mapping used by adapter-owned block and embedded controls |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | no | layout and interaction axis |
| `disabled` | `boolean` | `false` | no | disables interaction, applies disabled opacity |
| `ariaLabel` | `string \| null` | `null` | no | base accessible name for the control |
| `lowerValueText` | `string \| null` | `null` | no | human-readable text for lower thumb (aria-valuetext) |
| `upperValueText` | `string \| null` | `null` | no | human-readable text for upper thumb (aria-valuetext) |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"control"` | no | semantic size offset from inherited presentation |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |

### Controlled And Uncontrolled

- bindable value pair plus callbacks: `value`, `onValueChange`, `onValueCommit`
- the lower <= upper invariant is always preserved; if a thumb is dragged past
  the other, it clamps to the other thumb's position

### Pointer

- pressing anywhere on the track moves the **nearer** thumb to that position
- a drag keeps the thumb the press chose, even once it passes its partner — the
  clamp above applies, but the gesture never transfers to the other thumb
- when thumbs are distinct, an exact distance tie chooses lower. When thumbs
  coincide (`lower === upper`), a pointer strictly below them chooses lower and
  a pointer at or above them chooses upper (unless an explicit thumb hit target
  was grabbed directly). Equal values retain two semantic focus targets. The
  focused or active thumb is raised; the other stays visible and
  keyboard-operable
- release, cancellation, lost capture, disablement, stale-pointer cleanup, and
  teardown share one idempotent terminal on the control machine. The first
  terminal emits one commit with the latest accepted pair; later terminals are
  inert. Cancellation does not roll back

Both `block` and `embedded` web variants and the Rust targets use adapter-owned
pointer interaction through `rangeSliderControlTransition`.

The fraction matters: an earlier implementation converted pixel *deltas* using a
fixed 10rem track width, so any range slider not rendered at exactly 160px
tracked the pointer at the wrong rate — and a delta cannot express "jump to
where I pressed" at all, so the track was inert.

### Bounds Guard

- When `max <= min`, the effective maximum widens to `min + 1` (`safeMax = max <= min ? min + 1 : max`). `safeMax` is used for the upper thumb's `aria-valuemax`, `End` key navigation, value normalization/clamping, and percentage math.

### CSS Custom Properties

| Var | Description |
|-----|-------------|
| `--poodle-range-start` | computed from `rangeSliderVisualState` (`lowerNorm * 100%`, using `safeMax` and `law`); positions fill start |
| `--poodle-range-end` | computed from `rangeSliderVisualState` (`upperNorm * 100%`, using `safeMax` and `law`); positions fill end |

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | resting | both thumbs visible on track, fill spans between them |
| focus-lower | lower thumb focused | focus ring on lower thumb |
| focus-upper | upper thumb focused | focus ring on upper thumb |
| active | a thumb is being dragged or keyboard-adjusted | active interaction state |
| disabled | `disabled=true` | reduced opacity via disabled token |

### Component States

- lower value and upper value
- active thumb identity (which thumb is being adjusted)

### Behavior Machine

Behavior classification: machine-backed (`rangeSliderTransition` in
`@inflatable-cookie/poodle-core`)

Two-thumb variant of the Slider machine; adapter-owned pointer and keyboard
handlers drive `rangeSliderControlTransition` and `rangeSliderTransition`.

- Context: `value: [lower, upper]` (controllable), `min`, `max`, `step`,
  `disabled`
- Events: `INPUT { thumb, raw }`, `COMMIT { thumb, raw }`, `SET_VALUE`
- Normalization: `normalizeRangeValue` orders the pair and clamps both ends
  into `[min, safeMax]`; per-event, exact or out-of-range bound input resolves
  directly to `min` or `safeMax`, so both endpoints remain reachable when
  `step` does not divide the range evenly. Values strictly inside the range
  snap to step from `min`, and a thumb cannot cross its sibling (lower clamps to `[min, upper]`,
  upper to `[lower, safeMax]`). The step-index tie law is the Slider contract's
  portable law: an index exactly halfway between two steps rounds toward
  positive infinity (`Math.round` semantics), identically in core and
  `poodle-headless`
- Transitions: `INPUT` sets the pair, effect `emitValueChange(pair)`;
  `COMMIT` sets the pair, effect `emitValueCommit(pair)`
- Machinery dependencies: none.

### Embedded Control Variant

`variant="embedded"` uses `rangeSliderControlTransition`. The adapter reports
normalized pointer coordinates and can identify the grabbed thumb. Otherwise
the core picks the nearer thumb. When the thumbs coincide, a pointer below
them picks the lower thumb and a pointer at or above them picks the upper
thumb. The core holds that thumb for the gesture, maps through the declared
law, prevents crossing, and emits the change/commit split.
`RangeSliderVisualState` publishes both normalized thumb positions, the center
reference, and separate negative
and positive selected-fill segments. It also marks when both segments meet at
the center so renderers square only the touching corners and keep the outer
tips rounded.

Web renders the embedded track and scrub interaction along the requested
orientation. In the current Rust renderer/GPUI path, each thumb reports the
requested orientation for accessibility, but the embedded track and scrub
geometry remain horizontal even when `orientation="vertical"` (see §12).

Unipolar and bipolar variants both preserve RangeSlider's low-to-high selected
window. Bipolar splits that window at the explicit center reference: the
negative segment uses the negative status color and the positive segment uses
the accent color. It does not reinterpret the pair as two unrelated scalar
values. Unipolar publishes an empty negative segment and one positive segment.

### Block Variant

`variant="block"` is the default standalone control. It does not fork value
math, polarity, paging, thumb identity, or callback ordering. Both horizontal
and vertical orientations are required in Svelte, React, shared Rust
composition, and GPUI. Vertical implementations use native axis geometry and
keep the numeric endpoint values upright. The web label follows the axis of
the capsule.

Visible content never reads `ariaLabel`, `lowerValueText`, or `upperValueText`
and never writes those fields. `visibleLabel` is not a thumb accessible name;
thumbs keep the §6 names (`"{ariaLabel} minimum/maximum"` or the defaults).
Formatter inputs are normalized, bounds-guarded,
step-snapped values. Empty label or formatter text omits that item. Default
endpoint text uses the Slider step-aware shortest-decimal law, including
trailing-zero trimming and negative-zero normalization; a custom formatter
takes precedence. Native specs carry resolved `visible_label`,
`visible_lower_text`, and `visible_upper_text`. The former combined visible
range formatter/string is removed because block always presents the two
endpoint values at their scale anchors.

Block text anchors are fixed:

- horizontal: inside the capsule, lower value at logical start, optional label
  centered, and upper value at logical end
- vertical: upper value centered above the capsule, optional label centered
  inside it, and lower value centered below it

Horizontal endpoint positions mirror with the existing RTL scale and pointer
normalization: lower stays at logical start and upper at logical end.

In-capsule text shares one layout across the remainder and selected-window
clipping layers. Fill crossover changes only its foreground role. With
horizontal text, each endpoint must fit between the content inset and its
side of the centered label. If either endpoint needs more room, the label is
suppressed. Endpoint values keep their assigned positions in either orientation.

The block capsule corner radius resolves the rounded-square control radius
(`--poodle-radius-control` / `radius.control`), matching the Slider block
family. Both block handles are the shared Slider-family bounded inset marker
line: `0.25rem` thick on the block axis, spanning the capsule cross-size minus
`0.5rem`, each clamped inside the capsule so a pair at the extrema or at
equality never overhangs the capsule or crosses its sibling.

Each thumb owns a measurable 44×44 logical-pixel effective target at every
size and density. The targets must not enlarge the root's layout box, create
block-axis padding, or prevent a block RangeSlider from aligning with a
same-size control. Proof covers each hit rectangle and the root/capsule layout
geometry, not only the painted handle.

Forced-color roles match Slider's block table. Block value feedback is static
under architecture 012.

## 5. Callbacks

| Callback | When It Fires | Payload | Notes |
|----------|---------------|---------|-------|
| `onValueChange` | either thumb changes value during pointer or keyboard interaction | `[number, number]` | fires on pointer down, pointer move, and handled keydown; `lower <= upper` invariant and bounds guard (`min` / `safeMax`) preserved |
| `onValueCommit` | interaction finishes or a keyboard step completes on either thumb | `[number, number]` | fires once on the first pointer terminal (pointer up, pointer cancel, lost pointer capture, disablement, or teardown) and synchronously after `onValueChange` on each handled keydown |

## 6. Accessibility

### Semantics

- Role: `role="group"` container wrapping two custom `role="slider"` focus
  stops in both `block` and `embedded` web variants while pointer capture
  remains on the shared root (or grabbed hit target); native controls expose
  the same per-thumb roles
- Lower thumb `aria-label`: `"{ariaLabel} minimum"` when `ariaLabel` is
  provided, otherwise `"Minimum value"`
- Upper thumb `aria-label`: `"{ariaLabel} maximum"` when `ariaLabel` is
  provided, otherwise `"Maximum value"`
- Lower thumb bounds: `aria-valuemin={min}`, `aria-valuemax={displayUpper}`,
  `aria-valuenow={displayLower}` (clamped to the current upper thumb value so
  assistive technology sees the live non-crossing ceiling)
- Upper thumb bounds: `aria-valuemin={displayLower}`, `aria-valuemax={safeMax}`
  (`max <= min ? min + 1 : max`), `aria-valuenow={displayUpper}` (clamped to
  the current lower thumb value and bounds-guarded `safeMax`)
- `aria-valuetext`: from `lowerValueText` on lower thumb, `upperValueText` on
  upper thumb
- `aria-orientation`: **required** on both `role="slider"` focus stops in both
  `block` and `embedded` web variants, set to the current `orientation`
  (`"horizontal"` or `"vertical"`). Both variants use custom `role="slider"`
  stops with no implicit orientation; ARIA defaults `role="slider"` to
  horizontal, so omitting the attribute would announce a vertical control as
  horizontal. `data-orientation` on the root is a styling hook and is not
  exposed to assistive technology. Svelte (`RangeSlider.svelte`) and React
  (`RangeSlider.tsx`) comply. Native composition records the requested
  orientation on each thumb, and the GPUI backend maps it to AccessKit. For
  vertical embedded controls this accessibility orientation is present even
  though the native track and scrub geometry remain horizontal (see §12).
- `aria-disabled`: `"true"` / `"false"` from `disabled` prop on both thumbs;
  `tabindex` is omitted when disabled (`0` when enabled)
- Labeling rules: each thumb must be individually focusable and distinguishable
  to assistive technology as lower or upper bound

### Keyboard

| Key | Behavior |
|-----|----------|
| `Arrow Left/Down` | decrements the focused thumb by `step` and emits `onValueChange` then `onValueCommit` |
| `Arrow Right/Up` | increments the focused thumb by `step` and emits `onValueChange` then `onValueCommit` |
| `Home` | moves the focused thumb to `min` (lower) or to the current lower value (upper) and emits `onValueChange` then `onValueCommit` |
| `End` | moves the focused thumb to the current upper value (lower) or to `safeMax` (upper) and emits `onValueChange` then `onValueCommit` |
| `Tab` | moves focus between lower thumb, upper thumb, and out of control (omitted from tab order when disabled) |

All four arrow keys retain the same numeric meaning in either orientation and
either `direction`: Left/Down decrement and Right/Up increment. Disabled thumbs
ignore all pointer and keyboard input. `PageUp`/`PageDown` are out of scope and
ignored.

### Focus And Announcement

- focus entry: one thumb at a time is focusable; Tab moves between the two
  thumbs
- focus exit: both thumb values remain visible and accessible
- live-region behavior: none; per-thumb slider semantics announce value changes
- GPUI-native accessibility mapping notes: GPUI must expose lower and upper
  thumbs as distinct value controls with clear accessible naming (minimum/
  maximum) and bound semantics

## 7. Layout

### Sizing

- horizontal: width is 100% of parent; block cross-size follows the shared
  1.5/1.75/2.25/2.75/3.25rem control-height ladder
- vertical embedded: cross-size follows the size table; min-height 10rem;
  height is 100%
- vertical block: width follows the shared control-height ladder;
  min-height 10rem; height is parent-owned
- track thickness follows the shared Slider size ladder: 0.1875rem (`xs`),
  0.25rem (`sm`), 0.375rem (`md`), 0.5rem (`lg`), and 0.625rem (`xl`)
- thumb diameter follows the size table (`1rem` at `md`)
- track length is parent-owned
- embedded variant is valid inside dense composites and keeps the full root as
  its pointer target

### Composition

- parent expectations: filters, inspectors, range constraints, Field wrappers
- child expectations: none
- resizing rules: orientation changes axis without changing pair semantics;
  thumb overlap and crossing behavior must preserve the lower<=upper invariant

## 8. Token Usage — Exact Values

### Recipe hooks

- `--poodle-recipe-range-slider-track-fill`
- `--poodle-recipe-range-slider-fill-fill`
- `--poodle-recipe-range-slider-fill-negative`
- `--poodle-recipe-range-slider-track-border`
- `--poodle-recipe-range-slider-center-fill`
- `--poodle-recipe-range-slider-control-fill`
- `--poodle-recipe-range-slider-control-track-fill`
- `--poodle-recipe-range-slider-control-thumb-fill`
- `--poodle-recipe-range-slider-control-thumb-shadow`
- `--poodle-recipe-range-slider-focus-ring`
- `--poodle-recipe-range-slider-focus-control-thumb-shadow`
- `--poodle-recipe-range-slider-block-selected-fill`
- `--poodle-recipe-range-slider-block-selected-text`
- `--poodle-recipe-range-slider-block-remainder-fill`
- `--poodle-recipe-range-slider-block-remainder-text`
- `--poodle-recipe-range-slider-block-handle-fill`
- `--poodle-recipe-range-slider-block-handle-border`
- `--poodle-recipe-range-slider-block-focus-ring`

There is no public fallback-text recipe hook. The vertical endpoint rows use
the shared Slider-family block remainder text role.

### Root `.range-slider`

| Property | Value |
|----------|-------|
| `position` | `relative` |
| `display` | `inline-flex` |
| `align-items` | `center` |
| `width` | `100%` |
| `min-height` | `var(--poodle-range-slider-control-min-height)` (`1.5rem` at `md`) |

### Root vertical `[data-orientation="vertical"]`

| Property | Value |
|----------|-------|
| `width` | `var(--poodle-range-slider-control-min-height)` |
| `min-width` | `var(--poodle-range-slider-control-min-height)` |
| `min-height` | `10rem` |
| `height` | `100%` |
| `justify-content` | `center` |

### Root disabled `[data-disabled="true"]`

| Property | Value |
|----------|-------|
| `opacity` | `var(--poodle-state-opacity-disabled)` |

### Track `.range-slider__track`

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `inset` | `50% 0 0` |
| `height` | `var(--poodle-range-slider-track-thickness)` (`0.375rem` at `md`) |
| `transform` | `translateY(-50%)` |
| `border-radius` | `999px` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-surface) 88%, transparent)` |

### Track vertical `[data-orientation="vertical"] .range-slider__track`

| Property | Value |
|----------|-------|
| `inset` | `0 auto 0 50%` |
| `width` | `var(--poodle-range-slider-track-thickness)` (`0.375rem` at `md`) |
| `height` | `100%` |
| `transform` | `translateX(-50%)` |

### Fill segments `.range-slider__fill`

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `height` | `100%` |
| `border-radius` | `inherit` |
| positive `left` | `var(--poodle-range-positive-start)` |
| positive `width` | `var(--poodle-range-positive-span)` |
| positive `background` | `var(--poodle-color-accent-line)` |
| negative `left` | `var(--poodle-range-negative-start)` |
| negative `width` | `var(--poodle-range-negative-span)` |
| negative `background` | `var(--poodle-recipe-range-slider-fill-negative, var(--poodle-color-status-danger))` |

### Fill vertical `[data-orientation="vertical"] .range-slider__fill`

| Property | Value |
|----------|-------|
| `left` | `0` |
| `width` | `100%` |
| positive `bottom` | `var(--poodle-range-positive-start)` |
| positive `height` | `var(--poodle-range-positive-span)` |
| negative `bottom` | `var(--poodle-range-negative-start)` |
| negative `height` | `var(--poodle-range-negative-span)` |

### Control `.range-slider__control`

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `top` | `50%` |
| `left` | `0` |
| `right` | `0` |
| `transform` | `translateY(-50%)` |
| `width` | `100%` |
| `margin` | `0` |
| `background` | `transparent` |
| `appearance` | `none` |
| `-webkit-appearance` | `none` |
| `pointer-events` | `none` |

### Control vertical `[data-orientation="vertical"] .range-slider__control`

| Property | Value |
|----------|-------|
| `width` | `10rem` |
| `left` | `50%` |
| `top` | `50%` |
| `transform` | `translate(-50%, -50%) rotate(-90deg)` |

### Control focus-visible `.range-slider__control:focus-visible`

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
| `pointer-events` | `auto` |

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
| `pointer-events` | `auto` |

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
| `height` | `var(--poodle-range-slider-track-thickness)` |
| `background` | `transparent` |

### Track pseudo `::-moz-range-track`

| Property | Value |
|----------|-------|
| `height` | `var(--poodle-range-slider-track-thickness)` |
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
`(thumb diameter - track thickness) / -2`, keeping both thumbs centered on the
track at every size.

### Density adjustments

Density must not alter block-axis padding, measured cross-size, or thumb
position. Those are size-axis properties. Each effective hit target may
overflow without participating in layout.

## 9. Svelte Notes

- Both `block` and `embedded` variants render a `<div role="group">` root with
  two custom `<div role="slider">` focus stops (`.poodle-range-slider__hit--lower`/`--upper`
  in block mode, `.poodle-range-slider__embedded-control--lower`/`--upper` in
  embedded mode)
- CSS custom properties (`--poodle-range-start`, `--poodle-range-end`,
  `--poodle-range-center`, `--poodle-range-negative-*`, `--poodle-range-positive-*`)
  are derived from `rangeSliderVisualState` (using `safeMax` and `law`) and set
  inline on the root element
- Lower thumb exposes `aria-valuemin={min}`, `aria-valuemax={displayUpper}`,
  `aria-valuenow={displayLower}`; upper thumb exposes `aria-valuemin={displayLower}`,
  `aria-valuemax={safeMax}`, `aria-valuenow={displayUpper}`
- Both thumbs emit `aria-orientation={orientation}` and `aria-disabled={disabled}`
  in both `block` and `embedded` variants; `tabindex` is `0` when enabled and
  omitted when disabled
- Pointer drags emit `onValueChange` on `POINTER_BEGIN` / `POINTER_MOVE` and a
  single `onValueCommit` on the first terminal (`POINTER_END` from pointer up,
  cancel, lost capture, disablement, or unmount); handled keyboard events emit
  `onValueChange` followed immediately by `onValueCommit`
- `data-orientation`, `data-disabled`, `data-size`, `data-density`,
  `data-variant`, and `data-direction` attributes on root drive
  layout and state styling
- `data-density` — resolved density value (`compact`, `default`, or `comfortable`)
- Per-thumb aria-label is constructed by appending "minimum"/"maximum" to the
  base ariaLabel prop, or defaults to "Minimum value"/"Maximum value"
- Block variant sets `dir` from `direction`; horizontal endpoint anchors mirror
  with the scale in RTL.
- Vertical block lays out the capsule and fill along the vertical axis. The
  label is centered inside the capsule and rotated 90° to follow its axis.
  The upright upper value sits above the capsule and the upright lower value
  sits below it.

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::primitives::range_slider`
- GPUI implementation must expose two separately focusable value handles with
  distinct accessibility names ("minimum"/"maximum") and keyboard adjustment
  behavior
- each thumb must report its own value/min/max independently
- the lower<=upper invariant must be enforced during both keyboard and pointer
  interaction
- the block variant uses axis-aware vertical layout and scrub geometry in
  shared Rust composition; the GPUI backend renders that node geometry rather
  than relying on CSS rotation
- the embedded variant currently retains horizontal track and scrub geometry
  in shared Rust composition even when its thumbs report vertical orientation
  to accessibility; see §12
- pointer overlap handling (determining which thumb to grab when thumbs are at
  the same position) is implementation-specific but must produce a usable result
- native specs carry resolved visible strings, never formatter closures
- the block window is one shared composition (`slider_block`) with Slider: the
  same bounded handle, 44×44 hit and centred anchor primitives. The current GPUI
  handle realization is the shared circular thumb; aligning it to the web
  bounded inset marker line is a documented pre-v1 divergence tracked in the
  Known Deltas table
- GPUI per-thumb metadata and hit bounds are not mounted assistive-technology
  proof

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] lower/upper value pair semantics and invariant handling match
- [ ] per-thumb accessibility (distinct aria-labels, separate focus) matches
- [ ] keyboard adjustment behavior matches (arrows, Home, End per-thumb)
- [ ] Tab navigation between thumbs matches
- [ ] onValueChange fires during interaction, onValueCommit fires on release
- [ ] disabled behavior matches

### Tier 2: Visual Parity

- [ ] all five sizes visually match (height, padding, font-size per size table)
- [ ] track thickness follows the `xs`–`xl` size table and border-radius
  remains 999px
- [ ] thumb diameter follows the `xs`–`xl` size table
- [ ] thumb border, background (elevated), and box-shadow match
- [ ] embedded fill uses accent-line, block fill accent-base; the block fill carries the `accent-edge` inset hairline
- [ ] fill positioning uses range-start and range-end correctly
- [ ] track background uses semi-transparent surface color-mix
- [ ] focus ring uses compound box-shadow with focusRing 32% opacity
- [ ] disabled opacity uses state-opacity-disabled
- [ ] vertical layout dimensions match

### Tier 3: Implementation Freedom

- [ ] two overlapping native range inputs vs GPUI custom dual-thumb control
- [ ] CSS rotation for vertical vs native vertical implementation
- [ ] webkit/moz thumb pseudo-elements are Svelte-specific
- [ ] pointer overlap/grab priority is platform-owned
- [ ] pointer/gesture drag feel is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| pointer overlap handling may differ | gesture internals are runtime-specific | allowed | keep keyboard and value semantics strict |
| two overlapping inputs vs single custom control | DOM pattern is Svelte-specific | allowed | same interaction and a11y result required |
| block vertical geometry | web and shared Rust composition support vertical layout; the GPUI backend renders the composed node geometry | implemented | keep visual, interaction, and accessibility behavior aligned |
| embedded native vertical geometry | native thumbs expose the requested orientation to accessibility, but the track and scrub axis remain horizontal | temporary | add orientation-aware track layout and scrub axis to shared Rust composition |
| color-mix formulas | GPUI must achieve same visual result by any means | allowed | verify visual parity |
| block handle realization | web paints one bounded inset marker line per thumb; GPUI paints the shared circular thumb for both thumbs | documented pre-v1 divergence | align GPUI to the inset marker line before visual-parity closure |

## 13. Specimen Definitions

### Group: Default

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Default | `value=[20, 80]`, `min=0`, `max=100`, `ariaLabel="Price range"` | Dual-thumb slider with fill spanning from 20% to 80% of track; live value display showing "$20 -- $80" updates on drag |

### Group: With step

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| With step | `value=[25, 45]`, `min=18`, `max=65`, `step=5`, `ariaLabel="Age range"` | Dual-thumb slider snapping to increments of 5; live value display showing "Ages 25 -- 45" |

### Group: Disabled

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Disabled | `value=[30, 70]`, `min=0`, `max=100`, `disabled=true`, `ariaLabel="Disabled range"` | Reduced opacity; thumbs non-interactive; fill visible between 30% and 70% |

### Group: Embedded unipolar control

`value=[0.2, 0.75]`, `min=0`, `max=1`, `step=0.01`,
`variant="embedded"`, and `polarity="unipolar"`.

### Group: Embedded bipolar control

`value=[-0.6, 0.35]`, `min=-1`, `max=1`, `step=0.01`,
`variant="embedded"`, and `polarity="bipolar"`. Density specimens use the
same variant.

The Sizes tab renders block unipolar, block bipolar, embedded unipolar, and
embedded bipolar controls at every `xs`–`xl` size.

### Group: Block variant

Render the default horizontal block with `visibleLabel="Price"` and
`value=[20, 80]`; lower value stays at logical start, label centered, and upper
value at logical end.
Render a vertical block with the upper value above the capsule, the label
centered inside it, and the lower value below it. Include narrow-fit,
equal-thumb, extrema, RTL, unipolar, and bipolar cases. In-capsule text bounds
remain identical while selected paint crosses them.

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: filters, inspectors, bounded-range editors, Field-wrapped
  form inputs
- future follow-up: consider a value-label wrapper once forms/composites deepen;
  coordinate with Slider contract for shared thumb/track token consistency
