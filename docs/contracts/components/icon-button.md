# IconButton

Status: detailed contract

## 1. Purpose

- Component name: `IconButton`
- Layer: `foundation`
- Summary: a compact square action trigger whose accessible name comes from a
  label prop rather than visible text content, with variant, size, pressed,
  loading, and disabled states
- In scope: icon-only command triggers, ghost/primary/secondary variants,
  the full `ButtonTone` set (default/danger/success/warning), semantic size
  roles, xs/sm/md/lg/xl sizes,
  pressed/selected state when explicitly configured,
  disabled/loading behavior with shared spinner usage, CSS custom property theming
- Out of scope: toolbar roving-focus behavior, menu-button or toggle-button
  composite semantics beyond explicit opt-in, text-bearing buttons (see Button)

## 2. Anatomy

```text
[Wrapper .icon-button-wrap]  <span>
  └── [Root .icon-button]  <button>
        ├── [Glyph .icon-button__glyph]  <span>  (when not loading; contains default children content for custom glyph content)
        ├── [Spinner .icon-button__spinner]  <span>  (when loading)
        └── [Tooltip .icon-button__tooltip]  <span role="tooltip">  (shown on hover/focus)
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Wrapper | yes | outer positioning container for button and tooltip | — |
| Root | yes | compact action surface, square button | background, border, radius, focus ring, size |
| Glyph | yes | visible icon character display; contains default children content for custom glyph content | icon color, icon size, code font |
| Spinner | no | shared `Spinner` primitive replacing glyph | spinner tokens via primitive contract |
| Tooltip | no | built-in tooltip surface shown on hover/focus after 300ms delay | background, text color, radius, padding, placement |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `variant` | `ButtonVariant` | `"ghost"` | no | semantic appearance |
| `tone` | `ButtonTone` | `"default"` | no | intent modifier; `ButtonTone` is defined in `../004-shared-control-types.md` (`default \| danger \| success \| warning`); every tone composes with every variant |
| `size` | `ControlSize` | `null` | no | explicit control size override |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"control"` | no | semantic size offset from inherited presentation |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |
| `icon` | `string` | — | yes | icon glyph character or registry identifier |
| `ariaLabel` | `string` | — | yes | required accessible name |
| `disabled` | `boolean` | `false` | no | suppresses activation |
| `loading` | `boolean` | `false` | no | shows spinner and suppresses activation |
| `pressed` | `boolean \| null` | `null` | no | optional pressed/toggled state; null omits aria-pressed |
| `defaultPressed` | `boolean \| null` | `null` | no | uncontrolled initial pressed state; toggle mode is enabled when `pressed !== null` or `defaultPressed !== null` |
| `tooltip` | `string \| null` | `null` | no | override text for the built-in tooltip; defaults to `ariaLabel` when null |
| `tooltipPlacement` | `OverlayPlacement` | `"top"` | no | positioning of the tooltip relative to the button |
| `describedBy` | `string \| null` | `null` | no | aria-describedby reference |
| `expanded` | `boolean \| null` | `null` | no | optional `aria-expanded` state when the button triggers a disclosure or popover |
| `controls` | `string \| null` | `null` | no | optional `aria-controls` reference for the controlled surface |
| `type` | `HTMLButtonElement["type"]` | `"button"` | no | HTML button type attribute |

Host `data-*` attributes are forwarded to the root `<button>` in the web
runtimes. They are a web-only attribute pass-through and stay out of
`IconButtonSpec`.

`hasPopup` (`"menu" | "listbox" | "tree" | "grid" | "dialog" | null`, default
`null`) is also web-only. It renders `aria-haspopup` on the root `<button>` when
the button opens that kind of surface.

### ButtonVariant

```
type ButtonVariant = "ghost" | "primary" | "secondary"
```

### ButtonTone

Defined in `../004-shared-control-types.md`. Not restated here.

```
type ButtonTone = "default" | "danger" | "success" | "warning"
```

### ControlSize

`ControlSize = "xs" | "sm" | "md" | "lg" | "xl"`

### OverlayPlacement

