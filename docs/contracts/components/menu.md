# Menu

Status: detailed contract

## 1. Purpose

- Component name: `Menu`
- Layer: `foundation`
- Summary: a triggered command list overlay for actions, toggles, or grouped
  choices
- In scope: trigger/menu relationship, item semantics (action, checkbox, radio,
  separator), disabled items, shortcut labels, cascading submenus
  (`children`), focus movement, dismissal, placement
- Out of scope: arbitrary form content, multi-panel palettes, menu bars

## 2. Anatomy

```text
[Root .menu]  <div>
  ├── [Trigger .menu__trigger]  <div role="button"> (wraps trigger snippet;
  │                             roleless in interactive trigger mode)
  └── [Overlay .menu__overlay]  <div role="menu">
        └── [Item .menu__item | Separator .menu__separator]...
              └── [Meta .menu__meta] (optional shortcut label)
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | menu host, position context | relative positioning |
| Trigger | yes | opens the menu | button tokens, focus ring, optional aria label |
| Overlay | conditional | floating command list | surface, elevation, border, radius |
| Item | yes | actionable or selectable row | text, hover, focus, disabled state |
| Meta | no | shortcut label column | secondary text, code font |
| Separator | no | groups item clusters | border, spacing |
| Submenu anchor | conditional | `position: relative` wrapper around each non-separator item hosting its flyout | relative positioning |
| Submenu indicator | conditional | `›` glyph in the meta column of a submenu parent | secondary text |
| Submenu flyout | conditional | nested menu surface, viewport-positioned beside its parent row | same surface tokens as Overlay |

## 3. Props And Inputs

### Snippets

| Snippet | Purpose |
|------|---------|
| `trigger` | named snippet for custom trigger content; wrapped in `<div class="menu__trigger">`, which is the button unless `triggerIsInteractive` is set (see "Trigger Modes") |

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `items` | `MenuItem[]` | — | yes | menu item model |
| `open` | `boolean \| null` | `null` | no | controlled open state; null = uncontrolled |
| `defaultOpen` | `boolean` | `false` | no | uncontrolled initial state |
| `placement` | `OverlayPlacement` | `"bottom-start"` | no | overlay placement hint |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"chrome"` | no | semantic size offset from inherited presentation |
| `density` | `"compact" \| "default" \| "comfortable" \| null` | `null` | no | explicit density override for item spacing; when null, resolves from inherited presentation |
| `dismissOnOutsideInteract` | `boolean` | `true` | no | outside dismissal: a mousedown outside the trigger and overlay closes the menu |
| `ariaLabel` | `string \| null` | `null` | no | menu label when item set needs one |
| `triggerAriaLabel` | `string \| null` | `null` | no | accessible label for the trigger wrapper, useful for icon-only triggers; unused in interactive trigger mode, where the real control names itself |
| `onOpenChange` | `(open: boolean) => void` | `undefined` | no | called when the menu opens or closes |
| `onAction` | `(value: string) => void` | `undefined` | no | called when an actionable item commits |
| `onSurfaceGeometryChange` | `(change: OverlaySurfaceGeometryChange) => void` | `undefined` | no | web-only, host-neutral viewport snapshot stream for every private surface owned by this Menu |

### Type Definitions

```
MenuItem: {
  value: string;
  label: string;
  kind?: "action" | "checkbox" | "radio" | "separator";
  disabled?: boolean;
  checked?: boolean;
  shortcutLabel?: string;
  tone?: "default" | "danger";
  children?: MenuItem[];
}
```

`OverlayPlacement` is defined in `../004-shared-control-types.md` (all 12 placements). Not restated here.

### Trigger Modes (web adapters)

Web adapters accept `triggerIsInteractive` as a discriminating prop with two
compile-time shapes. Native hosts own their trigger and do not need this
DOM-only switch.

- **Default mode** (`triggerIsInteractive` absent or `false`): `trigger` is a
  zero-argument Svelte snippet / React node. The wrapper owns `role="button"`,
  the tab stop, the opening keys, `aria-expanded` and `triggerAriaLabel`. Use
  this for plain text or other non-interactive content.
- **Interactive mode** (`triggerIsInteractive: true`): `trigger` is a
  state-aware render: `Snippet<[MenuTriggerState]>` in Svelte,
  `(state: MenuTriggerState) => ReactNode` in React. Compose one natively
  clickable control, such as `IconButton` or `Button`, and apply both state
  fields to it. The wrapper has no role, tab stop, label or disclosure ARIA. It
  observes bubbled clicks and `Arrow Down`; `Enter` and `Space` reach it as the
  control's own click.

```
MenuTriggerState: {
  expanded: boolean;   // aria-expanded
  hasPopup: "menu";    // aria-haspopup
}
```

