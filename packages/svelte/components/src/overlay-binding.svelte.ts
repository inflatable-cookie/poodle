import {
  getFocusableElements,
  layerContains,
  registerDismissLayer,
} from "@inflatable-cookie/poodle-core";
import { createInstanceId } from "@inflatable-cookie/poodle-core/internal";
import { onMount, untrack } from "svelte";
import { createAttachmentKey, type Attachment } from "svelte/attachments";

import { anchored, type AnchoredOptions } from "./anchored";
import type { OverlayBinding, OverlayBindingOptions } from "./types";

const attachment = createAttachmentKey();

/** Create a controlled overlay during component initialization. Use getters for reactive options. */
export function createOverlayBinding(options: OverlayBindingOptions): OverlayBinding {
  const suppliedId = options.id;
  let generatedId = $state<string>();
  let root = $state<HTMLElement | null>(null);
  let trigger = $state<HTMLElement | null>(null);
  let surface = $state<HTMLElement | null>(null);
  let wasOpen = false;

  if (suppliedId === undefined) {
    onMount(() => {
      generatedId = createInstanceId("overlay-binding");
    });
  }

  const id = $derived(suppliedId ?? generatedId);
  const state = $derived(options.open ? "open" : "closed");
  const expanded = $derived(options.open && surface !== null);
  const position = $derived<AnchoredOptions>({
    anchor: trigger,
    placement: options.placement,
    offset: options.offset,
    matchWidth: options.matchWidth,
    minWidth: options.minWidth,
    onPlacement: options.onPlacement,
  });

  const attachRoot: Attachment<HTMLElement> = (node) => {
    root = node;
    return () => {
      root = null;
    };
  };

  const attachTrigger: Attachment<HTMLElement> = (node) => {
    trigger = node;
    return () => {
      trigger = null;
    };
  };

  const attachSurface: Attachment<HTMLElement> = (node) => {
    surface = node;
    const positioning = untrack(() => anchored(node, position));
    $effect(() => {
      const next = position;
      untrack(() => positioning.update(next));
    });
    return () => {
      surface = null;
      positioning.destroy();
    };
  };

  $effect(() => {
    if (!options.open || !root || !trigger) return;
    const parts = [root, trigger, surface];
    return registerDismissLayer({
      hostElement: root,
      contains: (target) => layerContains(target, ...parts),
      dismissOnOutsideInteract: true,
      onDismiss: (reason) => options.onDismiss(reason),
    });
  });

  $effect(() => {
    if (options.open && options.focusSurface) getFocusableElements(surface)[0]?.focus();
  });

  $effect(() => {
    const { open, restoreFocus } = options;
    if (wasOpen && !open && restoreFocus && trigger?.isConnected) trigger.focus();
    wasOpen = open;
  });

  return {
    get root(): OverlayBinding["root"] {
      return { "data-part": "root", "data-state": state, [attachment]: attachRoot };
    },
    get trigger(): OverlayBinding["trigger"] {
      return {
        "data-part": "trigger",
        "data-state": state,
        "aria-expanded": expanded,
        "aria-controls": expanded ? id : undefined,
        [attachment]: attachTrigger,
      };
    },
    get surface(): OverlayBinding["surface"] {
      return { id, "data-part": "surface", "data-state": state, [attachment]: attachSurface };
    },
  };
}