Defined in `../004-shared-control-types.md` (all 12 placements: `"top"`, `"top-start"`, `"top-end"`, `"bottom"`, `"bottom-start"`, `"bottom-end"`, `"left"`, `"left-start"`, `"left-end"`, `"right"`, `"right-start"`, `"right-end"`). Not restated here.

### Derived State

- `isUnavailable` = `disabled || loading` — disables click and sets cursor

### Controlled And Uncontrolled

- Command-only by default
- Optional controlled pressed state through `pressed`; when `pressed`
  is not null, `aria-pressed` is rendered
- `pressed` is bindable for host-owned toggle state

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | resting | variant-specific surface with icon centered |
| hover | pointer enters (when available) | background shifts to the hover fill, always stronger than rest, border stays transparent; untoned ghost uses the same control hover fill as ghost Button; tooltip appears after 300ms delay |
| active | pointer or keyboard activation | background shifts to the active fill, at least as strong as hover, slight downward translate; visible tooltip dismisses before the action callback runs |
| focus | keyboard focus | focus ring; tooltip appears after 300ms delay |
| pressed | `pressed=true` | non-primary variants: neutral selection fill with primary text, no border and no shadow |
| disabled | `disabled=true` | muted opacity, not-allowed cursor |
| loading | `loading=true` | spinner replaces glyph, activation suppressed, aria-busy |

### Component States

- Variant-driven CSS custom properties set on the root element
- `isUnavailable` combines disabled and loading for interaction gating
- Loading and disabled both suppress click events

### Behavior Machine

Behavior classification: machine-backed via shared machinery

Machine-backed via shared machinery (g11 extraction sweep): the tooltip
path composes `hoverTransition` (300ms open delay, immediate close — the
same machine Tooltip runs). Pressed state is plain controllable state.

## 5. Callbacks

| Callback | When It Fires | Payload | Notes |
|----------|---------------|---------|-------|
| `onClick` | activation completes | `MouseEvent` | suppressed while disabled or loading |
| `onFocus` | focus enters root | `FocusEvent` | passthrough |
| `onBlur` | focus leaves root | `FocusEvent` | passthrough |
| `onPressedChange` | toggle state changes | `boolean` | fires when the icon button is in toggle mode |

## 6. Accessibility

### Semantics

- Role: `button` (native)
- Required attributes: `aria-label` from prop (required, always present)
- `aria-busy="true"` when `loading=true`
- `aria-pressed` when `pressed !== null` (renders true or false)
- `aria-expanded` when `expanded !== null`; `aria-controls` when `controls` is provided
- `aria-haspopup` when `hasPopup` is provided (web only)
- `aria-describedby` links to the built-in tooltip element (auto-generated id);
  when the tooltip is open, the tooltip id replaces any `describedBy` value (not combined)
- The tooltip element uses `role="tooltip"` and is referenced by
  `aria-describedby` on the button
- `disabled` attribute when `disabled=true` or `loading=true`
- Labeling rules: visible icon alone is never treated as sufficient naming;
  `ariaLabel` is always required

### Keyboard

| Key | Behavior |
|-----|----------|
| `Enter` | activates button |
| `Space` | activates button |
| `Tab` | moves focus into or past button |
| `Escape` | dismisses the tooltip if visible (does not blur the button) |

### Focus And Announcement

- focus entry: visible focus ring appears
- focus exit: ring clears with no residual active styling
- `aria-label` is announced on focus
- tooltip text is exposed via `aria-describedby` and announced as a
  description after the label
- tooltip appears on hover (300ms delay) and keyboard focus (300ms delay);
  pointer-triggered programmatic focus does not reveal it; dismissed on
  activation, mouseleave, blur, or Escape key
- `aria-pressed` state change is announced for toggle buttons
- live-region behavior: none by default
- GPUI-native accessibility mapping notes: icon-only buttons must expose
  role, accessible name, disabled state, and optional pressed state through
  native accessibility APIs

## 7. Layout

### Sizing

- Square surface sized from shared control-height token
- Icon remains centered regardless of loading state
- Size xs: width/height reduced by `0.25rem` from md
- Size sm: width/height reduced by 0.375rem from md
- Size md: width/height equal to `control-height`
- Size lg: width/height increased by 0.375rem from md
- Size xl: width/height increased by `0.5rem` from md
- Five size steps adjust width and height symmetrically