`IconButton` takes these as `expanded` and `hasPopup`; `Button` takes
`ariaExpanded` and the native `aria-haspopup` attribute.

TypeScript accepts a zero-argument Svelte snippet in interactive mode, so a
trigger that drops the state gets no type error and exposes no disclosure
semantics.

### Controlled And Uncontrolled

- controlled: `open` (boolean) plus `onOpenChange(open)`
- uncontrolled: `open` is null, uses `defaultOpen` as initial state
- selection/check state lives in `items` and remains externally owned

## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| closed | default | overlay hidden |
| open | open state true | overlay visible below/above trigger |
| highlight | hover or keyboard focus on item | item background highlight |
| checked | item model marks `checked` | visible checked indicator |
| disabled | item model marks `disabled` | muted non-interactive item, reduced opacity |

### Component States

Open/closed state and current highlighted item index are required.

### Behavior Machine

Behavior classification: machine-backed (`menuTransition` in
`@inflatable-cookie/poodle-core`)

Menu overlay machine shared by Menu and ContextMenu. Item navigation is
core machinery (`menuListNavigate`, `menuNavigableItems`,
`menuListCanActivate`): wrapping disabled-skip next/prev, enabled-boundary
first/last, separator exclusion, activation guards. The MenuSurface adapter
owns focus calls and rendering. Typeahead is not part of the current
behavior (the Svelte implementation is the parity authority).

- States: `closed` | `open`; open state controllable
- Events: `TOGGLE` (trigger click), `OPEN` (Enter/Space/ArrowDown on
  trigger; contextmenu / Shift+F10 for ContextMenu), `CLOSE`, `ESCAPE` and
  `OUTSIDE_INTERACT` (dismissable-layer stack), `ACTION { value }` (item
  activation)
- Transitions: `ACTION` emits `emitAction(value)` then closes with
  `emitOpenChange(false)`; escape/outside close via the layer stack
  (innermost-first); the outside-interaction path is guarded by
  `dismissOnOutsideInteract` (default `true`). The machine emits no focus
  effect. The Menu adapter moves focus to the trigger before `onAction`, and
  restores it when its open state actually closes, which covers controlled and
  programmatic closes (see "Focus And Announcement").
- Effects: `emitOpenChange`, `emitAction`, `focusFirstItem` (executed after
  the surface renders and is positioned)
- Machinery dependencies: dismissable-layer stack; anchor positioning via
  the core `resolveOverlayPosition` machinery.

## 5. Callbacks

| Prop | When It Fires | Payload | Notes |
|-------|---------------|---------|-------|
| `onOpenChange` | menu opens or closes | `boolean` | trigger and dismissal driven |
| `onAction` | actionable item commits | `string` | disabled and separator rows never fire |
| `onSurfaceGeometryChange` | a root or submenu surface is positioned, moves, changes visibility, or unmounts | `OverlaySurfaceGeometryChange` | each mounted surface has an independent opaque id |

## 6. Accessibility

### Semantics

- Trigger, default mode: the wrapper has `role="button"` and `aria-expanded`
  reflecting open state
- Trigger, interactive mode: the wrapper is roleless and untabbable; the one real
  control inside it carries `aria-haspopup="menu"` and `aria-expanded`
- Overlay: `role="menu"`, `aria-label` when provided
- Items: `role="menuitem"` for action kind, `role="menuitemcheckbox"` for
  checkbox kind, `role="menuitemradio"` for radio kind
- Item names: every non-separator item exposes `aria-label` set to exactly its
  required `item.label`, the same text users see; the explicit attribute keeps
  the name stable for bounded serializers. Shortcut, check, and submenu
  metadata stay `aria-hidden` and never contribute to the name. Separators
  remain structural and unnamed.
- Checked items: `aria-checked` attribute reflecting `checked` state
- Disabled items: `aria-disabled="true"`
- Shortcut labels: supplemental descriptive text within the item

### Keyboard

| Key | Behavior |
|-----|----------|
| `Enter` or `Space` | opens menu from trigger; activates focused item when open |
| `Arrow Down` | opens menu from trigger; moves highlight to next enabled item |
| `Arrow Up` | moves highlight to previous enabled item |
| `Home` | moves to first enabled item |
| `End` | moves to last enabled item |
| `Escape` | closes menu and restores focus to trigger |
| `Arrow Right` | on a submenu parent: opens the flyout and focuses its first enabled item |
| `Arrow Left` | inside a flyout: closes it and restores focus to the parent item |
| character keys | optional typeahead over enabled items |

### Submenus

- An item with a non-empty `children` array renders as a submenu parent:
  `data-kind="submenu"`, `aria-haspopup="menu"`, `aria-expanded` reflecting
  flyout state, and a `›` indicator in the meta column.
- The flyout opens on pointer hover, `Arrow Right`, `Enter`, `Space`, or
  click; hovering any sibling item closes it. Parents never emit `onAction`
  themselves — only leaf items activate, and a leaf action closes the whole
  menu through the root machine.
