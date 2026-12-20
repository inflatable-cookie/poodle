# ToastStack

Status: detailed contract

## 1. Purpose

- Component name: `ToastStack`
- Layer: `composites`
- Summary: a transient notification stack for low-interruption confirmations,
  warnings, and recoverable failures — renders a list of tone-styled toast
  articles with dismiss buttons, optional action affordances, and polite
  live-region posture
- In scope: toast ordering, title/message copy, optional action affordance,
  dismissal, tone-based styling (info/success/warning/danger) with a status icon, polite live-region posture, size-aware typography, density-aware
  spacing
- Out of scope: long-lived inline status, blocking errors, background queue
  persistence, system notification integration, auto-dismiss timers, operation
  lifecycle fields, promise helpers, progress anatomy

## 2. Anatomy

```text
[Stack .toast-stack]  <ul>
  └── [Toast .toast]  <li> (repeated)
        ├── [DismissButton .toast__dismiss]  <button>
        │     └── [Icon]  Icon primitive (name="x")
        ├── [StatusIcon .toast__icon]  <span aria-hidden="true">
        │     └── [Icon]  Icon primitive (tone icon)
        ├── [Copy .toast__copy]  <div>
        │     ├── [Title]  <strong>
        │     └── [Message]  <p> (optional)
        └── [Actions .toast__actions]  <div> (optional)
              └── [ActionButton]  Button primitive (variant="secondary")
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Stack | yes | `<ul>` container (native list semantics; `role="list"` is not permitted on `<section>`) | stack gap |
| Toast | yes | `<li>` (native list item; `role="listitem"` is not permitted on `<article>`) | border, background, elevation, radius |
| StatusIcon | yes | decorative tone icon in the first grid column, the same icons Callout uses for each tone (`info`, `check`, `triangle-alert`, `circle-x`); `aria-hidden`, since the tone is already announced | tone color |
| DismissButton | yes | absolute-positioned close button (x icon) | text-secondary, hover: text-primary |
| Copy | yes | title and optional message | layout only |
| Title | yes | `<strong>` toast heading | text-primary (inherited) |
| Message | no | `<p>` toast detail text | text-secondary, font-size 0.8125rem |
| Actions | no | container for action button(s) | layout only |
| ActionButton | no | `Button` primitive (variant="secondary") | (uses Button primitive tokens) |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `items` | `ToastItem[]` | `[]` | no | toast items to display |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl" \| null` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"chrome"` | no | semantic size offset from inherited presentation |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |
| `ariaLabel` | `string` | `"Notifications"` | no | accessible name for the stack section |

### Types

```typescript
type ToastTone = "info" | "success" | "warning" | "danger";