### Composition

- parent expectations: toolbars, shell actions, cards, headers
- child expectations: icon only (no text content; optional default snippet for custom glyph content)
- resizing rules: icon button does not wrap or expand to fit text

## 8. Token Usage — Exact Values

### CSS Custom Properties (Root scope)

| Property | Value |
|----------|-------|
| `--poodle-icon-button-fill` | `transparent` |
| `--poodle-icon-button-fill-hover` | `color-mix(in srgb, var(--poodle-icon-button-fill) 76%, var(--poodle-color-background-elevated))` (untoned ghost: `var(--poodle-style-control-fillHover)`) |
| `--poodle-icon-button-fill-active` | `color-mix(in srgb, var(--poodle-icon-button-fill) 64%, var(--poodle-color-background-elevated))` (untoned ghost: `var(--poodle-style-control-fillActive)`) |
| `--poodle-icon-button-border` | `transparent` |
| `--poodle-icon-button-text` | `var(--poodle-color-text-primary)` |

### Root `.icon-button` (base)

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `justify-content` | `center` |
| `width` | `var(--poodle-size-control-height)` |
| `height` | `var(--poodle-size-control-height)` |
| `padding` | `0` |
| `border` | `0.0625rem solid var(--poodle-icon-button-border)` |
| `border-radius` | `var(--poodle-radius-control)` |
| `background` | `var(--poodle-icon-button-fill)` |
| `box-shadow` | `none`, except the accent-edge/dangerEdge hairline on primary fills that would vanish into the page |
| `color` | `var(--poodle-icon-button-text)` |
| `cursor` | `pointer` |
| `transition` | `background, border-color, box-shadow, transform` at `var(--poodle-motion-duration-interaction) var(--poodle-motion-easing-standard)` |

### Root — Size `sm`

| Property | Value |
|----------|-------|
| `width` | `calc(var(--poodle-size-control-height) - 0.375rem)` |
| `height` | `calc(var(--poodle-size-control-height) - 0.375rem)` |

### Root — Size `xs`

| Property | Value |
|----------|-------|
| `width` | `calc(var(--poodle-size-control-height) - 0.25rem)` |
| `height` | `calc(var(--poodle-size-control-height) - 0.25rem)` |

### Root — Size `lg`

| Property | Value |
|----------|-------|
| `width` | `calc(var(--poodle-size-control-height) + 0.375rem)` |
| `height` | `calc(var(--poodle-size-control-height) + 0.375rem)` |

### Root — Size `xl`

| Property | Value |
|----------|-------|
| `width` | `calc(var(--poodle-size-control-height) + 0.5rem)` |
| `height` | `calc(var(--poodle-size-control-height) + 0.5rem)` |

### Root — Variant `primary`

| Property | Value |
|----------|-------|
| `--poodle-icon-button-fill` | `var(--poodle-color-accent-base)` |
| `--poodle-icon-button-fill-hover` | `var(--poodle-color-accent-hover)` |
| `--poodle-icon-button-fill-active` | `var(--poodle-color-accent-active)` |
| `--poodle-icon-button-border` | `var(--poodle-recipe-icon-button-primary-border, transparent)` |
| `--poodle-icon-button-text` | `var(--poodle-color-accent-on)` |
| `--poodle-icon-button-shadow` | edge hairline in `accent-edge` (`status-dangerEdge` for primary danger); success and warning draw none |

### Root — Variant `secondary`

| Property | Value |
|----------|-------|
| `--poodle-icon-button-fill` | `var(--poodle-recipe-icon-button-secondary-fill, var(--poodle-style-control-fill))` |
| `--poodle-icon-button-border` | `var(--poodle-recipe-icon-button-secondary-border, transparent)` |
| `--poodle-icon-button-shadow` | `var(--poodle-recipe-icon-button-secondary-shadow, none)` |

