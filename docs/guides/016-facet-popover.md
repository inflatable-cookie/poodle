# Build a facet popover from core behaviour

The [standalone Svelte recipe](../../packages/svelte/preview/src/recipes/facet-popover/FacetPopover.svelte) uses public core transitions and `createOverlayBinding`. Run `effigy svelte:preview` and open `http://localhost:4173/facet-popover.html`. The [React parity example](../../packages/react/components/test/FacetPopover.test.tsx) uses the same pattern with `useOverlayBinding` and `AnchoredSurface`.

1. Load the public token, theme and anchored-surface styles as in the [entry](../../packages/svelte/preview/src/recipes/facet-popover/main.ts). Style the portalled surface on its own class with semantic tokens and popover recipe hooks.
2. Pass controlled open state and a dismissal callback to the binding. Use `popoverTransition` for toggle, open, Escape and outside intents; enable `focusSurface` and `restoreFocus` to execute the matching focus policy. Native buttons provide click, Enter and Space activation; ArrowDown also opens the menu.
3. Give the trigger `aria-haspopup="menu"` and the surface a named `menu` role. Render native buttons as `menuitemcheckbox` with `aria-checked`, one roving tab stop, and disabled options. Map arrows, Home and End to `moveActiveOption`, then focus the resulting row. Toggle with `selectionTransition` in multiple mode and announce changes in a persistent status region. Escape and outside interaction close the menu and restore trigger focus.

## Comparison with Async Tag Combobox: does a generic parts API earn its cost?

Both recipes hand-write labels, roles, state projection, keyboard-to-intent mapping, selection announcements and visual styling. Both connect controlled state to overlay dismissal, but the binding already supplies the repeated root, trigger and surface wiring. The [combobox](015-async-tag-combobox.md) additionally owns async requests, IME handling, active-descendant IDs and input focus; this menu owns roving DOM focus, checkbox state and button activation. Their keyboard and ARIA contracts differ substantially.

**Recommendation: do not add a generic parts factory or interpreter yet.** The two controls demonstrate shared transitions and overlay wiring, but not a repeated binding problem beyond what the existing overlay binding solves. A factory would still need control-specific roles, focus and event policies. Revisit only when further controls expose the same unsolved binding work, with concrete examples of the duplication it would remove.
