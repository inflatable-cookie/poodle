/**
 * Focusable-element query. Extracted from
 * packages/svelte/components/src/internal.ts — behavior unchanged.
 */

const NON_EDITABLE_FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "area[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const FOCUSABLE_SELECTOR = `${NON_EDITABLE_FOCUSABLE_SELECTOR}, [contenteditable]:not([contenteditable="false" i])`;

/**
 * Tab-key focus trap for modal surfaces: wraps focus from last→first and
 * first→last; when focus sits on the surface itself or outside the focusable
 * list, treats that as a boundary and wraps in; with no focusable children,
 * focus pins to the surface itself. Call from the surface's keydown handler;
 * non-Tab keys are ignored.
 */
export function trapFocusKeydown(surface: HTMLElement | null, event: KeyboardEvent): void {
  if (event.key !== "Tab" || !surface) {
    return;
  }

  const focusable = getFocusableElements(surface);

  if (focusable.length === 0) {
    event.preventDefault();
    surface.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable.at(-1);
  const active = surface.ownerDocument.activeElement;
  const elements: ReadonlyArray<Element> = focusable;
  const activeIndex = active ? elements.indexOf(active) : -1;

  if (event.shiftKey) {
    if (activeIndex <= 0) {
      event.preventDefault();
      last?.focus();
    }
    return;
  }

  if (activeIndex === -1 || activeIndex === focusable.length - 1) {
    event.preventDefault();
    first?.focus();
  }
}

function isNestedContentEditable(element: HTMLElement): boolean {
  const value = element.getAttribute("contenteditable");
  if (value === null || value.toLowerCase() === "false") {
    return false;
  }

  const ancestor = element.parentElement?.closest("[contenteditable]");
  if (!ancestor) {
    return false;
  }

  const ancestorValue = ancestor.getAttribute("contenteditable");
  return ancestorValue !== null && ancestorValue.toLowerCase() !== "false";
}

function isDisabledByFieldset(element: HTMLElement): boolean {
  if (!element.matches("button, input, select, textarea")) {
    return false;
  }

  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (!ancestor.matches("fieldset[disabled]")) {
      continue;
    }
    const legend = Array.from(ancestor.children).find((child) => child.localName === "legend");
    if (!legend?.contains(element)) {
      return true;
    }
  }
  return false;
}

function isTabbable(element: HTMLElement): boolean {
  if (
    element.closest("[hidden]") !== null ||
    element.getClientRects().length === 0 ||
    element.ownerDocument.defaultView?.getComputedStyle(element).visibility === "hidden" ||
    element.matches(":disabled") ||
    isDisabledByFieldset(element)
  ) {
    return false;
  }

  if (element.matches("input[type=hidden]")) {
    return false;
  }

  const tabindex = element.getAttribute("tabindex");
  if (tabindex !== null) {
    const parsed = Number.parseInt(tabindex, 10);
    if (!Number.isNaN(parsed) && parsed < 0) {
      return false;
    }
  }

  if (isNestedContentEditable(element) && !element.matches(NON_EDITABLE_FOCUSABLE_SELECTOR)) {
    return false;
  }

  return element.closest("[inert]") === null;
}

/**
 * True when nothing the application chose holds focus: focus is on the body,
 * or still inside a surface that is closing. Overlays restore focus only into
 * a vacuum, so they never overwrite focus the application or user has placed.
 */
export function isFocusVacuum(closingSurface: Element | null | undefined): boolean {
  const owner = closingSurface?.ownerDocument ?? document;
  const active = owner.activeElement;
  return active === null || active === owner.body || (closingSurface?.contains(active) ?? false);
}

const focusSuccessors = new WeakMap<Element, () => HTMLElement | null>();

/**
 * Names the element that stands in for a transient surface once it is gone. A
 * Dialog opened from a menu item records that item as its return target, and
 * the host may close the menu at any later time, so no focus move made by the
 * menu itself can be early enough in every ordering.
 */
export function setFocusSuccessor(surface: Element, successor: () => HTMLElement | null): void {
  focusSuccessors.set(surface, successor);
}

/**
 * Where to return focus for a recorded target: the target itself while it is in
 * the document, otherwise the successor of the surface it was removed with.
 */