When `secondary` is neither pressed nor toned, `--poodle-icon-button-fill-hover` and `--poodle-icon-button-fill-active` read their recipe hooks, then `--poodle-style-control-fillHover` and `--poodle-style-control-fillActive`.

Un-toned `ghost` matches Button ghost: its hover and active read
`--poodle-recipe-icon-button-fill-hover` / `-fill-active`, then
`--poodle-style-control-fillHover` / `-fillActive` (not the faint elevation
mix).

### Tone: danger

| Selector | `--poodle-icon-button-fill` | `--poodle-icon-button-border` | `--poodle-icon-button-text` |
|----------|--------------------------|----------------------------|--------------------------|
| `[data-tone="danger"]` (base) | `color-mix(in srgb, var(--poodle-color-status-danger) 16%, var(--poodle-color-background-surface))` | `var(--poodle-recipe-icon-button-danger-border, transparent)` | (inherits) |
| `[data-variant="primary"][data-tone="danger"]` | `var(--poodle-color-status-dangerSolid)` | `var(--poodle-recipe-icon-button-primary-danger-border, transparent)` | `var(--poodle-color-status-dangerOn)` |
| `[data-variant="ghost"][data-tone="danger"]` | `transparent` | `transparent` | `var(--poodle-color-status-danger)` |

### Tone: success

| Selector | `--poodle-icon-button-fill` | `--poodle-icon-button-border` | `--poodle-icon-button-text` |
|----------|--------------------------|----------------------------|--------------------------|
| `[data-tone="success"]` (base) | `color-mix(in srgb, var(--poodle-color-status-success) 16%, var(--poodle-color-background-surface))` | `var(--poodle-recipe-icon-button-success-border, transparent)` | (inherits) |
| `[data-variant="primary"][data-tone="success"]` | `var(--poodle-color-status-successSolid)` | `var(--poodle-recipe-icon-button-primary-success-border, transparent)` | `var(--poodle-color-status-successOn)` |
| `[data-variant="ghost"][data-tone="success"]` | `transparent` | `transparent` | `var(--poodle-color-status-success)` |

### Tone: warning

Warning is a status tone derived from the danger structure above with
`status-warning` substituted (`../004-shared-control-types.md`).

| Selector | `--poodle-icon-button-fill` | `--poodle-icon-button-border` | `--poodle-icon-button-text` |
|----------|--------------------------|----------------------------|--------------------------|
| `[data-tone="warning"]` (base) | `color-mix(in srgb, var(--poodle-color-status-warning) 16%, var(--poodle-color-background-surface))` | `var(--poodle-recipe-icon-button-warning-border, transparent)` | (inherits) |
| `[data-variant="primary"][data-tone="warning"]` | `var(--poodle-color-status-warningSolid)` | `var(--poodle-recipe-icon-button-primary-warning-border, transparent)` | `var(--poodle-color-status-warningOn)` |
| `[data-variant="ghost"][data-tone="warning"]` | `transparent` | `transparent` | `var(--poodle-color-status-warning)` |

Primary danger, success and warning hover and press read the status
`SolidHover` and `SolidActive` fills, behind the same recipe hooks.

Toned `secondary` states match Button's toned secondary mixes so hover is
always stronger than rest: danger, success and warning paint 24% status into
`color.background.surface` on hover and 32% on active, behind
`--poodle-recipe-icon-button-fill-hover` / `-fill-active`.

### Ghost danger hover

| Selector | Property | Value |
|----------|----------|-------|
| `.icon-button[data-variant="ghost"][data-tone="danger"]:hover:not(:disabled)` | `--poodle-icon-button-border` | `var(--poodle-recipe-icon-button-ghost-danger-hover-border, transparent)` |
| `.icon-button[data-variant="ghost"][data-tone="danger"]:hover:not(:disabled)` | `background` | `color-mix(in srgb, var(--poodle-color-status-danger) 10%, transparent)` |

### Ghost success hover

| Selector | Property | Value |
|----------|----------|-------|
| `.icon-button[data-variant="ghost"][data-tone="success"]:hover:not(:disabled)` | `--poodle-icon-button-border` | `var(--poodle-recipe-icon-button-ghost-success-hover-border, transparent)` |
| `.icon-button[data-variant="ghost"][data-tone="success"]:hover:not(:disabled)` | `background` | `color-mix(in srgb, var(--poodle-color-status-success) 10%, transparent)` |

