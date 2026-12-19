import { createOverlayFocusReturn } from "@inflatable-cookie/poodle-core/internal";
import { useLayoutEffect, useState } from "react";

/** Connect the shared focus rule to the committed DOM, including portalled refs. */
export function useOverlayFocusReturn(
  surface: () => Element | null,
  trigger: () => HTMLElement | null,
): void {
  const [update] = useState(createOverlayFocusReturn);
  useLayoutEffect(() => {
    update(surface(), trigger);
  });
  useLayoutEffect(() => () => update(null, () => null), [update]);
}
