import type {
  DragActivationDistance,
  DragActivationHold,
  DragInputKind,
  DragSourceRegistration,
} from "./types";
import { eventPath, interactiveHost, isDisabled, resolveHandle } from "./dom-helpers";
import type { DragConnection, DragRegistry, DragState, SourceEntry } from "./state";
import { isDomInstance } from "../native-types";
import { crossWindowCarries, exportCarries } from "./external-sources";
import type { createExternalSources } from "./external-sources";
import type { createSessionDriver } from "./session";
import type { createDropGeometry } from "./geometry";
import type { createDragPresentation } from "./presentation";

const DEFAULT_MOUSE_DISTANCE = 4;

const DEFAULT_PEN_DISTANCE = 4;

const DEFAULT_TOUCH_HOLD_MS = 250;

const DEFAULT_TOUCH_TOLERANCE = 12;

const TOUCH_ACTION = "touch-action";

interface PointerGesture {
  pointerId: number;
  pointerType: DragInputKind;
  originX: number;
  originY: number;
  x: number;
  y: number;
  sourceId: string;
  sessionId: string;
  activated: boolean;
  /**
   * The activation constraint is already satisfied.
   *
   * A host-backed source can satisfy this before preparation finishes or
   * before the browser starts its native gesture.
   */
  thresholdReached: boolean;
  holdTimer: ReturnType<typeof setTimeout> | null;
  captureElement: Element | null;
  restoredTouchAction: string | null;
}

