# Tabs

Status: detailed contract

## 1. Purpose

- Component name: `Tabs`
- Layer: `foundation`
- Summary: a tabbed navigation control that coordinates a tablist and one
  active content panel
- In scope: tablist semantics, tab activation, tab-panel relationship,
  orientation, automatic vs manual activation, visual variants
  (card/pill/block), reorderable tabs, closable tabs, tab counts,
  optional visual separators, pinned start/end items, trailing actions snippet,
  lightweight URL query sync, full-width flex layout, overflow collapse into a
  menu
- Out of scope: docking

## 2. Anatomy

```text
[Root .poodle-tabs]
  ├── [List .poodle-tabs__list]  role="tablist"
  │     ├── [Item .poodle-tabs__item]...
  │     │     ├── [Tab .poodle-tabs__tab]  role="tab"  <button>
  │     │     │     ├── [Icon] (optional, Icon component using supporting semantic sizing)
  │     │     │     └── [Label .poodle-tabs__label]  <span>
  │     │     ├── [Close .poodle-tabs__close] (optional, when closable)
  │     │     └── [Tooltip] (optional, when `showTooltips` or vertical; pointer or keyboard focus)
  │     ├── [Underline Indicator .poodle-tabs__indicator] (conditional, when activeEdge="underline")
  │     ├── [Collapsed Menu] (optional, when `collapseWhenOverflow` and the list overflows; Menu replacing the tablist)
  │     └── [Actions .poodle-tabs__actions] (optional actions snippet)
  └── [Panel .poodle-tabs__panel]  role="tabpanel" (optional, when `children(activeValue)` snippet exists)
```

| Part | Required | Description | Token Targets |
|------|----------|-------------|---------------|
| Root | yes | tabs host, grid container | `space-stack-md` for gap |
| List | yes | navigation container, inline-flex | variant-dependent border/padding |
| Item | yes | wrapper for tab + close button | variant-dependent border/bg |
| Tab | yes | selectable button | text, background, focus ring |
| Label | yes | text content | whitespace, min-width |
| Close | no | close button (when closable) | icon color, hover bg |
| Tooltip | no | hover or keyboard-focus tooltip over a tab (when `showTooltips` or vertical) | Tooltip component tokens |
| Underline Indicator | no | one paint-only measured indicator for `activeEdge="underline"` | accent fill, motion transform/size |
| Collapsed Menu | no | overflow affordance: collapses the tablist into a `Menu` (when `collapseWhenOverflow` and the list overflows) | Menu component tokens |
| Actions | no | trailing actions snippet | margin-left auto |
| Panel | no | content region (when `children(activeValue)` snippet provided) | border, background, padding |

## 3. Props And Inputs

### Public Props

