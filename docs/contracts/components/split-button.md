# SplitButton

Status: detailed contract

## 1. Purpose

- Component name: `SplitButton`
- Layer: `foundation`
- Summary: a compound action control that pairs a primary button with a dropdown
  menu toggle for secondary actions
- In scope: variant, tone, and size parity with Button (the full `ButtonTone`
  set: default/danger/success/warning), dropdown menu with items and
  separators, keyboard navigation, loading state, disabled state, submit/reset
  semantics on the primary action half, and automatic vertical flipping within
  the nearest scrollable boundary
- Out of scope: nested submenus, icon-only split buttons, toggle/checkbox menu
  items

## 2. Anatomy

```text
[Root .split-button]  <div>
  ├── [Primary .split-button__primary]  <button>
  │   ├── [Spinner] (conditional, when loading)
  │   └── [Label (default slot)]
  ├── [Divider .split-button__divider]  <span>
  ├── [Toggle .split-button__toggle]  <button>
  │   └── [Chevron .split-button__chevron]  <svg>
  └── [Menu .split-button__menu]  <div role="menu"> (conditional, when open)
      ├── [Item .split-button__item]  <button role="menuitem"> (repeated)
      └── [Separator .split-button__separator]  <div role="separator"> (optional)
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | inline-flex container establishing variant CSS vars | border-radius, position |
| Primary | yes | main action button | background, border, color, typography, height, padding |
| Divider | yes | visual separator between halves | width, background, height |
| Toggle | yes | dropdown trigger button | background, border, color, height, width |
| Chevron | yes | directional indicator in toggle | width, height |
| Menu | no | floating dropdown panel | position, border, radius, background, shadow, z-index |
| Item | no | menu action entry | padding, height, border-radius, color, typography |
| Separator | no | visual divider between menu items | height, margin, background |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `variant` | `"primary" \| "secondary" \| "ghost"` | `"secondary"` | no | appearance family |
| `tone` | `ButtonTone` | `"default"` | no | intent modifier; `ButtonTone` is defined in `../004-shared-control-types.md` (`default \| danger \| success \| warning`); every tone composes with every variant |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"control"` | no | semantic size offset from inherited presentation |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |
| `type` | `"button" \| "submit" \| "reset"` | `"button"` | no | native button type for the primary action half |
| `items` | `MenuItem[]` | — | yes | dropdown menu entries |
| `disabled` | `boolean` | `false` | no | disables entire control |
| `loading` | `boolean` | `false` | no | shows spinner in primary half, disables control |
| `ariaLabel` | `string \| null` | `null` | no | accessible name for primary button |
| `menuAriaLabel` | `string` | `"More actions"` | no | accessible name for toggle button |
| `dismissOnOutsideInteract` | `boolean` | `true` | no | outside dismissal: a mousedown outside the button and menu closes the menu |

### MenuItem Type

```typescript
type MenuItem = {
  value: string;
  label: string;
  disabled?: boolean;
  kind?: "action";
} | {
  kind: "separator";
};
```

### Slots

| Slot | Purpose |
|------|---------|
| default | primary button label content |

### Controlled And Uncontrolled

- Menu open/close is internally managed
- No controlled open prop

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| default | resting | variant-specific fill and text; 1px transparent border box, no shadow except the accent-edge/dangerEdge hairline on primary fills that would vanish into the page |
| hover (primary) | pointer enters primary half | `background: var(--poodle-split-fill-hover)`; border stays transparent |
| hover (toggle) | pointer enters toggle half | `background: var(--poodle-split-fill-hover)`; border stays transparent |
| active | press on either half | `background` shifts to the active fill, at least as strong as hover; secondary default uses `--poodle-style-control-fillActive`, toned secondary uses the 32% status fill, ghost halves take `--poodle-style-control-fillActive` |
| focus | keyboard focus on either half | standard focus ring |
| menu open | toggle clicked or keyboard opens | menu panel visible below root by default, or above when lower space is constrained |
| disabled | `disabled=true` or `loading=true` | `opacity: state-opacity-disabled`, `cursor: not-allowed` |
| loading | `loading=true` | spinner in primary half, control disabled |

### Behavior Machine

Behavior classification: adapter-owned interaction (long-tail sweep)

Menu open/dismiss (now on the dismissable-layer stack); item activation via
shared menu-list machinery. Outside dismissal is guarded by
`dismissOnOutsideInteract` (default `true`).

## 5. Callbacks

| Callback | When It Fires | Payload | Notes |
|----------|---------------|---------|-------|
| `onClick` | primary button activated | `MouseEvent` | suppressed while disabled or loading; native form submission still occurs when `type="submit"` |
| `onAction` | menu item selected | `string` | called after menu closes |