### Ghost warning hover

| Selector | Property | Value |
|----------|----------|-------|
| `.icon-button[data-variant="ghost"][data-tone="warning"]:hover:not(:disabled)` | `--poodle-icon-button-border` | `var(--poodle-recipe-icon-button-ghost-warning-hover-border, transparent)` |
| `.icon-button[data-variant="ghost"][data-tone="warning"]:hover:not(:disabled)` | `background` | `color-mix(in srgb, var(--poodle-color-status-warning) 10%, transparent)` |

### Root — Pressed (`pressed=true`)

Selector: `.icon-button[data-pressed="true"]:not([data-variant="primary"])` — the
neutral selection fill with primary text, applied via custom-property overrides
for all non-primary variants (ghost/secondary). Primary variant keeps its own
variant styling when pressed.

| Property | Value |
|----------|-------|
| `--poodle-icon-button-fill` | `var(--poodle-recipe-icon-button-primary-fill, var(--poodle-style-selection-fill))` |
| `--poodle-icon-button-fill-hover` | `var(--poodle-recipe-icon-button-primary-fill-hover, var(--poodle-style-selection-fill))` |
| `--poodle-icon-button-fill-active` | `var(--poodle-recipe-icon-button-fill-active, var(--poodle-style-selection-fill))` |
| `--poodle-icon-button-border` | `var(--poodle-recipe-icon-button-primary-border, transparent)` |
| `--poodle-icon-button-text` | `var(--poodle-recipe-icon-button-primary-text, var(--poodle-color-text-primary))` |
| `--poodle-icon-button-shadow` | `var(--poodle-recipe-icon-button-primary-shadow, none)` |

### Root — Hover (`:hover:not(:disabled)`)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-icon-button-fill-hover)` |
| `border-color` | `var(--poodle-icon-button-border)` (transparent by default) |
| `box-shadow` | `var(--poodle-icon-button-shadow)` |

### Root — Active (`:active`)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-icon-button-fill-active)` |
| `transform` | `translateY(0.03125rem)` |

### Root — Focus Visible (`:focus-visible`)

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `0.125rem` |

### Root — Disabled (`:disabled`)

| Property | Value |
|----------|-------|
| `cursor` | `not-allowed` |
| `opacity` | `var(--poodle-state-opacity-disabled)` |

### Glyph `.icon-button__glyph`

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `justify-content` | `center` |
| `width` | `45%` |
| `height` | `45%` |
| `font-family` | `var(--poodle-typography-code-family)` |
| `font-size` | `var(--poodle-style-typography-glyph-size)` |
| `line-height` | `var(--poodle-style-typography-glyph-lineHeight)` |

Icon SVG inside glyph: `width: 100%; height: 100%` — scales proportionally
with the button surface across all sizes.

### Spinner `.icon-button__spinner`

The loading indicator is the shared [`Spinner`](./spinner.md) primitive with
`variant="ring"`, `size="sm"`, and `tone="current"`, centered inside the
button-owned wrapper.

### Tooltip `.icon-button__tooltip`

| Property | Value |
|----------|-------|
| `position` | `fixed` |
| `z-index` | `var(--poodle-overlay-z-menu)` |
| `max-width` | `16rem` |
| `padding` | `0.375rem 0.5rem` |
| `border` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-default) 72%, transparent)` |
| `border-radius` | `calc(var(--poodle-radius-control) - 0.125rem)` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-elevated) 98%, var(--poodle-color-background-panel))` |
| `box-shadow` | `var(--poodle-elevation-overlay)` |
| `color` | `var(--poodle-color-text-primary)` |
| `font-size` | `var(--poodle-typography-caption-size)` |
| `line-height` | `var(--poodle-typography-caption-lineHeightRatio)` |
| `white-space` | `nowrap` |
| `pointer-events` | `none` |

## 8a. Motion Policy

Pressed, loading, label, busy, disabled, and activation semantics update
immediately. Initial authored state paints its endpoint.