| Prop | Type | Default | Required | Notes |
|------|------|---------|----------|-------|
| `value` | `string \| null` | `null` | no | controlled active tab |
| `defaultValue` | `string \| null` | `null` | no | uncontrolled initial active tab |
| `items` | `TabItem[]` | `[]` | yes | tab definitions |
| `variant` | `"card" \| "pill" \| "block"` | `"card"` | no | visual variant; `"card"` is the default |
| `activeEdge` | `ActiveEdge` | `"none"` | no | selection edge on the active tab; shared type (see `004-shared-control-types.md`): `"none"` draws no edge, `"outline"` draws the accent border around the active item (the decoration the former `card` variant had by default — selected item border `accent-base` 32% mixed with `border-subtle`), `"underline"` draws the accent edge along the inline-end side (bottom horizontal, right vertical — the former `strip` variant's indicator). The edge axis is mutually exclusive by construction |
| `activeFill` | `ActiveFill` | `"tint"` | no | selection treatment on the active tab; shared type (see `004-shared-control-types.md`): `none` draws no **selection** fill (the variant's idle surface, edge, and selected text colour remain — `block` + `activeFill="none"` + `activeEdge="underline"` is exactly the deleted `strip` variant), `tint` is the accent-tinted fill, `solid` fills the tab fully with `accent-base` and swaps the foreground to `text-inverse` for contrast |
| `bordered` | `boolean` | `false` | no | card variant only: draws the separating border on the list — bottom when horizontal, right when vertical — **and the outer padding that holds the tabs off it**. When false the strip renders flush to its container in both orientations, and the consumer owns any spacing beneath. `card` is a plain baseline by default — `bordered` for tabs above content, `activeEdge`/`activeFill` for selection emphasis. Use `bordered={false}` for titlebars, toolbars and other confined layouts where the tabs are not above content |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | no | navigation axis |
| `layout` | `"auto" \| "fill"` | `"auto"` | no | fill-layout seam. `"fill"` fills an allocated flex or grid child area, including when the parent has no explicit block size; the strip keeps its natural height and `panelScroll` chooses the scroll owner. `"auto"` keeps the natural-height grid. Orientation-independent — vertical fill stretches a single row instead |
| `panelScroll` | `"panel" \| "content"` | `"panel"` | no | for `layout="fill"`, chooses whether the Tabs panel scrolls (`"panel"`) or leaves scrolling to a consumer-owned element inside the panel (`"content"`). Ignored by `layout="auto"` |
| `activationMode` | `"automatic" \| "manual"` | `"automatic"` | no | whether focus changes selection |
| `size` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `null` | no | explicit control size override; when null, resolves from inherited presentation |
| `sizeRole` | `"chrome" \| "control" \| "prominent"` | `"chrome"` | no | semantic size offset from inherited presentation |
| `reorderable` | `boolean` | `false` | no | enables drag-and-drop and keyboard reorder |
| `dragSubjectKind` | `string \| null` | `null` | no | semantic drag family used by an owning composite; `null` creates a kind scoped to this Tabs instance |
| `collapseWhenOverflow` | `boolean` | `false` | no | when the tablist overflows its container, collapse the tabs into a `Menu` affordance |
| `overflowStrategy` | `"collapse" \| "shed"` | `"collapse"` | no | `collapse` is the single threshold into a `Menu`; `shed` gives up decoration first |
| `shed` | `("icon" \| "count")[]` | `["icon", "count"]` | no | which parts to give up, in order, when `overflowStrategy` is `shed` |
| `fullWidth` | `boolean` | `false` | no | tabs flex to fill the row (sets `data-full-width`) |
| `collapseLabel` | `string \| null` | `null` | no | label for the collapsed-overflow trigger; falls back to the active tab label when null |
| `ariaLabel` | `string \| null` | `null` | no | accessible name for the tablist |
| `showTooltips` | `boolean` | `false` | no | shows tooltips on tab hover and keyboard focus |
| `historyKey` | `string \| null` | `null` | no | syncs the active tab to a URL query param with replaceState |
| `density` | `ControlDensity \| null` | `null` | no | explicit density override for spacing |
| `onValueChange` | `(value: string) => void` | `undefined` | no | callback fired when the active tab changes |
| `focusOnValueChange` | `"preserve" \| "selected-tab"` | `"preserve"` | no | controlled-value focus policy. `"preserve"` never moves focus. `"selected-tab"` focuses the newly selected enabled tab after render when `document.activeElement` was contained by the outgoing selected panel. Missing, disabled, superseded, or torn-down destinations are inert. Focus already on a tab, outside Tabs, in an overlay, or in another document is never stolen |
| `onReorder` | `(items: string[]) => void` | `undefined` | no | callback fired when tabs are reordered |
| `onClose` | `(value: string) => void` | `undefined` | no | callback fired when a tab close is requested |
| `crossWindowSourceBridge` | `CrossWindowDragSourceBridge \| undefined` | `undefined` | no | semantic host preparation and terminal bridge for a tab that may leave this window; only an opaque receipt crosses the bounded transport |

The Svelte `Tabs` parent forwards `crossWindowSourceBridge` unchanged to each
eligible `TabsItem` source registration. The forwarding is part of the
published contract: source coverage must cross the pointer pre-drag threshold,
and the source-free packed-consumer fixture must observe the same one-time
`prepare` call from the installed archive.

`focusOnValueChange` is web-only and is deliberately absent from `TabsSpec`.
Capture and transfer are DOM adapter effects; this bounded consumer unblock
does not add a GPUI focus promise.

`panelScroll` is web-only and is deliberately absent from `TabsSpec`. It
selects CSS overflow ownership for the web panel; native renderers do not use a
DOM panel overflow box and have no admitted native scroll-owner input yet.

The old DOM-shaped `onDragPrepare`, `onDragStart`, and `onDragEnd` escape
hatches are deleted by a later change. `crossWindowSourceBridge` owns asynchronous host
preparation and the authoritative terminal result without exposing a browser
event. Shared Rust preserves the observable lifecycle through semantic
`TabsHandlers`: drag start/end carry the tab value, drop-target change carries
the hovered tab value or `None`, and reorder carries the complete next value
order. The node/backend seam carries an opaque semantic subject and a
resolved drop position only; it never exposes pointer coordinates to the
component.

Reorder runs on the shared drag-and-drop substrate (architecture 011, spec
069). A Tabs joins the nearest ambient provider and creates a private controller
otherwise. Each enabled tab registers a source and a flat
`NodeDropTarget` whose band rule reads the horizontal fraction of the tab's own
bounds. `dragSubjectKind=null` creates an instance-scoped subject family, so
ordinary tab sets never accept one another even under the same provider. An
explicit kind lets a composite share a semantic family; `TabItem.value` is the
subject id, while source and target registration ids remain instance-scoped to
avoid ambient-controller collisions. A Tabs reorder target rejects a subject
whose id is absent from its own item set during eligibility, allowing an
eligible ancestor composite target to win. DockRegion that owns the strip
opts the hovered tab into a foreign insert through an internal composition
hook, not a public Tabs callback; eligibility is still `canAcceptPanel`. A tab dropped onto itself is
rejected rather than reported as its own drop target. Start fires once after
the runtime's drag threshold. Exactly one target holds the current
intent at a time; the previous one is always told it stopped, which is what
`on_drop_target_change(None)` reports. Reorder fires before end; release
outside every target, Escape, and a host rebuild that removes the dragged tab
all end as cancellation. End fires exactly once in every case, so host-owned
`dragValue` and `dropTargetValue` cannot latch.

### TabItem Type

| Field | Type | Default | Required | Notes |
|-------|------|---------|----------|-------|
| `value` | `string` | — | yes | unique identifier |
| `label` | `string` | — | yes | visible text |
| `icon` | `string \| null` | `null` | no | icon registry identifier, renders Icon with supporting semantic sizing |
| `disabled` | `boolean` | `false` | no | prevents activation |
| `closable` | `boolean` | `false` | no | shows close button |
| `pinned` | `"start" \| "end" \| null` | `null` | no | fixes the item in the leading or trailing partition; pinned items are not reorder sources or targets and unpinned items cannot cross them |
| `count` | `number` | - | no | optional count badge rendered after the label |
| `separator` | `boolean` | `false` | no | draws a visual separator before this tab |

### Controlled And Uncontrolled

- controlled: `value` plus `onValueChange` callback
- uncontrolled: `defaultValue` — internal state tracks selection
- fallback: first non-disabled tab is selected when neither value nor defaultValue is set
- `activationMode` changes whether focus movement commits selection
- `historyKey` mirrors the current tab into `?{historyKey}=...` and restores it on back/forward navigation
- `focusOnValueChange` applies only to externally controlled value changes.
  It does not turn ordinary tablist selection into autofocus. The default
  `"preserve"` keeps current behaviour exactly.

### Graded Overflow

`collapse` has one response to not fitting: the whole strip becomes a menu.
Between "everything fits" and "nothing fits" there is a wide band where a tab
can keep its label by giving up its icon, and then its count — the labels
themselves fit long after the decoration stops being affordable.

`shed` walks that ladder: **full → without icons → without counts → collapsed**,
choosing the richest level that fits. The final collapse happens only if
`collapseWhenOverflow` is also set; otherwise the strip stays fully shed and
overflows as it does today.

- **Icons before counts**, because an icon usually repeats what the label
  already says where a count carries information the label does not. `shed` is
  a list so a consumer who disagrees can reorder it.
- **Labels are never shed**, so no tab becomes an unnamed glyph and no level
  needs forced tooltips.
- **The whole strip sheds together.** One tab keeping its icon while its
  neighbour lost one would read as a bug.
- **The overflow menu does not inherit the shed state.** It has room even when
  the strip does not, and it already carries each count in its item label.
- **Measured, not guessed.** The level is chosen from the real strip, so label
  length and count magnitude move the shed points on their own — no consumer
  has numbers to tune.

#### The Menu Never Inherits The Shed State

When the strip does collapse, `shed` resets. There is no strip left to shed, and
leaving it set hides the icon on the menu's *own trigger* — a collapsed Tabs
showing a bare chevron. The menu already carries each count in its item label,
so both parts return with it.

#### Why The Measure List Must Stay At Full Fidelity

Every level is measured on the hidden measure list, with the shed attribute set
and removed inside the calculation so no paint sees it. Measuring the *visible*
strip would feed the calculation its own output: shedding icons makes the strip
narrower, which says icons fit, which puts them back.

That is not hypothetical — during implementation the root's shed state also
matched the measure list through a CSS rule that forgot to exclude it, and the
strip flapped to full decoration at 300px while showing "shed both" at 350px and
"collapsed" at 250px. The `:not(.poodle-tabs__list--measure)` in `tabs.css` is
what prevents it.

There is a second feedback path, through the observer rather than the cascade.
The `ResizeObserver` watches the measure list, and deciding a level changes that
list's width twice — once to shed, once to restore — so the observer re-enters
mid-measurement and the transient states reach the screen. Narrowing past the
icon threshold flashed the collapsed menu before settling on shed icons. A
re-entrancy guard, released a frame after the pass, is what stops it; the
observer fires asynchronously, so clearing it synchronously lets the restore
notification straight back in.

#### Out Of Scope

Vertical orientation does not shed. It overflows by height, which these
width measurements say nothing about.

GPUI does not shed. Shedding is a measured-layout behaviour and GPUI
renders from spec state without a measurement loop; it carries the
props for parity and ignore them, as they already do for `collapseWhenOverflow`.


## 4. States

### Visual States

| State | Trigger | Expected Result |
|-------|---------|-----------------|
| idle | non-selected tab | `color: text-secondary`; card variant has no fill at rest (transparent) and takes the hover fill on hover |
| selected | active value match | variant-specific bg + `color: text-primary` |
| focus | keyboard focus | `outline: border-width-focus solid accent-focusRing`, `outline-offset: 0.125rem` |
| disabled | `disabled=true` | `opacity: state-opacity-disabled`, `cursor: not-allowed` |
| drag-source | dragging this tab | `opacity: 0.4` |
| drop-target | dragging over this tab | `box-shadow: inset 0 0 0 0.125rem accent-base`, `border-radius: radius-control` |

The drag-source / drop-target visuals are driven by the drag substrate's
session snapshot, keyed by the strip's own registration ids
(`[data-drag-source]` / `[data-drop-target]`). No web adapter owns drag state
of its own. In the spec-driven targets (GPUI) the host sets
`dragValue` / `dropTargetValue` (the tab values being dragged / hovered) on the
spec; both default unset. GPUI consumes the same inset drop-target ring through
the shared node shadow layer.

### Component States

- Selected-tab state: controlled or uncontrolled value tracking
- Roving focus: `focusIndex` tracks which tab has `tabindex="0"`, all others get `tabindex="-1"`
- Drag posture: read from the substrate session snapshot, not component state

### Behavior Machine

Behavior classification: machine-backed

Selection + roving tabindex, plus three auxiliary
behaviors (drag reorder, tooltip timing, overflow collapse) modeled as
sub-machines so the main chart stays readable. URL-history sync and overflow
measurement are environment effects, not machine states.

#### Context

| Field | Type | Initial | Controllable | Meaning |
|-------|------|---------|--------------|---------|
| `value` | `string \| null` | `defaultValue`, else first enabled item | yes | selected tab value |
| `focusIndex` | `number` | selected index | no | roving-tabindex position; follows selection when selection changes |
| `items` | `TabItem[]` | prop | input | ordered tab descriptors (value, label, disabled, closable, pinned, ...) |
| `activationMode` | `"automatic" \| "manual"` | `"automatic"` | input | whether focus movement commits selection |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | input | maps arrow keys |
| `reorderable` | `boolean` | `false` | input | enables Alt+Arrow and drag reorder |
| `collapsedByOverflow` | `boolean` | `false` | no | presentational: list replaced by menu when it cannot fit |

#### States

Main chart:

| State | Description |
|-------|-------------|
| `idle` | tablist interactive |

There is no reorder sub-machine. The drag session — pickup, hover intent,
cancellation, and commit — belongs to the drag substrate (architecture 011,
spec 069). The machine only ever sees the accepted result, as `REORDER`.
Keyboard reorder (Alt+Arrow) issues a keyboard drop command against the same
registrations, so it reaches the machine the same way.

Tooltip sub-machine (active when vertical or `showTooltips`): `hidden` →
`pending { index }` (pointer enter or keyboard focus, 300ms timer) →
`visible { index }`; pointer leave, blur, or Escape from any state → `hidden`,
cancelling the timer. Disabled items never enter `pending` or `visible`. If
focus was assigned programmatically after a pointer-triggered Dialog or Popover
opens, it does not enter `pending`. If
the pending or visible target becomes disabled or is removed, cancel the
timer and return to `hidden`. Adapters latch the tab value, not a raw index,
so a later row cannot inherit a stale tooltip after removal or reorder.

#### Events

| Event | Payload | Source |
|-------|---------|--------|
| `SELECT` | `value` | tab click, collapsed-menu selection, programmatic |
| `FOCUS_MOVE` | `direction: next \| prev \| first \| last`, `fromIndex?` | Arrow keys (orientation-mapped), Home, End |
| `ACTIVATE` | `index?` | Enter/Space on focused tab (manual mode only) |
| `CLOSE` | `value` | close-button click or Delete on closable tab |
| `REORDER_STEP` | `direction: -1 \| 1`, `fromIndex?` | Alt+Arrow when `reorderable` |

Keyboard events carry the index of the tab that received the key
(`fromIndex`/`index`); the machine prefers it over tracked `focusIndex` when
the two diverge, matching the pre-machine behavior where handlers used their
own tab index.
| `REORDER` | `fromIndex`, `toIndex` | the drag substrate committed a drop |
| `URL_POP` | `value \| null` | environment: `popstate` when `historyKey` set |
| `OVERFLOW_CHANGE` | `collapsed: boolean` | environment: measurement effect |

#### Transitions

| State | Event | Guard | Target | Actions / Effects |
|-------|-------|-------|--------|-------------------|
| `idle` | `SELECT` | item exists | `idle` | set `value`, sync `focusIndex` to selection, `onValueChange(value)`; effect `syncHistory` |
| `idle` | `FOCUS_MOVE` | — | `idle` | move `focusIndex` to next enabled item, wrapping and skipping disabled (nothing happens when no item is enabled); effect `focusTab`; when `activationMode="automatic"`, also commit selection as `SELECT` |
| `idle` | `ACTIVATE` | `activationMode="manual"` | `idle` | commit selection as `SELECT` |
| `idle` | `CLOSE` | item `closable` | `idle` | `onClose(value)` only — parent owns item removal |
| `idle` | `REORDER_STEP` | `reorderable`, source unpinned, target in the same unpinned partition | `idle` | reorder items, keep focus on moved tab (effect `focusTab`), `onReorder(order)` |
| `idle` | `REORDER` | substrate committed a drop between valid boundaries in the same unpinned partition | `idle` | apply the move, `onReorder(order)` |
| `idle` | `URL_POP` | `historyKey` set | `idle` | set `value` from URL, falling back to first enabled item |
| `idle` | `OVERFLOW_CHANGE` | `collapseWhenOverflow`, horizontal | `idle` | set `collapsedByOverflow`; collapsed rendering delegates selection to a Menu, which re-enters via `SELECT` |

Disabled items: never selectable, never focus targets (`FOCUS_MOVE` skips
them, wrapping modulo item count), never drag sources, and never tooltip
targets. A disabled tab is still a place to put one.

Pinned items remain selectable unless also disabled. They are never reorder
sources or reorder targets. Items pinned to `start` retain their declared order
before every unpinned item; items pinned to `end` retain their declared order
after every unpinned item. Keyboard and pointer reorder refuse any move that
would change either pinned partition or let an unpinned item cross it.
`items` must already be ordered as start-pinned, unpinned, then end-pinned.
Invalid interleaving renders in declared order, disables reorder, and reports a
development diagnostic rather than silently normalizing host state.

#### Effects

| Effect | What It Does | Cleanup |
|--------|--------------|---------|
| `focusTab` | focuses the tab element at `focusIndex` after render | none |
| `syncHistory` | when `historyKey` set: mirror `value` into `?{historyKey}=` via `history.replaceState` (deleting the param when at the default tab); subscribe to `popstate` and emit `URL_POP` | unsubscribe `popstate` on unmount |
| `measureOverflow` | when `collapseWhenOverflow`: compare natural list width (hidden measurement copy) against available width via ResizeObserver + window resize; emit `OVERFLOW_CHANGE` | disconnect observer, remove listener on unmount |
| `tooltipTimer` | 300ms delay between `pending` and `visible` in the tooltip sub-machine | clear timer on leave, blur, Escape, disablement, or unmount |

#### Part Attribute Output

| Part | Attribute | Value |
|------|-----------|-------|
| root | `data-scope` / `data-part` | `tabs` / `root` |
| root | `data-orientation` / `data-variant` / `data-bordered` / `data-active-edge` / `data-active-fill` / `data-collapsed` / `data-full-width` | resolved inputs and overflow state |
| list | `data-part` / `role` | `list` / `"tablist"` |
| list | `aria-label` / `aria-orientation` | `ariaLabel` / `orientation` |
| measurement list | `data-measure` | `true` (the hidden measurement copy, inside the `aria-hidden` shell; carries no `data-part`) |
| item wrapper | `data-part` | `item` |
| item wrapper | `role` / `data-selected` / `data-drag-source` / `data-drop-target` | `"presentation"` / selection and drag flags |
| tab | `data-part` / `role` / `id` | `trigger` / `"tab"` / `poodle-tab-{instance}-{value}` |
| tab | `aria-selected` | `"true"` on the selected tab, else `"false"` |
| tab | `aria-controls` | panel id, only when a panel snippet exists |
| tab | `tabindex` | `0` at `focusIndex`, else `-1` (roving) |
| tab | `disabled` | item `disabled` |
| label | `data-part` | `label` |
| close | `data-part` / `aria-label` | `close` / `Close {label}` |
| separator | `data-part` / `aria-hidden` | `separator` / `"true"` |
| actions | `data-part` | `actions` |
| indicator | `data-part` / `aria-hidden` | `indicator` / `"true"` |
| panel | `data-part` / `role` / `id` | `panel` / `"tabpanel"` / `poodle-tabpanel-{instance}-{value}` |
| panel | `aria-labelledby` / `tabindex` | selected tab id / `0` |
| tooltip | `data-part` / `role` | `tooltip` / `"tooltip"` |

The part hooks are additive: consumers target `[data-part=…]` instead of the
internal `poodle-tabs__*` classes. The hidden measurement list carries
`data-measure="true"` and no consumer `data-part`, so selecting
`[data-part="list"]` never reaches the measurement copy — a consumer that
excluded `.poodle-tabs__list--measure` instead uses `:not([data-measure])`.
Item-level `data-drop-target` is unchanged. `data-state` on the tab (`active` \|
`inactive`) remains an additive core-swap item and is not emitted yet.

#### Machinery Dependencies

Roving tabindex (wrapping, disabled-skipping index navigation), id wiring
(tab/panel pairs). Collapsed mode composes the Menu component rather than core
machinery. History sync and overflow measurement are Tabs-specific effects,
not shared services.

## 5. Callbacks

| Callback | When It Fires | Payload | Notes |
|----------|---------------|---------|-------|
| `onValueChange` | active tab changes | `string` | called on click, or on focus when `activationMode="automatic"` |
| `onReorder` | tab order changes | `string[]` | new value order array |
| `onClose` | close button clicked or Delete key on closable tab | `string` | tab value being closed |

On shared Rust, the corresponding handler signatures omit DOM events and
carry only semantic values. `on_reorder` receives the complete next order;
`on_drop_target_change` receives `Some(value)` while a target is active and
`None` on leave/end. The host applies those controlled results and rebuilds
the spec.

## 6. Accessibility

### Semantics

- Root: no role (container div)
- List: `role="tablist"`, `aria-label` from prop, `aria-orientation` from prop
- Tab: `role="tab"`, `aria-selected`, `aria-controls` (links to panel id)
- Panel: `role="tabpanel"`, `tabindex="0"`, `aria-labelledby` (links to tab id)
- Close: `aria-label="Close {tab.label}"`
- Collapsed overflow: the `Menu` trigger is the `Button` itself, carrying
  `aria-expanded`, `aria-haspopup="menu"` and the accessible name
  `ariaLabel ?? collapseLabel ?? active tab label ?? "Sections"`; the wrapper is
  roleless and untabbable

### Keyboard

| Key | Behavior |
|-----|----------|
| `Arrow Left/Right` | moves focus in horizontal tablists (wraps via findNextEnabledIndex) |
| `Arrow Up/Down` | moves focus in vertical tablists |
| `Home` | moves focus to first enabled tab |
| `End` | moves focus to last enabled tab |
| `Enter` or `Space` | activates focused tab in manual mode |
| `Alt+Arrow` | reorders an unpinned tab within its partition (when reorderable) |
| `Delete` | closes tab (when closable) |
| `Tab` | moves between the tablist and active panel |

### Focus And Announcement

- focus entry: roving tabindex — one tab at `tabindex="0"`, all others at `-1`
- focus tracks selectedIndex: when selectedIndex changes, focusIndex updates to match
- focus exit: panel is focusable via `tabindex="0"`
- controlled `focusOnValueChange="selected-tab"`: if focus was inside the
  outgoing selected panel immediately before that panel is replaced, focus the
  newly selected enabled tab after render. Default `"preserve"` does not move
  focus. Both shells track outgoing-panel focus ownership through owned panel
  `focusin`/`focusout` state; no render-phase DOM read, ref mutation, or state
  update occurs. The destination is the owned tab registry. Svelte schedules
  the transfer from its `$effect.pre`; React applies the committed controlled
  change from a commit-phase layout effect, then one cancellable timer. A
  superseding commit before that timer fires retargets the latched destination
  in place; it does not replace the clock. No consumer selector, panel
  initial-focus callback, or body/panel fallback. Repeated or superseded
  controlled changes — batched, or committed separately before the first timer
  fires — retarget and focus only the latest eligible destination once.
  Teardown, a policy change to `"preserve"`, a missing tab, or a disabled tab
  makes the request inert.

## 7. Layout

### Sizing

- Root: `display: grid`, `gap: var(--poodle-tabs-gap)`, `min-width: 0`
- Vertical: `grid-template-columns: auto minmax(0, 1fr)`, `align-items: start`
- Fill (`layout="fill"`): root `height: 100%`, can grow as a flex child, and can shrink within flex or grid tracks; `grid-template-rows: auto minmax(0, 1fr)`
- Fill scroll owner: `panelScroll="panel"` makes the panel `min-height: 0; overflow: auto`; `panelScroll="content"` leaves panel overflow visible so a consumer-owned element in the panel can scroll
- Fill vertical: root `grid-template-rows: minmax(0, 1fr)`; panel `align-self: stretch`; the strip stays at its natural height
- `fill` uses the available flex or grid allocation; `min-height: 0` lets the Tabs root and panel shrink into that area without requiring an explicit parent block size
- List: `display: inline-flex`, `flex-wrap: wrap` (card), `flex-wrap: nowrap` (pill/block)
- Pill/Block overflow: `overflow-x: auto; overflow-y: hidden`
- Item: `display: inline-flex`, `align-items: center`, `min-width: 0`, `position: relative`

### Composition

- parent expectations: settings panels, inspectors, content areas
- child expectations: panel receives arbitrary content via `children(activeValue)` snippet
- resizing: tab selection should not cause layout jump
- hierarchy guidance: tab labels should stay as leaf surface names, not
  breadcrumb chains or section trails
- if ancestor context is needed, put it around the tabset in surrounding
  `PageHeader`/breadcrumbs UI rather than encoding it into each tab label

## 8. Token Usage — Exact Values

Rendering style roles: card items read their recipe hook with a transparent rest fallback and `--poodle-style-control-fillHover` on hover; the pill track reads the control roles, close controls rest transparent with a `--poodle-style-control-fillHover` hover, and the block list band reads `--poodle-style-surface-fill`. Block item hover reads `--poodle-style-control-fillHover`, the panel reads the surface border and fill, and the tooltip reads the floating surface roles.

### Root

| Property | Value |
|----------|-------|
| `display` | `grid` |
| `gap` | `var(--poodle-tabs-gap)` |
| `min-width` | `0` |

### Root (vertical orientation)

| Property | Value |
|----------|-------|
| `grid-template-columns` | `auto minmax(0, 1fr)` |
| `align-items` | `start` |

### Root (layout="fill")

| Property | Value |
|----------|-------|
| `height` | `100%` when the parent block size is definite |
| `flex` | `1 1 auto` |
| `min-height` | `0` |
| `grid-template-rows` | `auto minmax(0, 1fr)` |

### Root (layout="fill", vertical)

| Property | Value |
|----------|-------|
| `grid-template-rows` | `minmax(0, 1fr)` |

### Panel (layout="fill", `panelScroll="panel"`)

| Property | Value |
|----------|-------|
| `min-height` | `0` |
| `overflow` | `auto` |
| `align-self` | `stretch` (vertical orientation only) |

### Panel (layout="fill", `panelScroll="content"`)

| Property | Value |
|----------|-------|
| `min-height` | `0` |
| `overflow` | `visible` |
| Scroll owner | consumer-owned content inside the panel |

### List (all variants)

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `flex-wrap` | `wrap` |
| `align-items` | `stretch` |
| `gap` | `0.25rem` |
| `padding` | `var(--poodle-tabs-list-padding)`; defaults to `0` |
| `background` | `var(--poodle-tabs-list-background)`; transparent except Block's existing surface |

### List — Card variant

| Property | Value |
|----------|-------|
| `padding-bottom` | `var(--poodle-space-inline-sm)` |
| `border-bottom` | `var(--poodle-tabs-list-border)` |

When `bordered` is `false`, the `border-bottom` is removed (set to `0`).

### List — Card vertical

| Property | Value |
|----------|-------|
| `flex-direction` | `column` |
| `padding-bottom` | `0` |
| `padding-right` | `var(--poodle-space-inline-sm)` |
| `border-bottom` | `0` |
| `border-right` | `var(--poodle-tabs-list-border)` |

### Root and list chrome tokens

These component tokens are emitted from the token schema. Set them on the
`.poodle-tabs` root; list tokens can also be set directly on
`.poodle-tabs__list`. Defaults preserve the current chrome.

| Token | Default | Used for |
|-------|---------|----------|
| `--poodle-tabs-gap` | `var(--poodle-space-stack-md)` | Root gap between list and panel |
| `--poodle-tabs-list-padding` | `0` | Additional list padding; existing card border clearance remains variant-owned |
| `--poodle-tabs-list-background` | `color-mix(in srgb, var(--poodle-color-background-panel) 90%, transparent)` | Block list background; the existing recipe override still takes precedence |
| `--poodle-tabs-list-border` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-subtle) 82%, transparent)` | List border style; Block keeps its historical solid subtle border |

### List — Pill + Block

| Property | Value |
|----------|-------|
| `flex-wrap` | `nowrap` |
| `overflow-x` | `auto` |
| `overflow-y` | `hidden` |

### List — Pill + Block vertical

| Property | Value |
|----------|-------|
| `flex-direction` | `column` |

### List — Pill variant (overrides)

| Property | Value |
|----------|-------|
| `width` | `fit-content` |
| `padding` | `0.1875rem` |
| `border` | `var(--poodle-border-width-strong) solid color-mix(in srgb, var(--poodle-color-border-subtle) 68%, transparent)` |
| `border-radius` | `var(--poodle-radius-pill)` |
| `gap` | `0.125rem` |

### The edge axis: one enum, mutually exclusive by construction

`activeEdge` and `activeFill` apply to all variants. The edge axis is a single
enum because `outline` and `underline` are mutually exclusive selection
treatments. Outline paints the selected item border; underline paints one
measured list indicator. A boolean pair would need suppression rules. The enum
makes the conflict unrepresentable: exactly one edge value applies.

`underline` draws one measured accent edge along the inline-end side — the
former `strip` variant's visual result with a shared moving owner. With
`activeEdge="underline"` the underline is the one selection mark: the default
tint fill (and its hover fill) is suppressed, so `block` + `activeEdge="underline"` +
`activeFill="none"` is exactly the deleted `strip` variant: underline and no
fill. An explicit `activeFill="solid"` still paints its opted-in fill across
variants. Block absorbs strip's list inline padding, item hover background,
close-button margin-end tweak, and vertical-orientation handling, and keeps
its own separators, full-width behaviour, and rounded-corner handling.

`block` keeps its `border-left` separators under `activeEdge="outline"`; the
outline covers the remaining sides. Solid fill overrides block's own
item-hover background, so the fill does not revert on hover.

### Item (activeEdge="outline")

Applies when `activeEdge` is `"outline"`, on every variant. A transparent border
on every item keeps the layout stable when the selected item's border becomes
visible — the outline never nudges the tab bar.

The border sits on the **item**, the chip that wraps both the tab button and
the close button. The tab is a `<button>` and cannot contain another button, so
bordering the tab would leave the close affordance outside the outline. The
item also carries the chip radius, so the outline is correctly rounded.

| Property | Value |
|----------|-------|
| `border` | `var(--poodle-border-width-default) solid transparent` |

### Item (activeEdge="outline", selected)

| Property | Value |
|----------|-------|
| `border-color` | `var(--poodle-style-selection-border)` |

This is the former `card` variant's selected-border value, so opting in restores
exactly the outline the old variant drew by default.

### Underline indicator (`activeEdge="underline"`)

One paint-only child of the tablist represents the selected underline. It is
measured from the selected item rather than painted as a selected-item border.

| Orientation | Geometry |
| --- | --- |
| horizontal | selected item's scroll-content inline offset and width; 0.125rem block size on the list's bottom edge |
| vertical | selected item's scroll-content block offset and height; 0.125rem inline size on the list's right edge |

The indicator uses `var(--poodle-recipe-tabs-active-underline-border,
var(--poodle-style-selection-indicator))`. It never owns selection, focus, hit testing,
or accessibility semantics.

First measurement paints the selected endpoint without motion. A semantic
selection change against stable geometry retargets from the current rendered
geometry to the latest selected tab. Orientation change, container resize,
font reflow, and overflow-mode change cancel motion, remeasure, and snap. In
`reduced` and `frozen`, every update snaps and schedules no indicator clock.
The measured endpoint is expressed in the list's scroll-content coordinates,
so manual scrolling, a host reveal before measurement, and ResizeObserver
remeasurement do not displace the indicator by the current scroll offset.

### Recipe hooks — the active axis

The selection edge and fill resolve through recipe hooks, one per treatment,
per the grammar in `docs/knowledge/architecture/007-appearance-recipe-contract.md`
(`--poodle-recipe-<component>[-<variant>]-<slot>[-<state>]`). Each falls back
to the semantic token, adjusted by the selection style.

| Hook | Applies To | Fallback |
|------|------------|----------|
| `--poodle-recipe-tabs-active-outline-border` | `activeEdge="outline"` selected item border | `var(--poodle-style-selection-border)` |
| `--poodle-recipe-tabs-active-underline-border` | `activeEdge="underline"` measured indicator fill, both orientations | `var(--poodle-style-selection-indicator)` |
| `--poodle-recipe-tabs-card-item-fill` | card item background before selection treatment: transparent at rest, `var(--poodle-style-control-fillHover)` on unselected hover | `transparent` (hover: `var(--poodle-style-control-fillHover)`) |
| `--poodle-recipe-tabs-active-solid-fill` | `activeFill="solid"` selected item background | `var(--poodle-style-selection-fillSolid)` |
| `--poodle-recipe-tabs-active-solid-text` | `activeFill="solid"` selected tab/close foreground | `var(--poodle-style-selection-textSolid)` |

The underline hook is one paint role in both orientations, so one variable
covers horizontal and vertical.

### Tab button (all variants)

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `gap` | `var(--poodle-space-inline-sm)` |
| `min-height` | `calc(var(--poodle-size-control-height) - 0.25rem)` |
| `padding` | `0 0.75rem` |
| `border` | `0` |
| `background` | `transparent` |
| `color` | `var(--poodle-color-text-secondary)` |
| `cursor` | `pointer` |
| `font-family` | `var(--poodle-typography-label-family)` |
| `font-size` | `var(--poodle-tabs-label-size)` (`0.8125rem` md; defaults of `compactControlLabel.{size}.size`) |
| `font-weight` | `var(--poodle-typography-label-weight)` (`500`) |
| `line-height` | `var(--poodle-typography-label-lineHeightTight)` |
| `white-space` | `nowrap` |

### Selection surface: which element carries what

One rule, applied by every variant and both opt-in switches:

- **Item** carries the *chip* — `border-radius`, `background`, and the
  `activeEdge` border. The item wraps the tab button and the close button,
  so a fill placed here encloses the close affordance. Placing it on the tab
  would leave close outside the selection, and the tab is a `<button>` that
  cannot contain another button.
- **Tab and Close** carry the *foreground* — `color`. `.poodle-tabs__tab` sets
  an explicit `color`, so it does **not** inherit from the item; a colour set
  on the chip never reaches the label. Selected-text rules therefore target
  `.poodle-tabs__tab` and `.poodle-tabs__close` directly, which also keeps the
  close glyph legible on a solid fill.

### Item — Card variant (chip)

| Property | Value |
|----------|-------|
| `border-radius` | `var(--poodle-radius-control)` |
| `background` | transparent at rest through `--poodle-recipe-tabs-card-item-fill` |

Inactive card items, including disabled, closable and pinned ones, rest
without a fill and without a border. An unselected item takes
`var(--poodle-recipe-tabs-card-item-fill, var(--poodle-style-control-fillHover))`
on hover. Selected fill rules replace the rest background; they are the one
visible mark at rest.

### Item — Card variant (selected)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-style-selection-fill)` |

