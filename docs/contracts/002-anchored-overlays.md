# 002 - Anchored Overlays

Status: active
Owner: Poodle core
Applies to: every component whose contract has an anchored surface

## Why This Rule Exists

An overlay anchored to an inline trigger — a picker panel, a menu, a tooltip —
used to be a positioned child of that trigger. That is correct only while no
ancestor interferes, and in a real application one always does:

- an ancestor with `overflow: hidden`, `auto` or `scroll` clips the surface, and
  no `z-index` can lift it out
- an ancestor with `transform`, `filter`, `contain` or `backdrop-filter`
  establishes a containing block, which traps even `position: fixed`
- an ancestor that opens a stacking context caps the surface's paint order
  against its siblings, whatever the surface's own `z-index`

All three fail the same way — the overlay is cut off or painted underneath —
and all three are invisible from inside the component. So the library does not
try: an anchored surface leaves its trigger's subtree entirely.

## The Rule

Every anchored overlay surface **must**:

1. **Portal to the theme root.** The mount point is the explicit
   `[data-poodle-theme-root]` when the host declares one, otherwise the nearest
   `[data-theme]` ancestor, never `<html>`, falling back to `<body>`. Mounting
   inside the theme scope keeps token inheritance intact.
2. **Be positioned in viewport coordinates**, by the shared collision-aware
   resolver — never by offsets relative to the trigger. The surface stylesheet
   describes how the surface *looks*; it declares no `top` / `left` / `bottom` /
   `right` and no `position`.
3. **Track its anchor.** Reposition on scroll of any scrollable ancestor and on
   resize of the window, the anchor or the surface.
4. **Hide when its anchor is not visible.** When the anchor scrolls out of its
   own clipping ancestor the surface takes `data-anchor-hidden="true"`, so it
   never floats detached over unrelated content.
5. **Widen its dismiss layer.** The surface is no longer a descendant of the
   trigger, so `contains` must ask both (`layerContains`). Missing this makes
   the first click inside the surface read as an outside interaction.
6. **Carry its own presentation attributes.** A descendant selector that crosses
   the trigger/surface boundary (`.poodle-x[data-density="compact"]
   .poodle-x__surface`) stops matching once the surface is portalled. Put
   `data-size` / `data-density` / `data-variant` on the surface itself and scope
   the rule to it.

## Dismiss Ancestry

The dismiss layer stack is a tree, not a flat list. For host-aware overlays
(those passing `hostElement` to `registerDismissLayer`), parenthood and stack
order derive from real layer containment rather than registration order:

- A layer's parent is the innermost already-registered layer whose `contains`
  covers the new layer's `hostElement`. Because `contains` covers both the
  host root and any portalled surface (`layerContains`), a nested overlay
  resolves its parent even when every surface portals to the theme root or
  `<body>`.
- **Peers** — overlays whose `hostElement` is not contained by any existing
  layer — receive no parent (`null`), so clicking inside one peer dismisses
  every unrelated peer rather than treating a later peer as a child of an
  earlier one.
- If an outer layer registers after a nested layer whose `hostElement` it
  contains (for example, because a child effect ran first), it inserts below
  the contained layer and becomes its parent so the innermost layer still
  closes first.
- Layers registered without a `hostElement` (such as viewport-anchored modals)
  fall back to the current top of the stack as their parent.

An outside interaction dismisses every opted-in layer it fell outside of,
**except** a layer that contains the target and **any ancestor of such a
layer**. So clicking a `Select` option inside a `Popover` spares the Select (it
contains the click) and the Popover (its ancestor), while a true peer of the
Popover — a layer with no parent link to the hit layer — still dismisses. One
click closing every unrelated overlay is the peer behaviour; ancestry just stops
a nested layer from reading as a peer of its own host. Escape always targets the
innermost layer only.

**A host does not widen its `contains` to reach into whatever a child
portals.** That would invert ownership — the host would have to know every
component that might open inside it. Ancestry belongs to the layer stack,
which already sees every registration.

## Implementation

| Layer | Surface |
|-------|---------|
| `@inflatable-cookie/poodle-core` | `resolveOverlayPosition`, `observeAnchorMovement`, `pointAnchor`, `layerContains` (public root exports) |
| `@inflatable-cookie/poodle-core/internal` | `resolveClipRect`, `isAnchorClipped`, `resolvePortalTarget` (adapter helpers, not public contract) |
| `@inflatable-cookie/poodle-svelte` | `anchored` action (`use:anchored={{ anchor, placement, offset }}`) |
| `@inflatable-cookie/poodle-react` | `<AnchoredSurface anchor={…} placement={…} offset={…}>` |
| `@inflatable-cookie/poodle-core/styles` | `anchored-surface.css` — the shared `position: fixed` shell and the `data-anchor-hidden` rule |

Both framework primitives take the same options, so a contract describes the
behaviour once:

- `anchor` — the trigger element, or a **virtual anchor** (`pointAnchor(x, y)`)
  for pointer-positioned overlays such as context menus