For a same-slot icon/state replacement:

- `full`: use one stable semantic owner key and a bounded crossfade or accepted
  transform; latest state wins without queued phases;
- `reduced`: use only a short opacity crossfade; and
- `frozen`: paint the latest endpoint with no clock.

Spinner loop policy follows the Spinner contract. Motion completion never
activates the button or emits a pressed-state callback.

## 9. Svelte Notes

- Uses native `<button>` element with `type` from prop (default `"button"`)
- `aria-label` always rendered from required prop
- `aria-pressed` rendered only when `pressed !== null`
- `aria-busy` rendered when `loading=true`
- `disabled` attribute set when `disabled` or `loading` is true
  (`isUnavailable` derived state)
- Glyph and spinner are mutually exclusive; spinner replaces glyph during
  loading
- Custom properties on root element enable variant overrides without
  duplicating transition declarations
- `data-variant`, `data-tone`, `data-size`, and `data-density` attributes on root for CSS targeting
- `data-density` — resolved density value (`compact`, `default`, or `comfortable`)
- Icon glyph is `aria-hidden` as the accessible name comes from `ariaLabel`
- border-radius uses `--poodle-radius-control` with
  fallback to `--poodle-radius-control`
- Built-in tooltip renders as a `<span role="tooltip">` with auto-generated
  `id`, linked to the button via `aria-describedby`
- Tooltip displays `tooltip` prop text when provided, otherwise falls back
  to `ariaLabel`
- Tooltip appears after 300ms hover/focus delay and dismisses on mouseleave,
  blur, or Escape key
- Tooltip placement controlled by `tooltipPlacement` prop (default `"top"`)
- Events forwarded directly from native button element
- Host `data-*` attributes are forwarded to the root `<button>` (web only)

## 10. GPUI Notes

- Native input: renderer-neutral `IconButtonSpec` carries variant, size, and icon
- Composition path: `IconButtonSpec` → `poodle-render` → `poodle-node` → GPUI backend
- GPUI interprets the shared node composition; the contract does not prescribe
  a GPUI component struct or module path
- GPUI must not rely on tooltip text as the only accessible name
- Native tooltip text projects through `Node.tooltip`. Explicit `tooltip` wins;
  otherwise a non-empty `ariaLabel` is the fallback. Empty text is omitted.
  GPUI's native tooltip chrome owns timing, placement, and paint. Native does
  not reproduce the web overlay, 300ms delay, Escape dismiss, or
  `aria-describedby` linkage.
- Toggle mode is active when `pressed` or `defaultPressed` is present. The
  renderer is stateless: the host owns the current pressed value and rebuilds
  after `onPressedChange`. `defaultPressed` is the initial seed, not hidden
  renderer state. Available toggle activation reports the inverse boolean
  once, then invokes the command callback once.
- The same square target owns button role, accessible name, sequential focus,
  optional toggled and disclosure state, pointer/keyboard activation, and the
  standard structured focus ring. Disabled and loading targets emit nothing
  and are not sequential focus stops.
- Custom property pattern for fill/border/hover/active can be flattened in
  GPUI to direct computed values per variant
- GPUI must model `color-mix` as `token.opacity(token.a * multiplier)` since GPUI has no CSS color-mix
- Primary and ghost borders stay transparent; primary fills carry only the accent-edge/dangerEdge hairline when opaque
- Danger tone (secondary base) fill: 16% status-danger mixed with background-surface; border transparent
- Hover changes fill only; the border never darkens
- Pressed non-primary fill: neutral selection fill with primary text, no border or shadow
- Spinner animation must be replicated using GPUI's animation system
- The `translateY(0.03125rem)` active press effect should be preserved

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] required accessible-name rule matches (ariaLabel always present)
- [ ] aria-pressed semantics match when pressed !== null
- [ ] aria-busy semantics match when loading
- [ ] disabled/loading suppression of click events matches
- [ ] keyboard activation (Enter, Space) matches
- [ ] tooltip uses `role="tooltip"` and is linked via `aria-describedby`
- [ ] tooltip shows `ariaLabel` by default, `tooltip` prop when provided
- [ ] tooltip appears on hover/focus with 300ms delay
- [ ] tooltip dismisses on mouseleave, blur, and Escape key
- [ ] describedBy passthrough matches (tooltip id replaces describedBy when open)

