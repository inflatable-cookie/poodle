import { createOverlayFocusReturn } from "@inflatable-cookie/poodle-core/internal";
import { onDestroy } from "svelte";

/** Connect the shared focus rule to the committed DOM, including portalled elements. */
export function bindOverlayFocusReturn(
  surface: () => Element | null,
  trigger: () => HTMLElement | null,
): void {
  const update = createOverlayFocusReturn();
  $effect(() => {
    const node = surface();
    const opener = node ? trigger() : null;
    // Remember a switching trigger (e.g. Menubar) before its open index resets.
    update(node, () => (opener?.isConnected ? opener : trigger()));
  });
  onDestroy(() => update(null, () => null));
}