### Item — Card variant (unselected hover)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-recipe-tabs-card-item-fill, var(--poodle-style-control-fillHover))` |

### Tab and Close — Card variant (selected)

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-style-selection-text)` |

### Item — Card variant (activeFill="solid", selected)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-style-selection-fillSolid)` |

### Tab and Close — activeFill="solid", selected

| Property | Value |
|----------|-------|
| `color` | `var(--poodle-style-selection-textSolid)` |

The solid fill applies across variants. The default style pairs the existing
accent and inverse text. The other styles paint this state with their own
selection fill and primary text.

### Item — activeFill="none", selected

| Property | Value |
|----------|-------|
| `background` | the variant's idle background (transparent for card, pill and block) |

`activeFill="none"` suppresses the selected fill on every variant: the item
keeps its idle background in both the selected and selected-hover states. Card
therefore rests transparent like pill and block. The selected text colour and
the `activeEdge` treatment are unaffected — only the selection fill goes.
`block` + `activeFill="none"` + `activeEdge="underline"` is the deleted
`strip` variant: underline, no fill.

### Item — activeEdge="underline", selected

| Property | Value |
|----------|-------|
| `background` | `transparent` for the default `tint` fill (and its hover), on every variant |

With `activeEdge="underline"` the underline is the one selection mark. The
default tint selected fill and its hover are suppressed; an explicit
`activeFill="solid"` still paints its fill across variants.