- The flyout is a nested menu surface anchored at the parent item's right
  edge (`top` aligned to the parent row minus the overlay padding). When it
  would overflow the right viewport edge it flips to the parent's left edge.
  It shifts vertically inside an 8px viewport inset and constrains its height
  with scrolling when its items exceed the viewport. Focused items scroll into
  view. It follows parent layout, scrolling and viewport resize, and hides when
  its owning row is clipped.
- Nesting is recursive: flyout items may themselves carry `children`.

### Focus And Announcement

- focus entry: trigger participates in tab order; opening moves active item
  focus into the menu
- focus exit: every close returns focus to the root trigger when focus is still
  in the menu or a submenu, or has fallen to `body`. In interactive mode that is
  the real control, not the wrapper. Focus that the user, `onAction` or
  `onOpenChange` has moved elsewhere stays there.
- an outside press restores only after the browser has focused whatever was
  pressed, so a pressed control keeps focus
- the trigger already holds focus when `onAction` runs, so a Dialog opened there
  records the trigger as its own return target, even when a controlled host
  closes the menu in a later update
- if the menu is still open after `onAction` and the host has not moved focus,
  focus goes back to the activated item, so a refused close keeps the menu usable
- an opening key pressed on the trigger of an open menu focuses its first item
- auto-repeat from a held `Enter` or `Space` does not reopen the menu after it
  activates an item
- live-region behavior: none; item kind, checked state, and disabled state must
  be exposed through menu semantics
- GPUI-native accessibility mapping notes: GPUI must expose the menu as a
  navigable command list with highlighted-item movement, checked state, and
  focus restoration rather than as a plain stacked container

## 7. Layout

### Sizing

- Overlay min-width: 14rem
- Overlay width may fit content beyond min-width
- Cascading flyouts constrain their height to the viewport and scroll internally

### Composition

- parent expectations: toolbar actions, field affordances, shell actions
- child expectations: menu items and separators only in this baseline
- resizing rules: shortcut columns and selection indicators align consistently
  via grid layout

## 8. Token Usage — Exact Values

Rendering style roles: the menu surface reads the floating surface roles. Items rest transparent and read `--poodle-style-control-fillHover` on hover, and the submenu-open and selected states keep the selection roles.

### Root `.menu`

| Property | Value |
|----------|-------|
| `position` | `relative` |
| `display` | `inline-flex` |

### Trigger `.menu__trigger`

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |

### Trigger — focus-visible

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `0.125rem` |

### Overlay `.menu__overlay`

| Property | Value |
|----------|-------|
| `position` | `absolute` |
| `z-index` | `var(--poodle-overlay-z-menu)` |
| `min-width` | `14rem` |
| `padding` | `0.25rem` |
| `border` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-default) 72%, transparent)` |
| `border-radius` | `var(--poodle-radius-surface)` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-elevated) 98%, var(--poodle-color-background-panel))` |
| `box-shadow` | `var(--poodle-elevation-overlay)` |

### Overlay — placement: bottom-start (default)

| Property | Value |
|----------|-------|
| `top` | `calc(100% + 0.375rem)` |
| `left` | `0` |

### Overlay — placement: bottom-end

| Property | Value |
|----------|-------|
| `top` | `calc(100% + 0.375rem)` |
| `left` | `auto` |
| `right` | `0` |

### Overlay — placement: top-start

| Property | Value |
|----------|-------|
| `bottom` | `calc(100% + 0.375rem)` |
| `left` | `0` |

### Overlay — placement: top-end

| Property | Value |
|----------|-------|
| `bottom` | `calc(100% + 0.375rem)` |
| `left` | `auto` |
| `right` | `0` |

### Item `.menu__item`

| Property | Value |
|----------|-------|
| `display` | `grid` |
| `grid-template-columns` | `minmax(0, 1fr) auto` |
| `align-items` | `center` |
| `width` | `100%` |
| `min-height` | `2rem` |
| `padding` | `0.375rem 0.5rem` |
| `border` | `0` |
| `border-radius` | `calc(var(--poodle-radius-control) - 0.125rem)` |
| `background` | `transparent` |
| `color` | `var(--poodle-color-text-primary)` |
| `cursor` | `pointer` |
| `font` | `inherit` |
| `font-size` | `0.875rem` |
| `text-align` | `left` |

### Item — hover / focus

| Property | Value |
|----------|-------|
| `background` | `color-mix(in srgb, var(--poodle-color-accent-base) 16%, transparent)` |
| `outline` | `none` |