## 6. Accessibility

### Semantics

- Root: no semantic role (presentational container)
- Primary button: native `<button>`, `type` from prop, `aria-label` from prop
- Toggle button: native `<button>`, `aria-label` from menuAriaLabel, `aria-haspopup="true"`, `aria-expanded`
- Menu: `role="menu"`
- Items: `role="menuitem"`, `aria-disabled` when item disabled
- Separators: `role="separator"`

### Keyboard

| Key | Behavior |
|-----|----------|
| `Enter` / `Space` | activates focused button or menu item; primary action participates in native form submission when `type="submit"` |
| `ArrowDown` | opens menu from toggle; moves focus to next item in menu |
| `ArrowUp` | moves focus to previous item in menu |
| `Home` | moves focus to first enabled menu item |
| `End` | moves focus to last enabled menu item |
| `Escape` | closes menu, returns focus to toggle |
| `Tab` | moves focus out of component, closes menu |

### Focus And Announcement

- focus entry: primary button or toggle receives visible focus ring
- menu open: first menu item receives focus
- the toggle button is the invoker for the [web focus return rule](../002-anchored-overlays.md#web-focus-return)

## 7. Layout

### Sizing

- Root: `width: fit-content`, halves stretch vertically
- Primary half: `min-width: 4rem`, `padding: 0 space-control-x`
- Toggle half: `width: 2rem`, `padding: 0`
- Menu: `min-width: 12rem`, positioned absolutely below root by default, flips
  above when the nearest scrollable ancestor or viewport has less space below
  than above

### Composition

- parent expectations: toolbars, action bars, form actions
- child expectations: label text in primary, menu items via prop
- resizing: width auto-fits content

## 8. Token Usage — Exact Values

### CSS Custom Properties (variant system)

| Var | Secondary (default) | Primary | Ghost |
|-----|---------------------|---------|-------|
| `--poodle-split-fill` | `var(--poodle-style-control-fill)` | `var(--poodle-color-accent-base)` | `transparent` |
| `--poodle-split-fill-hover` | `var(--poodle-style-control-fillHover)` | `var(--poodle-color-accent-hover)` | `var(--poodle-style-control-fillHover)` |
| `--poodle-split-fill-active` | `var(--poodle-style-control-fillActive)` | `var(--poodle-color-accent-active)` | `var(--poodle-style-control-fillActive)` |
| `--poodle-split-border` | `transparent` | `transparent` | `transparent` |
| `--poodle-split-shadow` | `none` | edge hairline in `accent-edge` | `none` |
| `--poodle-split-text` | `var(--poodle-color-text-primary)` | `var(--poodle-color-accent-on)` | `var(--poodle-color-text-primary)` |

A pressed primary half reads `accent-active`. Primary halves carry the edge
hairline in `accent-edge`, or `status-dangerEdge` for primary danger; the
border box stays transparent in every variant and tone. A toned primary reads
its status `SolidHover` fill on hover and `SolidActive` when pressed.

### Tone: danger

| Selector | `--poodle-split-fill` | `--poodle-split-border` | `--poodle-split-text` | `--poodle-split-shadow` |
|----------|--------------------|----------------------|--------------------|----------------------|
| `[data-tone="danger"]` (secondary base) | `color-mix(in srgb, var(--poodle-color-status-danger) 16%, var(--poodle-color-background-surface))` | `transparent` | `var(--poodle-color-text-primary)` | `none` |
| `[data-variant="primary"][data-tone="danger"]` | `var(--poodle-color-status-dangerSolid)` | `transparent` | `var(--poodle-color-status-dangerOn)` | edge hairline in `status-dangerEdge` |
| `[data-variant="ghost"][data-tone="danger"]` | `transparent` | `transparent` | `var(--poodle-color-status-danger)` | `none` |

### Tone: success and warning

Both are status tones derived from the danger structure above with
`status-success` / `status-warning` substituted for `status-danger` throughout —
fill, border, text, and shadow, for each of `primary`, `secondary`, and `ghost`.
Primary success and warning read `status-successSolid` / `warningSolid` with
`successOn` / `warningOn` text, draw no edge and no shadow. Secondary status
tones keep the 16% status fill and transparent border, with Button's toned
secondary states: 24% status into `color.background.surface` on hover and 32%
on active. See the status-tone derivation rule in
`../004-shared-control-types.md`.

### Root

| Property | Value |
|----------|-------|
| `position` | `relative` |
| `display` | `inline-flex` |
| `align-items` | `stretch` |
| `width` | `fit-content` |
| `border-radius` | `var(--poodle-radius-control)` |

### Primary and Toggle (shared)

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `justify-content` | `center` |
| `height` | `var(--poodle-size-control-height)` |
| `border` | `0.0625rem solid var(--poodle-split-border)` |
| `background` | `var(--poodle-split-fill)` |
| `color` | `var(--poodle-split-text)` |
| `cursor` | `pointer` |
| `font-family` | `var(--poodle-typography-label-family)` |
| `font-size` | `var(--poodle-split-button-font-size)` |
| `font-weight` | `var(--poodle-typography-label-weight)` |
| `letter-spacing` | `0.01em` |
| `line-height` | `var(--poodle-typography-label-lineHeightTight)` |
| `transition` | `background, border-color` at `motion-duration-interaction motion-easing-standard` |

### Size adjustments

Per-size values drive `--poodle-split-button-height`, `--poodle-split-button-font-size`, `--poodle-split-button-toggle-width-base`, and `--poodle-split-button-chevron-size`. The font-size column gives the default values of the per-size `compactControlLabel` roles.

| Size | height | font-size | toggle-width-base | chevron-size |
|------|--------|-----------|-------------------|--------------|
| `xs` | `1.5rem` | `0.6875rem` | `1.75rem` | `0.625rem` |
| `sm` | `1.75rem` | `0.75rem` | `1.875rem` | `0.6875rem` |
| `md` | `2.25rem` | `0.8125rem` | `2rem` | `0.75rem` |
| `lg` | `2.75rem` | `0.875rem` | `2.25rem` | `0.8125rem` |
| `xl` | `3.25rem` | `0.9375rem` | `2.5rem` | `0.875rem` |

The base shared rule sets `height: var(--poodle-size-control-height)`, `font-size: var(--poodle-typography-label-size)`, `toggle-width-base: 2rem`, and `chevron-size: 0.75rem`; the per-size rows above override these.

### Density variants

| Density | `gap` |
|---------|-------|
| `compact` | `0` |
| `comfortable` | `0` |

Note: Both density variants set `gap: 0` on the root, removing the default spacing between the primary and toggle halves. The `default` density uses the standard root layout without an explicit gap override.

### Primary half

| Property | Value |
|----------|-------|
| `gap` | `var(--poodle-space-inline-sm)` |
| `min-width` | `4rem` |
| `padding` | `0 var(--poodle-space-control-x)` |
| `border-right` | `0` |
| `border-radius` | `var(--poodle-radius-control) 0 0 var(--poodle-radius-control)` |

### Toggle half

| Property | Value |
|----------|-------|
| `width` | `2rem` |
| `padding` | `0` |
| `border-left` | `0` |
| `border-radius` | `0 var(--poodle-radius-control) var(--poodle-radius-control) 0` |

### Divider

| Property | Value |
|----------|-------|
| `width` | `0.0625rem` |
| `background` | `color-mix(in srgb, var(--poodle-split-text) 22%, transparent)` |
| `align-self` | `center` |
| `height` | `60%` |

### Chevron

| Property | Value |
|----------|-------|
| `width` | `0.75rem` |
| `height` | `0.75rem` |

### Spinner

Primary-half loading uses the shared [`Spinner`](./spinner.md) primitive with
`variant="ring"`, `size="sm"`, and `tone="current"`, wrapped by
`.split-button__spinner` for alignment.

### Hover (not disabled)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-split-fill-hover)` |

### Active (not disabled)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-split-fill-active)` |

### Focus

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `0.125rem` |

### Disabled

| Property | Value |
|----------|-------|
| `cursor` | `not-allowed` |
| `opacity` | `var(--poodle-state-opacity-disabled)` |

### Menu

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `top` | `calc(100% + 0.375rem)` by default |
| `bottom` | `calc(100% + 0.375rem)` when flipped upward |
| `left` | `0` |
| `z-index` | `var(--poodle-overlay-z-menu)` |
| `min-width` | `12rem` |
| `padding` | `0.25rem` |
| `border` | `0.0625rem solid var(--poodle-style-surface-border)` |
| `border-radius` | `var(--poodle-radius-surface)` |
| `background` | `var(--poodle-recipe-split-button-menu-fill, var(--poodle-style-surface-floatingFill))` |
| `box-shadow` | `var(--poodle-recipe-split-button-menu-shadow, var(--poodle-style-surface-shadow))` |
| `overflow-y` | `auto` |
| `max-height` | measured from available space inside the nearest scrollable boundary |

### Item

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `align-items` | `center` |
| `width` | `100%` |
| `min-height` | `var(--poodle-size-control-height)` |
| `padding` | `var(--poodle-space-control-y) var(--poodle-space-control-x)` |
| `border` | `0` |
| `border-radius` | `calc(var(--poodle-radius-control) - 0.125rem)` |
| `background` | `transparent` |
| `color` | `var(--poodle-color-text-primary)` |
| `cursor` | `pointer` |
| `font` | `inherit` |
| `font-size` | `var(--poodle-typography-label-size)` |
| `text-align` | `left` |

### Item hover

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-split-button-item-hover-fill, var(--poodle-style-control-fillHover))` |

### Item focus-visible

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-split-button-hover-focus-item-fill, var(--poodle-style-selection-itemFill))` |
| `outline` | `none` |