### Tab — Pill variant

| Property | Value |
|----------|-------|
| `min-height` | `calc(var(--poodle-size-control-height) - 0.5rem)` |
| `padding` | `0 0.625rem` |
| `border-radius` | `var(--poodle-radius-pill)` |

### Item — Pill variant (selected)

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-style-selection-fill)` |
| `color` | `var(--poodle-style-selection-text)` |

### List — Block variant

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `width` | `100%` |
| `gap` | `0` |
| `border-bottom` | `0.0625rem solid var(--poodle-color-border-subtle)` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-panel) 90%, transparent)` |

The block list carries **no inline padding**. It inherited some from the
retired strip variant, to hold the tabs off the bar edge. That reads as an
unexplained indent wherever a host puts a block bar flush against its own
chrome, and it cost width rather than only looks: with `box-sizing:
border-box` the padding comes out of the content box, so a 255px dock strip
offered 239px, tabs that would have fitted overflowed, and DockRegion's
overflow detection then compacted them to icon-only. Tabs sit flush; a host
that wants them inset pads its own container.

### Item — Block variant

| Property | Value |
|----------|-------|
| `display` | `flex` |
| `flex` | `0 0 auto` |
| `min-width` | `0` |
| `separator` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-subtle) 72%, transparent)` between sibling items |

### Tab — Block variant

| Property | Value |
|----------|-------|
| `justify-content` | `center` |
| `width` | `auto` |
| `min-height` | `var(--poodle-size-control-height)` |
| `padding` | `0 var(--poodle-space-control-x)` |
| `border-radius` | `0` |

### Item — Block variant (selected)

Note: In the block variant, the selected background is applied on the **item wrapper**, not the tab button itself.

| Property | Value |
|----------|-------|
| `background` | `var(--poodle-style-selection-fillSurface)` |
| `color` | `var(--poodle-style-selection-text)` |

### Item — Block variant (hover)

Note: In the block variant, the hover background is applied on the **item wrapper**, not the tab button itself. Block absorbed the former strip variant's item hover treatment; the selected item uses its style’s selected-hover fill.

| Property | Value |
|----------|-------|
| `background` (unselected) | `var(--poodle-recipe-tabs-block-hover-item-fill, var(--poodle-style-control-fillHover))` |
| `background` (selected) | `var(--poodle-recipe-tabs-block-selected-hover-item-fill, var(--poodle-style-selection-fillSurfaceHover))` |

### Close button — Block variant

| Property | Value |
|----------|-------|
| `margin-left` | `-0.25rem` |
| `margin-right` | `var(--poodle-tabs-block-close-margin-end)` |

`--poodle-tabs-block-close-margin-end` is the block-side custom property that
inherited the former strip variant's close-button margin-end tweak (values
unchanged).

### List — Block vertical

| Property | Value |
|----------|-------|
| `border-right` | `0.0625rem solid var(--poodle-color-border-subtle)` |
| `overflow` | `visible` |

Block preserves the former strip variant's vertical list handling. The
measured indicator shifts to the inline-end edge and the list remains visible
so the paint-only indicator is not clipped.

### Tab — Block vertical

| Property | Value |
|----------|-------|
| `justify-content` | `center` |
| `min-height` | `0` |
| `min-width` | `var(--poodle-size-control-height)` |
| `padding` | `var(--poodle-space-control-x)` |

### Tab — Block vertical (first-child)

| Property | Value |
|----------|-------|
| `padding-top` | `0.75rem` |

### Tab — Block vertical (last-child)

| Property | Value |
|----------|-------|
| `padding-bottom` | `0.75rem` |

### Tab — Block vertical (selected)

| Property | Value |
|----------|-------|
| `background` | same selected fill treatment without an accent edge |

### Vertical orientation — label + close

| Property | Value |
|----------|-------|
| `.poodle-tabs__label` `display` | `none` |
| `.poodle-tabs__close` `display` | `none` |

### Tab — Focus

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `var(--poodle-focus-outline-offset)` |

### Tab — Disabled

| Property | Value |
|----------|-------|
| `cursor` | `not-allowed` |
| `opacity` | `var(--poodle-state-opacity-disabled)` |

### Label

| Property | Value |
|----------|-------|
| `min-width` | `0` |
| `white-space` | `nowrap` |

### Close button

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `justify-content` | `center` |
| `width` | `1.25rem` |
| `height` | `1.25rem` |
| `min-height` | `0` |
| `padding` | `0` |
| `border` | `0` |
| `border-radius` | `calc(var(--poodle-radius-control) - 0.125rem)` |
| `background` | `transparent` |
| `color` | `var(--poodle-color-text-secondary)` |
| `cursor` | `pointer` |
| `margin-right` | `0.25rem` |

### Close button — Hover

| Property | Value |
|----------|-------|
| `background` | `color-mix(in srgb, var(--poodle-color-background-surface) 84%, transparent)` |
| `color` | `var(--poodle-color-text-primary)` |

### Close button — Focus

| Property | Value |
|----------|-------|
| `outline` | `var(--poodle-border-width-focus) solid var(--poodle-color-accent-focusRing)` |
| `outline-offset` | `var(--poodle-focus-outline-offset)` |

### Full-width (`data-full-width="true"`, non-vertical)

Applies when `fullWidth` is set and orientation is horizontal.

| Selector | Property | Value |
|----------|----------|-------|
| List | `display` | `flex` |
| List | `width` | `100%` |
| Item | `flex` | `1 1 0` |
| Tab | `width` | `100%` |
| Tab | `justify-content` | `center` |

### Actions snippet

| Property | Value |
|----------|-------|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `margin-left` | `auto` |

### Panel

| Property | Value |
|----------|-------|
| `min-width` | `0` |
| `padding` | `var(--poodle-tabs-panel-padding)` |
| `border` | `0.0625rem solid color-mix(in srgb, var(--poodle-color-border-subtle) 74%, transparent)` |
| `border-radius` | `var(--poodle-radius-surface)` |
| `background` | `color-mix(in srgb, var(--poodle-color-background-panel) 96%, transparent)` |

`--poodle-tabs-panel-padding` is the panel padding hook. Its default is
`var(--poodle-space-panel-y) var(--poodle-space-panel-x)` — the historical
panel padding — and consumers that need different panel padding (inspectors,
fill surfaces) set the variable instead of overriding `.poodle-tabs__panel`
directly. The card variant's flush borderless panel keeps `padding: 0` and
does not read the hook.

### Drag-and-drop states

| State | Property | Value |
|-------|----------|-------|
| reorderable item | `cursor` | `grab` |
| drag source | `opacity` | `0.4` |
| drop target | `box-shadow` | `inset 0 0 0 0.125rem var(--poodle-color-accent-base)` |
| drop target | `border-radius` | `var(--poodle-radius-control)` |

## 9. Svelte Notes

- `data-density` — resolved density value (`compact`, `default`, or `comfortable`)
- Uses `data-variant`, `data-orientation`, `data-selected` data attributes for styling
- Roving focus via manual tabindex management and `bind:this` on tab buttons
- Uncontrolled mode: internal `uncontrolledValue` state, controlled mode: `value` prop passthrough
- Items list can be reordered via drag events or keyboard Alt+Arrow
- Module-level `nextTabsId` counter for unique IDs across instances
- Close button stops click propagation so the parent tab does not also activate
- `children(activeValue)` receives `activeValue` as snippet argument
- `focusOnValueChange` tracks outgoing-panel focus ownership through panel
  `focusin`/`focusout` state, schedules from `$effect.pre`, and applies after
  render through the owned tab registry with live policy, value, destination,
  and teardown checks.
- `data-full-width` — set when `fullWidth` is true; drives the full-width flex layout (non-vertical only)
- `showTooltips` (and every vertical strip) schedules the hidden or compact
  label on pointer enter and keyboard focus, paints after 300ms, and dismisses
  on leave, blur, Escape, disablement, removal, and teardown. Disabled tabs
  never schedule or paint. Disablement or removal of the pending or visible
  target cancels the timer and value identity, not only paint. Reorder keeps
  the tooltip on that tab; it does not transfer to another row.
- `collapseWhenOverflow` measures the tablist against its container and, on overflow, replaces the tabs with a `Menu` trigger labeled by `collapseLabel` (falling back to the active tab label)
- Variant resolution: the rendered `data-variant` is the resolved `variant` prop; `"card"` is the canonical Svelte name and the default. `data-active-edge` and `data-active-fill` carry `activeEdge` / `activeFill` on the root
- `data-layout` — carries the `layout` prop (`auto` or `fill`); `fill` applies the fill-layout root and panel rules (§7, §8)
- `activeEdge="underline"` uses one measured indicator child. ResizeObserver,
  font/layout remeasurement, and policy changes clean up without leaving a
  stale clock or geometry owner.

## 10. GPUI Notes

- expected crate/module surface: `poodle_gpui::components::tabs`
- Spec struct: `TabsSpec` in primitives crate holds tab definitions + variant
- Component struct: `PoodleTabs` in components crate renders via `IntoElement`
- Opacity multipliers centralized in spec: `pill_border_opacity() -> 0.68`, `pill_active_bg_opacity() -> 0.18`
- The Rust `TabVariant` enum is `Card | Pill | Block`, matching the web union. The former `strip` variant rendered through the separate `TabStripSpec`/`TabStrip` component on the native targets; its look is now `Block` + `activeEdge::Underline`.
- The renamed `Card` variant renders icon, count, and close-button accessories on every tab, with the close button wired to `on_close` (inert when unwired, so an unwired X does not bubble to the tab and select what it was closing).
- `activeEdge::Outline` maps to a 1px border on the selected tab element: `mix_srgb(accent, border-subtle, 0.32)` — the former card selected-border value. All tabs get a transparent 1px border so selection does not shift layout.
- `activeEdge::Underline` maps to one selected-tab geometry descriptor and one
  paint-only indicator node. GPUI may use the named static/opacity
  approximation until generic translation and scale exist; semantic selection
  and the measured endpoint remain exact.
- Every native card item maps `color.background.surface` onto its item node,
  matching the web chip around label, count, and close. Inactive card items do
  not add a border.
- `activeFill="solid"` maps to a full `accent-base` background on the selected tab with `color.text.inverse` foreground. `activeFill="none"` skips the selection fill assignment: card retains its idle `background.surface`, while pill and block remain unfilled; selected text colour and `activeEdge` are unaffected.
- GPUI must model `color-mix` as `token.opacity(token.a * multiplier)` since GPUI has no CSS color-mix
- Card variant border opacity: 82% → `0.82` multiplier on border-subtle
- Panel border: 74% → `0.74` on border-subtle; panel bg: 96% → `0.96` on background-panel
- `shows_tooltips` (and every vertical strip) projects each tab's trimmed
  label onto `Node.tooltip`. Empty labels are omitted. That is the existing
  house field IconButton and SegmentedControl already use. No new Node field.
  Delay, leave, focus-departure, Escape, disablement, removal, and teardown
  follow the shared GPUI `Node.tooltip` lifecycle.
- `TabsLayout` is `Auto | Fill` (default `Auto`). `Fill` maps to the
  flex-grow / min-size vocabulary the node model already has — no new node
  capability: the root grows in its container (`flex_grow`), the panel grows
  with `min_height` 0 and vertical `Scroll` overflow so it fills and scrolls,
  and the strip keeps its natural height (no grow).

## 11. Parity Checklist

### Tier 1: Strict Parity

- [ ] tablist, tab, and tabpanel semantics match
- [ ] keyboard navigation and activation-mode behavior match
- [ ] roving focus (tabindex 0/-1) matches
- [ ] reorder keyboard (Alt+Arrow) and drag-and-drop behavior matches
- [ ] close button and Delete key behavior matches
- [ ] controlled/uncontrolled value resolution matches
- [ ] fallback to first enabled tab matches

### Tier 2: Visual Parity

- [ ] all three variants render with exact token/dimension match
- [ ] card idle is transparent at rest with the hover fill on unselected hover
- [ ] selected tab is one fill, or the underline alone with `activeEdge="underline"`
- [ ] card and panel color-mix percentages match (82%, 18%, 74%, 90%, 96%; outline edge 32%)
- [ ] label size, label weight, and line-height 1 match
- [ ] min-height calc expressions match per variant
- [ ] padding values match per variant
- [ ] focus ring style matches
- [ ] disabled opacity matches
- [ ] fill layout fills a sized container with a scrolling panel; auto keeps the natural-height grid byte-for-byte
- [ ] drag-and-drop visual states match
- [ ] underline first layout and environmental remeasurement snap to the
  selected endpoint
- [ ] full semantic selection retargets one stable indicator; reduced and
  frozen schedule no indicator clock

### Tier 3: Implementation Freedom

- [ ] panel mounting strategy (keep-alive vs unmount) is implementation-owned
- [ ] ID generation scheme is implementation-owned
- [ ] indicator interpolation mechanism is implementation-owned within the
  measured endpoint, policy, identity, interruption, and cleanup contract

## 12. Known Deltas

| Delta | Why Allowed | Approval Status | Follow-Up |
|-------|-------------|-----------------|-----------|
| Inactive panels may stay mounted or unmounted | runtime rendering strategy differs | allowed | keep semantics and state continuity strict |
| `focusOnValueChange` is web-only | DOM panel-unmount capture has no GPUI equivalent in this bounded consumer unblock | accepted, this card | later native focus-adapter work if a consumer needs it |
| GPUI uses opacity multiplication instead of CSS color-mix | platform capability | allowed | visual result must match |
| GPUI still fills every card item at rest and a selected underline alongside the fill | the web look changed in the design sweep (poodle#391); native follows in a later task | allowed | bring `packages/render` to transparent idle card items and underline-only selection |

## 13. Specimen Definitions

All preview apps must render the following specimens identically.

### Card variant (default, with panel)

Card tabs with associated panel content, passing `bordered` explicitly:

| Tab label | Panel content | State |
|-----------|--------------|-------|
| Overview | "Overview content goes here." | active (default) |
| Features | "Features content goes here." | inactive |
| Pricing | "Pricing content goes here." | inactive |
| FAQ | — | disabled |

### Card variant (closable, reorderable)

Card tabs simulating file tabs, with close buttons wired to `onClose`:

| Tab label | Props |
|-----------|-------|
| Details | active (default), `pinned="start"`, not closable |
| index.ts | closable |
| App.svelte | closable |
| utils.ts | closable |
| types.ts | closable |

The specimen proves that file tabs reorder only after Details, and that neither
drag nor Alt+Arrow can move Details or place a file tab before it.

### Card variant (active outline)

Card tabs with `activeEdge="outline"`. The selected tab carries the former
`card` variant's outline (accent 32% border); every inactive tab rests without
a fill or border:

| Tab label | State |
|-----------|-------|
| Overview | active (default), outlined |
| Features | inactive |
| Pricing | inactive |
| FAQ | disabled |

The selection fill or active edge distinguishes the card variant; inactive
cards rest flat. (The 2026-12-21 design sweep removed the filled inactive card
that had been confirmed on 2026-09-10.)

### Card variant (solid fill)

Card tabs with `activeFill="solid"` set. The selected tab is fully
accent-filled with inverse foreground:

| Tab label | State |
|-----------|-------|
| Overview | active (default), solid fill |
| Features | inactive |
| Pricing | inactive |
| FAQ | disabled |

### Pill variant (with icons)

Pill tabs with leading icons:

| Tab label | Icon | State |
|-----------|------|-------|
| Home | house | active (default) |
| Settings | settings | inactive |
| Users | users | inactive |

### Card (with icons, no panel)

Card tabs with icons and no panel below:

| Tab label | Icon | State |
|-----------|------|-------|
| Home | house | active (default) |
| Settings | settings | inactive |
| Users | users | inactive |

### Block variant (each activeEdge value)

Block tabs with every `activeEdge` value: the full-width shell bar
(`"none"`), the accent outline (`"outline"`), and the accent underline
(`"underline"`):

| Tab label | Icon | State |
|-----------|------|-------|
| Editor | code | active (default) |
| Preview | eye | inactive, closable |
| Terminal | terminal | inactive, closable |
| Output | file-text | inactive, closable |

### Block variant (active underline, no fill — the former strip)

Block tabs with `activeFill="none"` and `activeEdge="underline"` — exactly
the deleted `strip` variant: an accent underline and **no** selected fill.
Selection is marked only by the underline and the selected text colour:

| Tab label | Icon | State |
|-----------|------|-------|
| Editor | code | active (default), underlined, no fill |
| Preview | eye | inactive, closable |
| Terminal | terminal | inactive, closable |
| Output | file-text | inactive, closable |

### Block variant — vertical (icon-only, collapsed panel)

Vertical block tabs with `activeEdge="underline"`, icon-only:

| Icon | aria-label | State |
|------|------------|-------|
| folder | Explorer | active (default) |
| search | Search | inactive |
| layers | Source Control | inactive |
| terminal | Debug | inactive |

## 14. Approval And Adoption Notes

- contract status: `detailed contract`
- approvers: pending
- downstream adopters: settings navigation, inspectors, sectional work areas
- future follow-up: overflow-tab affordances, persistence patterns