type ToastItem = {
  id: string;
  title: string;
  message?: string | null;
  tone?: ToastTone;
  actionLabel?: string | null;
};
```

### Controlled And Uncontrolled

- items list is externally driven; host owns add/remove logic and uniqueness
- same-id replacement updates copy, tone, and action in place
- no internal behavioral state beyond presence visuals

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| empty | `items` is empty | nothing rendered (empty section) |
| populated | `items` has entries | stack of toast articles |
| info | `tone="info"` (or undefined) | `info` icon in the info status colour |
| success | `tone="success"` | `check` icon in the success colour |
| warning | `tone="warning"` | `triangle-alert` icon in the warning colour |
| danger | `tone="danger"` | `circle-x` icon in the danger colour; `aria-live="assertive"` |

### Component States

No internal state. Toast list is externally managed.

### Behavior Machine

Behavior classification: styled-only (no machine)

Rendering and composition only, or interaction fully delegated to composed
Poodle primitives / native elements; no component-owned behavioral state
beyond plain props. Classified in the long-tail sweep.

## 5. Callbacks

| Callback | When It Fires | Signature | Notes |
|----------|---------------|-----------|-------|
| `onDismiss` | dismiss button clicked | `(id: string) => void` | host removes toast from items |
| `onAction` | action button clicked | `(id: string) => void` | host handles the action (e.g. navigate, retry) |

## 6. Accessibility

### Semantics

- Stack: `<ul>` with `aria-label`, `aria-live="polite"`, `aria-atomic="false"`.
  Native list semantics — an explicit `role="list"` on a `<section>` is an
  invalid role/element combination
- Toast: `<li>` with `aria-atomic="true"` (native list-item semantics)
- Toast live region: `aria-live="polite"` by default; `aria-live="assertive"`
  for `tone="danger"`
- Dismiss button: `aria-label="Dismiss {item.title}"`

### Keyboard

| Key | Behavior |
|-----|----------|
| `Tab` | navigates between dismiss buttons and action buttons |
| `Enter` / `Space` | activates focused button (dismiss or action) |

### Focus And Announcement

- focus entry: dismiss button of first toast, or action button if present
- focus ring: dismiss buttons draw the standard ring (`border-width-focus` solid `accent-focusRing`, offset `0.125rem`)
- transient notifications announce politely and avoid stealing focus
- danger toasts escalate to assertive announcement
- new rows and discrete settlement (title, message, or tone change) announce
  once. Reorder, policy change, retarget, and visual completion do not
  reannounce. Numeric progress never lives in the atomic toast copy.
- action-label replacement keeps focus on that action control. Removing the
  focused action moves focus to that row's dismiss control, then the next
  surviving row, then the previous row, then the still-connected element from
  which focus entered the stack. If focus has already left that action,
  removing it must not move focus.
- GPUI-native accessibility mapping notes: native danger rows project
  `NodeRole::Alert`; other native rows stay `ListItem`. That metadata is not a
  GPUI assistive-technology parity claim. GPUI must still preserve transient
  notification meaning and dismiss/action reachability even where there is no
  web-style live region.

## 7. Layout

### Sizing

- stack gap: `var(--poodle-space-stack-sm)`
- toast padding: `var(--poodle-space-panel-x)` (with extra 1.5rem on right for dismiss button)
- toast internal gap: `var(--poodle-space-stack-sm)` between rows and `var(--poodle-space-inline-md)` between the icon and the copy
- toast border-radius: `calc(var(--poodle-radius-surface) - 0.125rem)`
- dismiss button: 1.25rem x 1.25rem, positioned top-right (0.375rem inset)
- no bar down an edge: the icon is the toast's one tone mark

### Composition

- composes: `Button` primitive (for action buttons), `Icon` primitive (for dismiss x and the tone icon)
- parent expectations: positioned container (fixed/absolute) for toast overlay
- child expectations: none (self-contained)
- resizing rules: toasts fill container width

## 8. Token Usage — Exact Values

### Data Attributes

| Attribute | Element | Values |
|-----------|---------|--------|
| `data-tone` | toast `<article>` | `"info"`, `"success"`, `"warning"`, `"danger"` |
| `data-size` | stack `<section>` | `"xs"`, `"sm"`, `"md"`, `"lg"`, `"xl"` |
| `data-density` | stack `<section>` | `"compact"`, `"default"`, `"comfortable"` |

### Stack (`.toast-stack`)

| Property | Value |
|----------|-------|
| display | `grid` |
| gap | `var(--poodle-space-stack-sm)` |

### Toast (`.toast`)

| Property | Value |
|----------|-------|
| `--poodle-toast-tone` | `var(--poodle-color-status-info)` (default) |
| display | `grid` |
| grid-template-columns | `auto minmax(0, 1fr)` |
| gap | `var(--poodle-space-stack-sm) var(--poodle-space-inline-md)` |
| padding | `var(--poodle-space-panel-x)` |
| padding-right | `calc(var(--poodle-space-panel-x) + 1.5rem)` |
| border | `0.0625rem solid var(--poodle-style-surface-border)` |
| border-radius | `calc(var(--poodle-radius-surface) - 0.125rem)` |
| background | `var(--poodle-recipe-toast-stack-fill, var(--poodle-style-surface-floatingFill))` |
| box-shadow | `var(--poodle-recipe-toast-stack-shadow, var(--poodle-style-surface-shadow))` |
| position | `relative` |
| overflow | `hidden` |

### Toast Status Icon (`.toast__icon`)

| Property | Value |
|----------|-------|
| grid-column / grid-row | `1` / `1`; every other in-flow child sits in column `2` |
| display | `inline-flex` |
| align-items / justify-content | `center` |
| color | `var(--poodle-toast-tone)` |

### Tone Custom Property Values

| `data-tone` | `--poodle-toast-tone` |
|-------------|-------------------|
| `info` (default) | `var(--poodle-color-status-info)` |
| `success` | `var(--poodle-color-status-success)` |
| `warning` | `var(--poodle-color-status-warning)` |
| `danger` | `var(--poodle-color-status-danger)` |

### Dismiss Button (`.toast__dismiss`)

| Property | Value |
|----------|-------|
| position | `absolute` |
| top | `0.375rem` |
| right | `0.375rem` |
| display | `inline-flex` |
| align-items | `center` |
| justify-content | `center` |
| width | `1.25rem` |
| height | `1.25rem` |
| padding | `0` |
| border | `none` |
| border-radius | `var(--poodle-radius-sm)` |
| background | `transparent` |
| color | `var(--poodle-color-text-secondary)` |
| cursor | `pointer` |

#### Dismiss Button Hover

| Property | Value |
|----------|-------|
| color | `var(--poodle-color-text-primary)` |
| background | `color-mix(in srgb, var(--poodle-color-background-surface) 60%, transparent)` |

### Copy Container (`.toast__copy`)

| Property | Value |
|----------|-------|
| display | `grid` |
| gap | `0.25rem` |
| `strong`, `p` margin | `0` |

### Message Text (`.toast__copy p`)

| Property | Value |
|----------|-------|
| color | `var(--poodle-color-text-secondary)` |
| font-size | `var(--poodle-style-typography-toastBody-md-size)` (`0.8125rem`) |
| line-height | `var(--poodle-style-typography-body-lineHeightRatio)` (`1.5`) |

### Actions Container (`.toast__actions`)

| Property | Value |
|----------|-------|
| display | `flex` |
| justify-content | `flex-start` |

### Size Adjustments

Font sizes are the defaults of the `toastTitle.{size}.size` and
`toastBody.{size}.size` style type roles.

#### `data-size="xs"`

| Part | Property | Value |
|------|----------|-------|
| `.toast__dismiss` | width, height | `1rem` |
| `.toast__dismiss` | top, right | `0.25rem` |
| `.toast__copy strong` | font-size | `0.71875rem` |
| `.toast__copy p` | font-size | `0.6875rem` |

#### `data-size="sm"`

| Part | Property | Value |
|------|----------|-------|
| `.toast__dismiss` | width, height | `1.125rem` |
| `.toast__copy p` | font-size | `0.75rem` |

#### `data-size="md"` (default)

No overrides — uses base values.

#### `data-size="lg"`

| Part | Property | Value |
|------|----------|-------|
| `.toast__dismiss` | width, height | `1.5rem` |
| `.toast__dismiss` | top, right | `0.5rem` |
| `.toast__copy strong` | font-size | `0.9375rem` |
| `.toast__copy p` | font-size | `0.875rem` |

#### `data-size="xl"`

| Part | Property | Value |
|------|----------|-------|
| `.toast__dismiss` | width, height | `1.75rem` |
| `.toast__dismiss` | top, right | `0.5rem` |
| `.toast__copy strong` | font-size | `1rem` |
| `.toast__copy p` | font-size | `0.9375rem` |

### Density Adjustments

#### `data-density="compact"`

| Part | Property | Value |
|------|----------|-------|
| `.toast-stack` | gap | `var(--poodle-space-stack-sm)` |
| `.toast` | padding | `calc(var(--poodle-space-panel-x) * 0.75)` |
| `.toast` | padding-right | `calc(var(--poodle-space-panel-x) * 0.75 + 1.25rem)` |

#### `data-density="comfortable"`

| Part | Property | Value |
|------|----------|-------|
| `.toast-stack` | gap | `var(--poodle-space-stack-lg)` |
| `.toast` | padding | `calc(var(--poodle-space-panel-x) * 1.25)` |
| `.toast` | padding-right | `calc(var(--poodle-space-panel-x) * 1.25 + 1.75rem)` |

### Light Theme Overrides

None.

## 8a. Motion Policy

Items join and leave live-region and accessibility ownership immediately.
Motion never changes expiry, action, dismissal, or announcement timing.
Preloaded initial items paint settled without enter motion. Same-id field
replacement keeps the visual row and phase; it does not restart enter.

- `full`: keyed items may enter and exit with bounded opacity and translation.
- `reduced`: translation is removed; short opacity enter and exit remain.
- `frozen`: latest endpoints paint with no clock.

An exiting remnant is `aria-hidden`, inert, unfocusable, and excluded from hit
testing. Reorder, policy change, reversal, and visual completion do not
reannounce an item. Reusing a key before cleanup retargets the same remnant; a
new semantic item needs a new key.

When a dismissed toast owns focus, move focus synchronously to the equivalent
control on the next surviving item, then the previous item, then the still-
connected element from which focus entered the stack. If none exists, resume
ordinary host focus order. Only then retain any inert visual remnant.

## 9. Svelte Notes

- `data-size` attribute on stack reflects the resolved size
- `data-density` attribute on stack reflects resolved density (`compact`, `default`, `comfortable`)
- uses `createEventDispatcher` for `dismiss` and `action` events
- uses `Button` primitive (variant="secondary") for action buttons
- uses `Icon` primitive (name="x") for dismiss button icon
- toast tone set via `data-tone` attribute and `--poodle-toast-tone` CSS custom property
- items keyed by `item.id` in `{#each}` block; same-id field replacement
  updates the retained item without changing presence phase
- action-label swaps keep the focused action; removing the focused action
  restores focus through dismiss → next → previous → entered-from. Removing
  an action after focus has left it must not steal focus.
- `ToastItem` and `ToastTone` types imported from shared `types.ts`
- resolves size via `resolveSemanticControlSize` from inherited `getUiPresentation`
- resolves density via `getUiPresentation` store

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::composites::toast_stack`
- spec struct: `ToastStackSpec` with items, size, density
- GPUI still draws the left accent bar until the native sweep task (poodle#387 changed the web look)
- danger toasts set `NodeRole::Alert`; other toasts stay `ListItem`. This is
  renderer-role metadata, not GPUI assistive-technology proof.
- presence is renderer-owned: the host owns the item list, timers, and the
  completion report, while `poodle_render::ToastStackPresence` decides every
  phase. The renderer reconciles the host-held ledger against the semantic
  items under the effective motion policy, so preloaded rows paint settled, a
  same-id replacement keeps its row and phase, a new row enters, and a removed
  row leaves an exit remnant at the tail.
- the enter and leave treatments are bounded opacity/translation clocks under
  `full`; GPUI applies the translation as a relative-position inset, so the
  row really moves. Under `reduced` the translation is dropped and only the
  short opacity phase remains; under `frozen` nothing runs (the endpoint
  paints immediately and a removed row drops with no remnant).
- the exit remnant is inert paint: it declares `NodeA11y::hidden`, owns no
  focus stop, cursor, hover/active restyle, or activation, and drops its
  semantic id, so it leaves live-region, accessibility, focus, and hit-test
  ownership the moment its item leaves the semantic list.

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] all props have the same meaning and defaults
- [ ] event names and payloads match
- [ ] ToastItem type matches
- [ ] tone mapping matches (info/success/warning/danger)
- [ ] aria-live escalation for danger tone matches
- [ ] dismiss button aria-label includes toast title
- [ ] same-id field replacement keeps row and phase
- [ ] native danger role is `Alert`; non-danger stays `ListItem`

### Tier 2: Visual Parity

- [ ] all five sizes visually match per size table
- [ ] status icon per tone matches (no accent bar)
- [ ] tone color treatment matches (icon colour)
- [ ] elevation and background treatment match
- [ ] dismiss button placement matches
- [ ] density spacing matches

### Tier 3: Implementation Freedom

- [ ] rendering internals stay internal
- [ ] interpolation mechanism may differ within the shared policy, semantic
  identity, endpoint, inert-remnant, focus, announcement, and cleanup contract

## 12. Specimen Definitions

### Interactive Stack

| Label | Props / Config | Expected Visual |
|-------|---------------|-----------------|
| Success toast | `title="Changes saved"`, `message="Your settings have been updated."`, `tone="success"` | Toast with success styling, dismiss affordance |
| Info toast with action | `title="New version available"`, `message="Update to v2.1 for the latest features."`, `tone="info"`, `actionLabel="Update"` | Toast with info styling, action button, dismiss affordance |
| Warning toast | `title="Rate limit warning"`, `message="You are approaching your API limit."`, `tone="warning"` | Toast with warning styling, dismiss affordance |
| Same-id settle | One id replaces pending copy/tone with settled success; toast copy has no percent | Same visual row; no fresh enter |

The specimen includes an "Add toast" button that appends new toasts cycling
through info, success, warning, and danger tones. Dismiss and action handlers
remove toasts from the stack. Toasts are rendered in a stacked layout within
a positioned container.