### Item — destructive tone

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-color-status-danger)` |
| `background` | `color-mix(in srgb, var(--poodle-color-status-danger) 14%, transparent)` on hover/focus |

### Item — disabled

| Property | Value |
|----------|-------|
| `cursor` | `not-allowed` |
| `opacity` | `var(--poodle-state-opacity-disabled)` |

### Meta `.menu__meta`

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-color-text-secondary)` |
| `font-family` | `var(--poodle-typography-code-family)` |
| `font-size` | `var(--poodle-style-typography-menuMeta-md-size)` (`0.6875rem`) |

### Separator `.menu__separator`

| Property | Value |
|----------|-------|
| `width` | `100%` |
| `height` | `0.0625rem` |
| `margin` | `0.25rem 0` |
| `background` | `color-mix(in srgb, var(--poodle-color-border-subtle) 72%, transparent)` |

### Size adjustments

| Size | item min-height | item padding | item font-size |
|------|----------------|--------------|----------------|
| `xs` | `1.5rem` | `0.25rem 0.375rem` | `0.75rem` |
| `sm` | `1.75rem` | `0.3125rem 0.4375rem` | `0.8125rem` |
| `md` | `2rem` | `0.375rem 0.5rem` | `0.875rem` |
| `lg` | `2.25rem` | `0.4375rem 0.5625rem` | `0.9375rem` |
| `xl` | `2.5rem` | `0.5rem 0.625rem` | `1rem` |

## 9. Svelte Notes

- `data-size` attribute on root reflects the resolved size
- May build on headless menu primitives, but the public contract owns trigger,
  dismissal, and keyboard semantics
- Typeahead is encouraged when item counts are non-trivial
- Items use a two-column grid layout: label fills available space, meta
  (shortcut label) is auto-sized in the second column
- Separator items are rendered as non-interactive dividers outside the grid
  item pattern
- `onSurfaceGeometryChange` relays the root and every recursively owned submenu
  surface; close or destruction removes every reported id

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::primitives::menu`
- GPUI implementation must intentionally manage overlay focus, highlighted-item
  semantics, and checked-item exposure while keeping the invoking control and
  menu relationship accessible
- The two-column grid layout for label + shortcut can be modeled as a fixed
  layout with right-aligned shortcut text

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] trigger role="button" with aria-expanded matches
- [ ] overlay role="menu" with aria-label matches
- [ ] item roles (menuitem, menuitemcheckbox, menuitemradio) match
- [ ] each non-separator item's `aria-label` equals its exact `item.label`; separators stay unnamed
- [ ] aria-checked on checkbox/radio items matches
- [ ] highlight movement, activation, and dismissal behavior match
- [ ] focus restoration to trigger matches
- [ ] openChange and action event semantics match

### Tier 2: Visual Parity

- [ ] all five sizes visually match per size table
- [ ] overlay uses elevation-overlay, radius-surface, border 72% opacity
- [ ] overlay background uses color-mix elevated 98% with panel
- [ ] item min-height 2rem, padding 0.375rem 0.5rem matches
- [ ] item hover uses accent-base 16% mix
- [ ] item border-radius uses radius-control minus 0.125rem
- [ ] meta uses code-family, 0.6875rem, text-secondary
- [ ] separator uses border-subtle 72%, 0.0625rem height
- [ ] disabled items use state-opacity-disabled
- [ ] placement gap 0.375rem matches

### Tier 3: Implementation Freedom

- [ ] placement engine and collision strategy stay internal
- [ ] typeahead implementation stays internal
- [ ] exact transition timing is platform-owned

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| Native trigger naming and `onOpenChange` | Native renders the panel. The host applies `triggerAriaLabel` to the trigger and owns open state. | accepted (by design) | none |
| exact placement collision strategy may differ | overlay engine internals vary by runtime | allowed | keep invocation, dismissal, and item semantics strict |
| GPUI may use native window overlay instead of CSS absolute | desktop runtime differs from web | allowed | visual density and token usage must match |
| `onSurfaceGeometryChange` is Svelte/React-only | it reports CSS viewport geometry for web surfaces; native hosts own their renderer geometry | accepted | do not copy browser geometry callbacks into native specs |

## 13. Specimen Definitions

All preview apps must render the following specimens identically.

### With shortcuts

Menu with keyboard shortcut annotations:

| Label | Shortcut | State | Type |
|-------|----------|-------|------|
| New file | ⌘N | enabled | item |
| Open… | ⌘O | enabled | item |
| Save | ⌘S | enabled | item |
| — | — | — | separator |
| Export as PDF | — | enabled | item |
| Print… | ⌘P | disabled | item |

### With checkboxes

Menu with checkbox items:

| Label | Checked | Type |
|-------|---------|------|
| Dark mode | true | checkbox |
| Notifications | false | checkbox |
| — | — | separator |
| Settings… | — | item |

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: shell action menus, field menus, compact command groups,
  toolbar overflow menus
- submenu/cascading behavior adopted into this contract (Loophole track
  context menu)