export function resolveFocusReturn(target: HTMLElement): HTMLElement {
  const visited = new Set<HTMLElement>();
  let next = target;
  while (!next.isConnected && !visited.has(next)) {
    visited.add(next);
    let successor: HTMLElement | null = null;
    for (let node: Element | null = next; node && !successor; node = node.parentElement) {
      successor = focusSuccessors.get(node)?.() ?? null;
    }
    if (!successor) {
      break;
    }
    next = successor;
  }
  return next;
}

/** An overlay ranked by when it opened. */
export interface FocusLayer {
  /**
   * Where focus goes back to when this layer closes: what held it at the open,
   * or the target handed on by a layer that was going away.
   */
  readonly returnTarget: HTMLElement | null;
  /**
   * True when a modal that opened after this layer is still open and does not
   * hold `target`: focusing it would reach behind that modal.
   */
  isBehindLaterModal(target: Node): boolean;
  /** Call when the layer closes. The layer keeps its rank afterwards. */
  release(): void;
}

interface FocusLayerRecord {
  surface: () => Element | null;
  isModal: () => boolean;
  isOpen: () => boolean;
  readonly returnTarget: HTMLElement | null;
  released: boolean;
}

let openedLayers = 0;
/**
 * Open layers, plus released ones for the rest of the current task so that a
 * replacement opening in the same update can take over their return target.
 */
const focusLayers = new Map<number, FocusLayerRecord>();

/** SVG elements take focus too, so this is wider than `instanceof HTMLElement`. */
function canTakeFocus(element: Element | null): element is HTMLElement {
  return element !== null && "focus" in element;
}

/**
 * The return target for an overlay that is opening. A control that stays on the
 * page is kept as it is. Focus that is on the body, or inside an overlay that
 * is going away, was left there by that overlay, so its target is taken over.
 */
function captureReturnTarget(surface: Element | null, focused: Element | null): HTMLElement | null {
  const active = canTakeFocus(focused) ? focused : null;
  // Latest first, so a target inside a lower closing layer falls through to it.
  const leaving = [...focusLayers.values()]
    .filter((layer) => layer.released || !layer.isOpen())
    .reverse();
  const surfaces = [surface, ...leaving.map((layer) => layer.surface())];
  const isGoing = (node: Node) => surfaces.some((candidate) => candidate?.contains(node) ?? false);

  if (active !== null && active !== document.body && active.isConnected && !isGoing(active)) {
    return active;
  }

  const inherited = leaving.flatMap(({ returnTarget }) =>
    returnTarget !== null && returnTarget !== document.body ? [returnTarget] : [],
  );
  const usable = inherited.find((target) => {
    const next = resolveFocusReturn(target);
    return next.isConnected && !isGoing(next);
  });

  if (active !== null && !active.isConnected) {
    return usable ?? active;
  }
  return usable ?? inherited[0] ?? (active !== null && isGoing(active) ? null : active);
}

export function openFocusLayer(
  surface: () => Element | null,
  isModal: () => boolean,
  isOpen: () => boolean = () => true,
  focused: Element | null = document.activeElement,
): FocusLayer {
  const returnTarget = captureReturnTarget(surface(), focused);
  return registerFocusLayer({ surface, isModal, isOpen, returnTarget, released: false });
}

function registerFocusLayer(record: FocusLayerRecord): FocusLayer {
  const rank = ++openedLayers;
  focusLayers.set(rank, record);

  return {
    get returnTarget() {
      return record.returnTarget;
    },
    isBehindLaterModal: (target) =>
      [...focusLayers].some(
        ([other, layer]) =>
          other > rank &&
          !layer.released &&
          layer.isModal() &&
          !(layer.surface()?.contains(target) ?? false),
      ),
    release: () => {
      if (record.released) {
        return;
      }
      record.released = true;
      // The component may be gone before a replacement asks.
      const closed = record.surface();
      record.surface = () => closed;
      setTimeout(() => focusLayers.delete(rank), 0);
    },
  };
}

/**
 * Returns focus to `target` one macrotask after its overlay closed or was
 * removed, so a pending keyup dispatches before the trigger can be
 * re-activated. Focus moves only out of a vacuum, and never behind a modal that
 * opened after the closing overlay. Returns a cancel function for a reopen.
 */