### Item pressed

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-split-button-item-active-fill, var(--poodle-style-control-fillActive))` |

### Separator (menu)

| Property | Value |
|----------|-------|
| `width` | `100%` |
| `height` | `0.0625rem` |
| `margin` | `0.25rem 0` |
| `background` | `color-mix(in srgb, var(--poodle-color-border-subtle) 72%, transparent)` |

## 9. Svelte Notes

- Uses CSS custom properties (`--poodle-split-fill`, etc.) for the variant system
- `data-variant`, `data-tone`, `data-size`, `data-density`, `data-open` data attributes on root
- `data-density` — resolved density value (`compact`, `default`, or `comfortable`)
- Menu state managed via internal `$state(false)` boolean
- Click-outside handler closes menu
- Menu measures the nearest scrollable boundary and flips upward when needed
- `MenuItem[]` prop drives menu rendering; separators rendered as dividers
- Chevron rotates 180deg when menu is open via CSS transform

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::components::split_button`
- Spec struct: `SplitButtonSpec` in primitives crate
- Component struct: `PoodleSplitButton` in components crate
- Menu positioning: GPUI must calculate absolute position relative to root
- Variant CSS var system maps to Rust enum with computed color values
- Divider height percentage (60%) must be calculated from actual control height

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] variant and size props produce matching visual output
- [ ] primary click calls `onClick`, item selection calls `onAction`
- [ ] keyboard navigation matches (ArrowDown/Up, Home/End, Enter/Space, Escape)
- [ ] disabled and loading states suppress interaction
- [ ] menu ARIA roles match (menu, menuitem, separator)