function asInputKind(pointerType: string): DragInputKind {
  if (pointerType === "touch" || pointerType === "pen") {
    return pointerType;
  }
  return "mouse";
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function styledElement(element: Element): (Element & { style: CSSStyleDeclaration }) | null {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Elements with inline style expose the CSSStyleDeclaration web API across HTML, SVG, and MathML.
  return "style" in element ? (element as Element & { style: CSSStyleDeclaration }) : null;
}

function canPointerCapture(element: Element): boolean {
  return typeof element.setPointerCapture === "function";
}

function activationFor(registration: DragSourceRegistration, kind: "touch"): DragActivationHold;

function activationFor(
  registration: DragSourceRegistration,
  kind: Exclude<DragInputKind, "touch">,
): DragActivationDistance;

function activationFor(
  registration: DragSourceRegistration,
  kind: DragInputKind,
): DragActivationDistance | DragActivationHold {
  const authored = registration.activation;
  if (kind === "touch") {
    return {
      holdMs: authored?.touch?.holdMs ?? DEFAULT_TOUCH_HOLD_MS,
      tolerance: authored?.touch?.tolerance ?? DEFAULT_TOUCH_TOLERANCE,
    };
  }
  if (kind === "pen") {
    return { distance: authored?.pen?.distance ?? DEFAULT_PEN_DISTANCE };
  }
  return { distance: authored?.mouse?.distance ?? DEFAULT_MOUSE_DISTANCE };
}

function restoreInlineUserSelect(
  style: CSSStyleDeclaration,
  property: string,
  restored: { value: string; priority: string } | undefined,
): void {
  if (!restored || restored.value === "") {
    style.removeProperty(property);
  } else {
    style.setProperty(property, restored.value, restored.priority);
  }
}

function isPrimaryPointer(event: PointerEvent): boolean {
  if (event.pointerType === "touch") {
    return event.isPrimary !== false;
  }
  return event.button === 0;
}

export function createPointerSensor(
  state: DragState,
  registry: DragRegistry,
  connection: DragConnection,
  dependencies: {
    session: Pick<
      ReturnType<typeof createSessionDriver>,
      "dispatch" | "beginSession" | "currentPhase"
    >;
    geometry: Pick<
      ReturnType<typeof createDropGeometry>,
      "stopAutoScroll" | "hitTest" | "startAutoScroll" | "markLayoutDirty" | "scheduleAutoScroll"
    >;
    externalSources: Pick<
      ReturnType<typeof createExternalSources>,
      "waitsForNativeDragStart" | "startSensorTransport"
    >;
    presentation: Pick<ReturnType<typeof createDragPresentation>, "notify">;
    createSessionId: () => string;
  },
) {
  const { createSessionId } = dependencies;
  let gesture: PointerGesture | null = null;

  let moveFrame: number | null = null;

  let pendingMove: { x: number; y: number } | null = null;

  let restoredRootUserSelect: { value: string; priority: string } | undefined;

  let restoredRootWebkitUserSelect: { value: string; priority: string } | undefined;

  let compatibilityClickSource: Element | null = null;

  let compatibilityClickExpiry: ReturnType<typeof setTimeout> | null = null;

  function gestureCanContinueLocally(sessionId: string): boolean {
    if (!gesture || gesture.sessionId !== sessionId || gesture.activated) {
      return false;
    }
    const source = registry.sources.get(gesture.sourceId);
    return source !== undefined && !source.registration.disabled && source.element.isConnected;
  }

  function releasePointerHardware(): void {
    if (moveFrame !== null && connection.connectedWindow) {
      connection.connectedWindow.cancelAnimationFrame(moveFrame);
      moveFrame = null;
    }
    pendingMove = null;

    if (gesture?.holdTimer !== null && gesture?.holdTimer !== undefined) {
      clearTimeout(gesture.holdTimer);
      gesture.holdTimer = null;
    }

    const captureStyle = gesture?.captureElement ? styledElement(gesture.captureElement) : null;
    if (captureStyle) {
      if (gesture?.restoredTouchAction === null) {
        captureStyle.style.removeProperty(TOUCH_ACTION);
      } else if (gesture?.restoredTouchAction) {
        captureStyle.style.setProperty(TOUCH_ACTION, gesture.restoredTouchAction);
      }
    }

    if (gesture?.captureElement && canPointerCapture(gesture.captureElement)) {
      try {
        gesture.captureElement.releasePointerCapture(gesture.pointerId);
      } catch {
        // Capture may already have been released by the browser.
      }
    }

    restoreRootUserSelect();
  }

  function suppressRootUserSelect(): void {
    const rootStyle = connection.connectedRoot ? styledElement(connection.connectedRoot) : null;
    if (!rootStyle || restoredRootUserSelect !== undefined) {
      return;
    }
    restoredRootUserSelect = {
      value: rootStyle.style.getPropertyValue("user-select"),
      priority: rootStyle.style.getPropertyPriority("user-select"),
    };
    restoredRootWebkitUserSelect = {
      value: rootStyle.style.getPropertyValue("-webkit-user-select"),
      priority: rootStyle.style.getPropertyPriority("-webkit-user-select"),
    };
    rootStyle.style.setProperty("user-select", "none");
    rootStyle.style.setProperty("-webkit-user-select", "none");
  }

  function restoreRootUserSelect(): void {
    if (!connection.connectedRoot || restoredRootUserSelect === undefined) {
      return;
    }
    const style = styledElement(connection.connectedRoot);
    if (style) {
      restoreInlineUserSelect(style.style, "user-select", restoredRootUserSelect);
      restoreInlineUserSelect(style.style, "-webkit-user-select", restoredRootWebkitUserSelect);
    }
    restoredRootUserSelect = undefined;
    restoredRootWebkitUserSelect = undefined;
  }

  function clearCompatibilityClickGuard(): void {
    if (compatibilityClickExpiry !== null) {
      clearTimeout(compatibilityClickExpiry);
      compatibilityClickExpiry = null;
    }
    compatibilityClickSource = null;
  }

  function armCompatibilityClickGuard(source: Element): void {
    clearCompatibilityClickGuard();
    compatibilityClickSource = source;
    const win = connection.connectedWindow;
    compatibilityClickExpiry = setTimeout(() => {
      compatibilityClickExpiry = null;
      if (win && typeof win.requestAnimationFrame === "function") {
        win.requestAnimationFrame(() => {
          compatibilityClickSource = null;
        });
      } else {
        compatibilityClickSource = null;
      }
    }, 0);
  }

  function onCompatibilityClick(event: Event): void {
    const source = compatibilityClickSource;
    if (!source) {
      return;
    }
    if (!eventPath(event).includes(source)) {
      return;
    }
    clearCompatibilityClickGuard();
    event.stopImmediatePropagation();
    if (event.cancelable) {
      event.preventDefault();
    }
  }

  /**
   * Give up a gesture that never became a drag.
   *
   * A local source has nothing to give up — no session exists before
   * activation. A cross-window source does: its preparation started at
   * pointer-down, so a tap, a scroll, an Escape, or a pointer cancel has to
   * release the host lease rather than leave it allocated for a drag that will
   * never happen.
   */
  function abandonUnarmedGesture(): void {
    const pending = gesture;
    if (
      pending &&
      state.context.session?.sessionId === pending.sessionId &&
      state.phase !== "idle" &&
      state.phase !== "ended" &&
      state.phase !== "cancelled"
    ) {
      dependencies.session.dispatch({ type: "CANCEL", sessionId: pending.sessionId });
    }
    dependencies.geometry.stopAutoScroll();
    releasePointerHardware();
    gesture = null;
    state.inputKind = null;
    state.pointerPosition = null;
  }

  function stopCandidate(): void {
    if (gesture && !gesture.activated) {
      abandonUnarmedGesture();
    }
  }

  /**
   * Movement, the hold timer, and preparation can each supply the last
   * prerequisite. Native transports wait for browser dragstart.
   */
  function tryActivatePointerGesture(sessionId: string): void {
    const pending = gesture;
    if (pending?.sessionId !== sessionId || pending.activated || !pending.thresholdReached) {
      return;
    }
    const source = registry.sources.get(pending.sourceId);
    if (!source || source.registration.disabled) {
      return;
    }
    if (state.phase === "idle") {
      dependencies.session.beginSession(
        source,
        pending.pointerType,
        pending.x,
        pending.y,
        sessionId,
      );
    }
    if (
      gesture !== pending ||
      state.context.session?.sessionId !== sessionId ||
      dependencies.session.currentPhase() !== "armed" ||
      dependencies.externalSources.waitsForNativeDragStart(sessionId, pending.pointerType)
    ) {
      return;
    }
    const handle = resolveHandle(source.element, source.registration.handle);
    activate(sessionId, handle, pending.pointerId);
    if (gesture === pending && pending.activated) {
      dependencies.geometry.hitTest(pending.x, pending.y);
    }
  }

  function activate(
    sessionId: string,
    captureElement: Element | null,
    pointerId: number | null,
  ): void {
    dependencies.session.dispatch({ type: "ACTIVATE", sessionId });
    if (state.phase !== "dragging" || state.context.session?.sessionId !== sessionId) {
      return;
    }

    if (gesture) {
      gesture.activated = true;
    }

    suppressRootUserSelect();

    if (captureElement && pointerId !== null) {
      const style = styledElement(captureElement);
      const restored = style?.style.getPropertyValue(TOUCH_ACTION) || null;
      style?.style.setProperty(TOUCH_ACTION, "none");
      if (canPointerCapture(captureElement)) {
        try {
          captureElement.setPointerCapture(pointerId);
        } catch {
          // jsdom and some test doubles do not implement capture.
        }
      }
      if (gesture) {
        gesture.captureElement = captureElement;
        gesture.restoredTouchAction = restored;
      }
    }
    dependencies.geometry.startAutoScroll();
    dependencies.externalSources.startSensorTransport(sessionId, state.inputKind ?? "mouse");
    dependencies.presentation.notify();
  }

  function sourceFromEvent(event: Event): SourceEntry | null {
    for (const node of eventPath(event)) {
      if (!isDomInstance(node, Element)) {
        continue;
      }
      const id = registry.sourcesByElement.get(node);
      if (id === undefined) {
        continue;
      }
      const entry = registry.sources.get(id);
      if (!entry || entry.registration.disabled || isDisabled(entry.element)) {
        continue;
      }
      const handle = resolveHandle(entry.element, entry.registration.handle);
      const target = event.target;
      if (isDomInstance(target, Node) && !handle.contains(target) && handle !== target) {
        continue;
      }
      const interactive = interactiveHost(target);
      if (interactive && interactive !== handle) {
        continue;
      }
      return entry;
    }
    return null;
  }

  function onPointerDown(event: Event): void {
    if (!isDomInstance(event, PointerEvent)) {
      return;
    }
    if (!isPrimaryPointer(event)) {
      return;
    }
    if (!gesture) {
      clearCompatibilityClickGuard();
    }
    if (gesture || state.phase !== "idle") {
      return;
    }

    const source = sourceFromEvent(event);
    if (!source) {
      return;
    }
    if (
      connection.connectedRoot &&
      !connection.connectedRoot.contains(source.element) &&
      connection.connectedRoot !== source.element
    ) {
      return;
    }

    // A committed drop (or any other DOM move) can relocate the same
    // registered elements without a resize. Remeasure from this press.
    dependencies.geometry.markLayoutDirty();

    const kind = asInputKind(event.pointerType);
    const sessionId = createSessionId();
    state.inputKind = kind;
    state.pointerPosition = { x: event.clientX, y: event.clientY };
    gesture = {
      pointerId: event.pointerId,
      pointerType: kind,
      originX: event.clientX,
      originY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      sourceId: source.registration.sourceId,
      sessionId,
      activated: false,
      thresholdReached: false,
      holdTimer: null,
      captureElement: null,
      restoredTouchAction: null,
    };

    // The accepted pre-drag gesture, which is where host preparation belongs:
    // a lease allocated inside the activation threshold would have to be
    // allocated synchronously, and a host that cannot answer synchronously
    // would have to be refused.
    const bridge = source.registration.crossWindowSourceBridge;
    const exportBridge = source.registration.fileExportBridge;
    if (
      (bridge && crossWindowCarries(bridge, kind)) ||
      (exportBridge && exportCarries(exportBridge, kind))
    ) {
      dependencies.session.beginSession(source, kind, event.clientX, event.clientY, sessionId);
      if (gesture?.sessionId !== sessionId) {
        return;
      }
    }

    // Accepted press: suppress native text selection before the pointer can
    // paint a range. Capture still waits for activation so scrolling wins on
    // a tap, and click/row-selection handlers still fire on release.
    suppressRootUserSelect();

    if (kind === "touch") {
      const touch = activationFor(source.registration, "touch");
      gesture.holdTimer = setTimeout(() => {
        if (connection.destroyed || !connection.connectedRoot) {
          return;
        }
        if (!gesture || gesture.sessionId !== sessionId || gesture.activated) {
          return;
        }
        gesture.thresholdReached = true;
        tryActivatePointerGesture(sessionId);
      }, touch.holdMs);
      return;
    }
  }

  function flushMove(x: number, y: number): void {
    if (!gesture) {
      return;
    }
    gesture.x = x;
    gesture.y = y;
    state.pointerPosition = { x, y };

    if (!gesture.activated) {
      const source = registry.sources.get(gesture.sourceId);
      if (!source) {
        return;
      }
      const kind = gesture.pointerType;
      const origin = { x: gesture.originX, y: gesture.originY };
      const travelled = distance(origin.x, origin.y, x, y);

      if (kind === "touch") {
        const touch = activationFor(source.registration, "touch");
        if (travelled > touch.tolerance) {
          abandonUnarmedGesture();
        }
        return;
      }

      const constraint = activationFor(source.registration, kind);
      if (travelled >= constraint.distance) {
        gesture.thresholdReached = true;
        tryActivatePointerGesture(gesture.sessionId);
      }
      return;
    }

    dependencies.geometry.hitTest(x, y);
    if (gesture?.activated) {
      dependencies.geometry.scheduleAutoScroll();
      // Target-intent is inert when the hover has not changed, but the
      // preview still has to follow the pointer on that frame.
      dependencies.presentation.notify();
    }
  }

  function suppressScroll(event: Event): void {
    if (gesture?.activated) {
      event.preventDefault();
    }
  }

  function onPointerMove(event: Event): void {
    if (!isDomInstance(event, PointerEvent) || !gesture || event.pointerId !== gesture.pointerId) {
      return;
    }

    if (gesture.activated) {
      event.preventDefault();
    }

    pendingMove = { x: event.clientX, y: event.clientY };
    if (!connection.connectedWindow) {
      flushMove(event.clientX, event.clientY);
      return;
    }
    if (moveFrame !== null) {
      return;
    }

    moveFrame = -1;
    const frame = connection.connectedWindow.requestAnimationFrame(() => {
      moveFrame = null;
      const pending = pendingMove;
      pendingMove = null;
      if (pending) {
        flushMove(pending.x, pending.y);
      }
    });
    if (moveFrame === -1) {
      moveFrame = frame;
    }
  }

  /**
   * End the live gesture at a pointer release position — the one terminal a
   * physical release and a capture dropped *by* that release share.
   *
   * The last position is resolved first: a release can complete a gesture that
   * had not yet crossed its activation threshold (a touch that travelled on the
   * final move), and an unarmed gesture is abandoned exactly as before.
   */
  function endPointerGesture(x: number, y: number): void {
    pendingMove = null;
    if (moveFrame !== null && connection.connectedWindow) {
      connection.connectedWindow.cancelAnimationFrame(moveFrame);
      moveFrame = null;
    }
    flushMove(x, y);
    if (!gesture) {
      return;
    }

    const sessionId = gesture.sessionId;
    const activated = gesture.activated;
    const intent = state.context.session?.intent;

    if (!activated) {
      abandonUnarmedGesture();
      return;
    }

    const source = registry.sources.get(gesture.sourceId);
    if (source) {
      armCompatibilityClickGuard(source.element);
    }

    releasePointerHardware();
    gesture = null;

    if (intent) {
      dependencies.session.dispatch({ type: "DROP_REQUESTED", sessionId });
      return;
    }

    dependencies.session.dispatch({ type: "CANCEL", sessionId });
  }

  function onPointerUp(event: Event): void {
    if (!isDomInstance(event, PointerEvent) || !gesture || event.pointerId !== gesture.pointerId) {
      return;
    }
    endPointerGesture(event.clientX, event.clientY);
  }

  function onPointerCancel(event: Event): void {
    if (!isDomInstance(event, PointerEvent) || !gesture || event.pointerId !== gesture.pointerId) {
      return;
    }
    if (!gesture.activated) {
      abandonUnarmedGesture();
      return;
    }
    const source = registry.sources.get(gesture.sourceId);
    if (source) {
      armCompatibilityClickGuard(source.element);
    }
    const sessionId = gesture.sessionId;
    dependencies.session.dispatch({ type: "TRANSPORT_LOST", sessionId });
  }

  function onLostCapture(event: Event): void {
    if (!isDomInstance(event, PointerEvent) || !gesture || event.pointerId !== gesture.pointerId) {
      return;
    }
    if (!gesture.activated) {
      return;
    }

    // A capture dropped by the release arrives before `pointerup` when the
    // pointer comes up away from the captured element, and the browser reports
    // the button as already up (`buttons === 0`). That is the release, not a
    // lost transport: commit at the position the browser gives us instead of
    // cancelling a drop the user made. Deferring the loss by a task would race
    // the browser's own `pointerup` task, so `buttons` — the physical state at
    // this event — is the discriminator. Only a capture lost while the button
    // is still down (element gone, another capture taken) is transport loss.
    if (event.buttons === 0) {
      endPointerGesture(event.clientX, event.clientY);
      return;
    }

    const sessionId = gesture.sessionId;
    dependencies.session.dispatch({ type: "TRANSPORT_LOST", sessionId });
  }

  function clearGesture(): void {
    gesture = null;
  }

  function hasPointerGesture(): boolean {
    return gesture !== null;
  }

  function hasPointerCandidate(): boolean {
    return gesture !== null && !gesture.activated;
  }

  function stopSourceCandidate(sourceId: string): void {
    if (gesture?.sourceId === sourceId) {
      stopCandidate();
    }
  }

  return {
    releasePointerHardware,
    clearGesture,
    gestureCanContinueLocally,
    tryActivatePointerGesture,
    activate,
    stopCandidate,
    hasPointerCandidate,
    abandonUnarmedGesture,
    sourceFromEvent,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostCapture,
    onCompatibilityClick,
    suppressScroll,
    stopSourceCandidate,
    clearCompatibilityClickGuard,
    hasPointerGesture,
  };
}
