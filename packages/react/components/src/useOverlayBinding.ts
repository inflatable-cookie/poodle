import {
  getFocusableElements,
  layerContains,
  registerDismissLayer,
} from "@inflatable-cookie/poodle-core";
import { useId, useLayoutEffect, useRef, useState } from "react";

import type { OverlayBinding, OverlayBindingOptions } from "./types";

/** Bind a controlled overlay to a root, trigger and AnchoredSurface. */
export function useOverlayBinding(options: OverlayBindingOptions): OverlayBinding {
  const { open, onDismiss, focusSurface, restoreFocus, placement, offset, matchWidth, minWidth, onPlacement } =
    options;
  const generatedId = useId();
  const [id] = useState(options.id ?? `poodle-overlay-${generatedId}`);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const dismiss = useRef(onDismiss);
  const wasOpen = useRef(false);
  const state = open ? "open" : "closed";
  const expanded = open && surface !== null;

  useLayoutEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);

  useLayoutEffect(() => {
    if (!open || !root || !trigger) return;
    return registerDismissLayer({
      hostElement: root,
      contains: (target) => layerContains(target, root, trigger, surface),
      dismissOnOutsideInteract: true,
      onDismiss: (reason) => dismiss.current(reason),
    });
  }, [open, root, trigger, surface]);

  useLayoutEffect(() => {
    if (open && focusSurface) getFocusableElements(surface)[0]?.focus();
  }, [open, focusSurface, surface]);

  useLayoutEffect(() => {
    if (wasOpen.current && !open && restoreFocus && trigger?.isConnected) trigger.focus();
    wasOpen.current = open;
  }, [open, restoreFocus, trigger]);

  return {
    root: { "data-part": "root", "data-state": state, ref: setRoot },
    trigger: {
      "data-part": "trigger",
      "data-state": state,
      "aria-expanded": expanded,
      "aria-controls": expanded ? id : undefined,
      ref: setTrigger,
    },
    surface: {
      id,
      "data-part": "surface",
      "data-state": state,
      ref: setSurface,
      anchor: trigger,
      placement,
      offset,
      matchWidth,
      minWidth,
      onPlacement,
    },
  };
}