- `placement` — the *requested* placement; the resolver may flip or shift it
- `offset` — gap between anchor and surface, in px
- `matchWidth` / `minWidth` — size the surface to the anchor, for listbox-style
  pickers that used to rely on an absolute inset
- `onPlacement` — reports the placement that survived collision resolution.
  Supplying it hands the consumer ownership of `data-placement`, for components
  that publish a coarser value there (`top` / `above`) than the resolver's

## Web Focus Return

Menu, popover and picker surfaces in Svelte and React share one close rule.
When the surface held focus and closes, Escape, a choice that closes it, a
trigger toggle and a programmatic close return focus to the invoking control.
An outside press keeps focus on the pressed control or returns it to the
invoker when the press lands on empty space.

The adapter waits one task for browser focus and key handling to settle. It
restores only when focus is on the body or still inside the closing surface.
Focus placed by the user or application stays where it landed. A surface that
never took focus leaves it alone. Reopening cancels a pending return.

A dialog opened from inside an overlay can return to its recorded control while
the overlay is still open. Once that control is removed with the overlay, the
dialog follows the overlay's recorded invoker. A later modal keeps its focus.

## Custom overlay bindings

Spread the three named parts returned by Svelte's `createOverlayBinding` or
React's `useOverlayBinding`. The root hosts the dismiss layer and holds the
trigger. The trigger anchors the surface, which portals to the theme root.

| Part | Attributes |
| --- | --- |
| `root` | `data-part="root"`, `data-state="open"\|"closed"` |
| `trigger` | `data-part="trigger"`, `data-state`, `aria-expanded` and `aria-controls` |
| `surface` | `data-part="surface"`, `data-state` and the surface `id` |

Both packages export `OverlayBinding` and `OverlayBindingOptions` from their
package roots and the `/types` subpaths. They accept the same options.