### Tier 2: Visual Parity

- [ ] ghost variant custom properties match (transparent fill and border, hover fill from the ghost recipe)
- [ ] primary variant fill/border/text match (accent-base, transparent border, on-accent text, accent-edge hairline)
- [ ] secondary variant fill/border match (surface fill, transparent border, no shadow)
- [ ] danger tone values match (16% danger fill, transparent border for secondary base; solid danger with dangerEdge hairline for primary; transparent for ghost)
- [ ] success tone values match (16% success fill, transparent border for secondary base; solid success for primary with no edge; transparent for ghost)
- [ ] pressed state (non-primary) uses the neutral selection fill, primary text, transparent border and no shadow
- [ ] hover state changes fill-hover only, stays stronger than rest, and matches Button's ghost and toned-secondary fills; border stays transparent
- [ ] active state fill-active and translateY(0.03125rem) match
- [ ] size sm/md/lg width/height adjustments match (0.375rem delta)
- [ ] focus ring appearance matches (border-width-focus, focusRing color, 0.125rem offset)
- [ ] disabled opacity matches (state-opacity-disabled)
- [ ] glyph sizing matches (icon-md, code-family, 0.875rem)
- [ ] shared spinner sizing, tone, and centering match
- [ ] no inset highlight or drop shadow is drawn in any state (edge hairlines only)

### Tier 3: Implementation Freedom

- [ ] tooltip visual styling is platform-owned (delay, animation, arrow)
- [ ] icon rendering mechanism is platform-owned
- [ ] spinner animation implementation is platform-owned
- [ ] custom property vs direct color assignment is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| Native tooltip uses `Node.tooltip` / GPUI chrome rather than the web overlay | placement, timing, and paint are runtime-owned; the node/backend already expose this channel | accepted | overlay, timer, Escape, and `aria-describedby` stay web |
| Color-mix blending | GPUI may approximate color-mix differently | allowed | visual result must be comparable |
| Custom property pattern | GPUI may use direct values instead of CSS custom properties | allowed | final computed colors must match |
| Spinner animation | GPUI may use different animation primitives | allowed | visual effect must match (rotating arc) |
| translateY active effect | GPUI may not support sub-pixel transforms | allowed | press feedback must be perceptible |
| GPUI still draws the darker border, highlight shadow and accent pressed fill | the web look changed in the design sweep (poodle#391); native follows in a later task | allowed | bring `packages/render` to the flat fills, neutral pressed fill and edge hairlines above |

## 13. Specimen Definitions

All preview apps must render the following specimens identically.

### Variants

Three icon buttons in a horizontal row with 8px gap:

| Icon | Variant | aria-label |
|------|---------|------------|
| plus | primary | Add |
| settings | secondary | Settings |
| x | ghost | Close |

### Danger tone

Three icon buttons with danger tone in a horizontal row:

| Icon | Variant | Tone | aria-label |
|------|---------|------|------------|
| trash-2 | primary | danger | Delete |
| trash-2 | secondary | danger | Delete |
| trash-2 | ghost | danger | Delete |

### Sizes

Three icon buttons at different sizes:

| Icon | Size | aria-label |
|------|------|------------|
| star | sm | Favorite |
| star | md | Favorite |
| star | lg | Favorite |

### States

Four icon button states:

| Icon | State | Props | aria-label |
|------|-------|-------|------------|
| map-pin | pressed | `pressed: true` | Pin |
| ban | disabled | `disabled: true` | Block |
| refresh-cw | loading | `loading: true` | Refresh |

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: Aura shell controls, Spark shell controls, generic
  toolbars, card actions, header actions, dialog close buttons, table row actions
- future follow-up: split `ToggleIconButton` only if parity review shows it
  deserves its own contract; coordinate with toolbar roving-focus work;
  badge overlay, icon-button group
- Glyph icon and loading spinner both resolve through the shared supporting-size mapping rather than a fixed absolute icon size