### Tier 2: Visual Parity

- [ ] all three variant color schemes plus danger tone combinations match exactly
- [ ] all five sizes match (height, font-size)
- [ ] divider appearance matches (22% text opacity, 60% height)
- [ ] menu panel appearance matches (border, radius, background, shadow)
- [ ] item hover matches `--poodle-style-control-fillHover`; focus-visible reads `--poodle-style-selection-itemFill` after the recipe hook
- [ ] all variant borders stay transparent; no shadow except the primary accent-edge/dangerEdge hairline
- [ ] hover is always stronger than rest; secondary default active uses control fillActive, toned secondary uses Button's 24% hover / 32% active mixes
- [ ] focus ring matches
- [ ] shared spinner sizing, tone, and alignment match

### Tier 3: Implementation Freedom

- [ ] menu open/close animation is platform-owned
- [ ] click-outside detection method is platform-owned
- [ ] transition timing is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| Menu animation | GPUI may not support CSS transitions for menu reveal | allowed | match where possible |
| Click-outside detection | platform-specific event handling | allowed | same behavioral result |
| GPUI still draws the darker border, highlight/drop shadow and old success/warning shadows | the web look changed in the design sweep (poodle#391); native follows in a later task | allowed | bring `packages/render` to the flat fills, transparent borders and edge hairlines above |

## 13. Specimen Definitions

### Group: Primary variant

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Primary variant | `variant="primary"`, `items=[Save as draft, Save as template, (separator), Discard changes]`, label "Save" | Primary-filled split button with chevron toggle; clicking toggle reveals menu with three items and one separator |

### Group: Secondary variant

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Secondary variant | `variant="secondary"`, `items=[Export as CSV, Export as JSON, Export as PDF]`, label "Export" | Secondary-styled split button; menu shows three export options without separators |

### Group: Danger tone

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Danger tone | `tone="danger"`, `items=[Delete selected, Delete all]`, label "Delete" | Danger-tinted split button (danger fill and text, no border); menu shows two destructive actions |

### Group: Loading state

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Loading state | `variant="primary"`, `loading=true`, label "Saving..." | Spinner visible in primary half; entire control disabled and non-interactive |

### Group: Disabled

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Disabled | `variant="secondary"`, `disabled=true`, label "Save" | Reduced opacity; cursor not-allowed; no interaction possible |

### Group: Last action

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Last action | (reactive display) | Text showing the last triggered action from primary click or menu item selection; confirms callback wiring |

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: toolbars, action bars, form submission groups
- future follow-up: icon support in menu items, nested submenus