export function queueFocusReturn(
  target: HTMLElement | (() => HTMLElement | null),
  closingSurface: Element | null,
  layer: FocusLayer | null,
  options?: FocusOptions,
): () => void {
  const timer = setTimeout(() => {
    if (!isFocusVacuum(closingSurface)) {
      return;
    }

    const destination = typeof target === "function" ? target() : target;
    if (!destination) {
      return;
    }
    const next = resolveFocusReturn(destination);
    if (next.isConnected && !layer?.isBehindLaterModal(next)) {
      next.focus(options);
    }
  }, 0);

  return () => clearTimeout(timer);
}

/**
 * Tracks the focus owned by a transient overlay. Feed it the committed open
 * surface (or null on close) and a resolver for that surface's invoking control.
 * A later commit of the same surface can update the resolver.
 */
export function createOverlayFocusReturn(): (
  surface: Element | null,
  resolveTrigger: () => HTMLElement | null,
) => void {
  let current: {
    surface: Element;
    resolveTrigger: () => HTMLElement | null;
    close: () => void;
  } | null = null;
  let cancelReturn: (() => void) | undefined;

  return (surface, resolveTrigger) => {
    if (current && current.surface === surface) {
      current.resolveTrigger = resolveTrigger;
      return;
    }

    current?.close();
    current = null;
    if (!surface) {
      return;
    }

    cancelReturn?.();
    const owner = surface.ownerDocument;
    let ownedFocus = surface.contains(owner.activeElement);
    const onFocusIn = () => {
      ownedFocus = surface.contains(owner.activeElement);
    };
    owner.addEventListener("focusin", onFocusIn, true);

    // The resolver belongs to this surface, so a dialog can follow it later.
    const successor = () => connection.resolveTrigger();
    const layer = registerFocusLayer({
      surface: () => surface,
      isModal: () => false,
      isOpen: () => surface.isConnected,
      get returnTarget() {
        return ownedFocus ? successor() : null;
      },
      released: false,
    });
    const connection = {
      surface,
      resolveTrigger,
      close() {
        owner.removeEventListener("focusin", onFocusIn, true);
        layer.release();
        if (ownedFocus) {
          // Let mousedown place focus and keep the page still during the press.
          cancelReturn = queueFocusReturn(successor, surface, layer, { preventScroll: true });
        }
      },
    };
    current = connection;
    setFocusSuccessor(surface, successor);
  };
}

/** First connected control in a context menu's recorded invocation path. */
export function firstFocusReturnTarget(candidates: ReadonlyArray<HTMLElement>): HTMLElement | null {
  return (
    candidates.find(
      (candidate) =>
        candidate.isConnected &&
        !candidate.matches(':disabled, input[type="hidden"]') &&
        !candidate.closest("[hidden], [inert]") &&
        candidate.getClientRects().length > 0 &&
        candidate.ownerDocument.defaultView?.getComputedStyle(candidate).visibility !== "hidden" &&
        (candidate.hasAttribute("tabindex") || candidate.matches(FOCUSABLE_SELECTOR)),
    ) ?? null
  );
}

const TRIGGER_CONTROL_SELECTOR =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * The element that should regain focus when a triggered overlay closes. An
 * interactive trigger's wrapper is inert, so focus belongs on the control the
 * caller composed inside it; otherwise the wrapper is the control.
 */
export function resolveTriggerControl(
  wrapper: HTMLElement | null,
  triggerIsInteractive: boolean,
): HTMLElement | null {
  return triggerIsInteractive
    ? (wrapper?.querySelector<HTMLElement>(TRIGGER_CONTROL_SELECTOR) ?? wrapper)
    : wrapper;
}

export function getFocusableElements(root: HTMLElement | null): Array<HTMLElement> {
  if (!root) {
    return [];
  }

  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    .filter(isTabbable)
    .sort((a, b) => {
      const aOrder = a.tabIndex > 0 ? a.tabIndex : Number.POSITIVE_INFINITY;
      const bOrder = b.tabIndex > 0 ? b.tabIndex : Number.POSITIVE_INFINITY;
      return aOrder - bOrder;
    });
}