| Option | Behaviour |
| --- | --- |
| `open`, `onDismiss(reason)` | The caller owns open state. While open, the binding registers a host-aware layer and requests dismissal with `"escape"` or `"outside"`. The caller updates state in response. |
| `id` | Supply a unique surface ID or let the binding allocate one. It stays fixed for the binding's lifetime, including when the surface remounts. In Svelte the default ID is assigned on mount. Pass an ID derived from `$props.id()` when the server-rendered surface needs an ID. |
| `placement`, `offset`, `matchWidth`, `minWidth`, `onPlacement` | Forwarded to the positioning primitive with the trigger as anchor. Defaults to `"bottom-start"` with an 8 px gap and no width constraint. |
| `focusSurface` | When true, focus the first tabbable element when the open surface mounts. Defaults to false. |
| `restoreFocus` | When true, use the [web focus return rule](#web-focus-return) when the surface closes. Defaults to false. |

`data-state` follows `open`. The trigger's `aria-expanded` is true when the
overlay is open and its surface is mounted, and `aria-controls` then
references the surface ID. This allows a combobox to receive dismissal during
loading or an empty result while the listbox is absent. Keep the trigger
mounted and render the surface when its content is ready. The caller supplies
activation, the role and label appropriate to the control, and keyboard
behaviour within the surface.

In Svelte, create the binding during component initialization and use getters
to pass reactive options. The surface spread attaches the `anchored` action.

```svelte
<script lang="ts">
  import { createOverlayBinding } from "@inflatable-cookie/poodle-svelte";

  let open = $state(false);
  const overlay = createOverlayBinding({
    get open() { return open; },
    onDismiss: () => { open = false; },
    restoreFocus: true,
  });
</script>

<div {...overlay.root}>
  <button {...overlay.trigger} type="button" onclick={() => { open = !open; }}>
    Details
  </button>
  {#if open}
    <div {...overlay.surface} class="details-surface">Additional details</div>
  {/if}
</div>
```

In React, spread the surface props onto `AnchoredSurface` and keep the refs
provided by the hook.

```tsx
import { useState } from "react";
import { AnchoredSurface, useOverlayBinding } from "@inflatable-cookie/poodle-react";

export function Details() {
  const [open, setOpen] = useState(false);
  const overlay = useOverlayBinding({ open, onDismiss: () => setOpen(false), restoreFocus: true });

  return (
    <div {...overlay.root}>
      <button {...overlay.trigger} type="button" onClick={() => setOpen(!open)}>
        Details
      </button>
      {open && <AnchoredSurface {...overlay.surface} className="details-surface">Additional details</AnchoredSurface>}
    </div>
  );
}
```

### Custom-control style recipe

Load the base tokens, your selected theme and the anchored positioning shell
in the app entry.

```ts
import "@inflatable-cookie/poodle-core/tokens/styles.css";
import "@inflatable-cookie/poodle-core/tokens/theme-eclipse.css";
import "@inflatable-cookie/poodle-core/styles/anchored-surface.css";
```

Set `data-theme="eclipse"` on the theme root for this example. Scope the
appearance to the surface's own class and part attribute so it follows the
surface through the portal. Use semantic tokens and read the applicable
[public recipe hooks](../knowledge/architecture/007-appearance-recipe-contract.md)
with token defaults. Set inherited overrides on the theme root to reach both
trigger and surface.

```css
.details-surface[data-part="surface"] {
  z-index: var(--poodle-overlay-z-menu);
  padding: var(--poodle-space-control-y) var(--poodle-space-control-x);
  border: var(--poodle-border-width-default) solid var(--poodle-color-border-default);
  border-radius: var(--poodle-radius-surface);
  background: var(--poodle-recipe-popover-surface-fill, var(--poodle-color-background-elevated));
  color: var(--poodle-color-text-primary);
  box-shadow: var(--poodle-recipe-popover-surface-shadow, var(--poodle-elevation-overlay));
}
```

## Public Geometry Observation

Built-in surface elements remain private. A consumer that coordinates an
independent viewport may opt into immutable geometry changes through the
owning component. It must not query Poodle classes, roles, ids, portal targets,
or elements.

```ts
interface OverlayViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface OverlaySurfaceGeometry {
  surfaceId: string;
  rect: OverlayViewportRect;
  placement: OverlayPlacement | null;
  visible: boolean;
}

type OverlaySurfaceGeometryChange =
  | { type: "upsert"; surface: OverlaySurfaceGeometry }
  | { type: "remove"; surfaceId: string };
```

- Bounds use viewport CSS pixels and copied numbers, never `DOMRect`.
- `surfaceId` is opaque and stable for one mounted surface lifetime only.
- `upsert` follows initial positioning and every bounds, placement, or
  visibility change. Placement deduplication must not swallow geometry moves.
- `visible` is false when the anchor is hidden or the surface has zero area.
- `remove` fires once before unmount or destruction.
- One owning-component callback relays every surface it owns. A Menu includes
  nested submenu surfaces under independent ids.
- Server rendering emits no changes.

`Popover` and `Menu` expose this as `onSurfaceGeometryChange`. Svelte and React
use the same payload. This is an explicit per-component subscription, not a
global registry: opening an unrelated Tooltip, Select, or picker must not
silently enter a consumer's coordination policy.

The callback is web-only but host-neutral. Native renderers do not expose CSS
viewport geometry; browser elements, selectors, Tauri types, and consumer
policy do not enter the contract.

## Data Attributes

| Attribute | On | Meaning |
|-----------|----|---------|
| `data-poodle-anchored="true"` | surface | portalled and viewport-positioned; set by the primitive |
| `data-placement` | surface | the placement in effect after collision resolution |
| `data-anchor-hidden="true"` | surface | the anchor has scrolled out of its clipping ancestor |

## Exemptions

- **Modal layers** — `Dialog`, `Drawer`, `AlertDialog`, `CommandPalette`,
  `ToastHost`. These are viewport-anchored, not trigger-anchored; they portal
  (or are already fixed to the viewport) but have no anchor to track.
- **Nested submenu flyouts.** A submenu remains a DOM descendant of its
  already-portalled parent, preserving the owning menu's dismiss containment.
  It uses fixed viewport coordinates beside its row, tracks row movement,
  flips horizontally, clamps vertically and scrolls within its available height.
  Fixed positioning escapes the parent menu's scroll clipping; it does not add
  an in-flow box or a separate dismiss layer. A clipped row or hidden parent
  hides the flyout. Geometry observation reports each surface independently.
- **In-flow disclosure panels** — `NavigationMenu`'s viewport, `Accordion`,
  `Collapsible`. These take space in the layout and are not overlays.

## Testing

A component with an anchored surface asserts, in both frameworks:

- the surface is not reachable from the render container, and
  `surface.closest('.poodle-<component>')` is null
- `data-poodle-anchored` is `"true"`
- a pointer interaction inside the surface does not dismiss the layer
- an opted-in observer receives copied viewport geometry after positioning,
  movement, visibility changes, and teardown

Because the surface leaves the container, tests reach it through the trigger's
`aria-controls` rather than a container query — which also keeps concurrently
rendered instances apart.

## Layering: Escaping A Clipping Ancestor Costs You The Stacking Context

Portalling to the theme root is what stops a scrolling or transformed ancestor
clipping a surface. It also takes the surface *out of* whatever opened it, and
that has a price nobody paid until a popover was opened from inside a dialog:

- `overlay.z.menu` is **400**, `overlay.z.dialog` is **800**
- portalled to the same root, the popover is no longer a descendant of the
  dialog, so nothing lifts it — it renders *behind* the modal that opened it,
  visible through the scrim and impossible to click

Raising the menu token above the dialog token only moves the bug: a page-level
menu would then float over an unrelated modal.

**So the layer is read from the DOM when the surface opens.** The trigger is
still inside the dialog at that moment, so walking its ancestors finds the
dialog's stacking context; `resolveLayerZIndex` returns one above the highest it
finds, and the surface keeps its own token when nothing outranks it. That
composes to any depth — a popover in a dialog in a drawer — with no context
plumbing.

Measured in a browser, on the shipped stylesheet: dialog `800`, popover `801`.
With the lift removed, the popover reports `400`, which is the reported bug.

**Every anchored surface must go through the primitive for this to hold.** A
component that portals itself and sets its own `z-index` from a token will
reproduce the bug exactly.
