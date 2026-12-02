import type {
  DragDropCapabilities,
  DragDropController,
  DragDropControllerOptions,
  DragSourceHandle,
  DragSourceRegistration,
  DropTargetHandle,
  DropTargetRegistration,
  KeyboardDropTargetHandle,
  KeyboardDropTargetRegistration,
} from "./types";
import { createSessionDriver, defaultSessionId } from "./session";
import { createCrossWindowDataTransferAdapter } from "../cross-window-data-transfer";
import type { CrossWindowDataTransferAdapter } from "../cross-window-data-transfer";
import {
  POSITION_ATTR,
  TARGET_ATTR,
  createDragPresentation,
  restoreSourceDom,
} from "./presentation";
import { assertOneExternalBridge, createExternalSources, safeCancel } from "./external-sources";
import type { InboundFileDomBridge } from "../../external-file-drag";
import { createDragConnection, createDragRegistry, createDragState } from "./state";
import type { KeyboardTargetEntry, SourceEntry, TargetEntry } from "./state";
import { createDomEvents } from "./dom-events";
import { createCrossWindowTarget } from "./cross-window-target";
import { createInboundFiles } from "./inbound-files";
import { createPointerSensor } from "./pointer";
import { createDropGeometry } from "./geometry";
import { createKeyboardSensor } from "./keyboard";

const CAPABILITIES: DragDropCapabilities = Object.freeze({
  pointer: true,
  touch: true,
  keyboard: true,
});

export function createDragDropController(
  options: DragDropControllerOptions = {},
): DragDropController {
  const state = createDragState();
  const registry = createDragRegistry();
  const connection = createDragConnection();
  const createSessionId = options.createSessionId ?? defaultSessionId;

  const describeAnnouncement = options.describeAnnouncement;

  const crossWindowTargetBridge = options.crossWindowTargetBridge;

  const inboundFileBridge = options.inboundFileBridge;

  /**
   * One codec for both directions.
   *
   * The source writes the envelope at `dragstart` and the target reads it at
   * `drop`; they are the same bounded format, and two instances would be two
   * places for the MIME type and the bounds to drift apart.
   */
  const crossWindowCodec: CrossWindowDataTransferAdapter = createCrossWindowDataTransferAdapter();

  let destroying = false;

  let disconnectRoot: (() => void) | null = null;

  const hostCleanups: Array<() => void> = [];

  let nextOrder = 0;

  let resizeObserver: ResizeObserver | null = null;

  // Getters connect the sensors, bridges, and session driver after construction.
  const presentation: ReturnType<typeof createDragPresentation> = createDragPresentation(
    state,
    registry,
    {
      get externalSources() {
        return externalSources;
      },
      get inboundFiles() {
        return inboundFiles;
      },
      get keyboard() {
        return keyboard;
      },
      describeAnnouncement,
    },
  );
  const geometry: ReturnType<typeof createDropGeometry> = createDropGeometry(
    state,
    registry,
    connection,
    {
      get session() {
        return session;
      },
      get inboundFiles() {
        return inboundFiles;
      },
      presentation,
    },
  );
  const keyboard: ReturnType<typeof createKeyboardSensor> = createKeyboardSensor(
    state,
    registry,
    connection,
    {
      geometry,
      get session() {
        return session;
      },
      get pointer() {
        return pointer;
      },
      presentation,
    },
  );
  const session: ReturnType<typeof createSessionDriver> = createSessionDriver(
    state,
    registry,
    connection,
    {
      presentation,
      get crossWindowTarget() {
        return crossWindowTarget;
      },
      get externalSources() {
        return externalSources;
      },
      geometry,
      get pointer() {
        return pointer;
      },
      get inboundFiles() {
        return inboundFiles;
      },
      keyboard,
      createSessionId,
    },
  );
  const pointer: ReturnType<typeof createPointerSensor> = createPointerSensor(
    state,
    registry,
    connection,
    {
      session,
      geometry,
      get externalSources() {
        return externalSources;
      },
      presentation,
      createSessionId,
    },
  );
  const externalSources: ReturnType<typeof createExternalSources> = createExternalSources(
    state,
    registry,
    {
      pointer,
      session,
      presentation,
      crossWindowCodec,
    },
  );
  const crossWindowTarget: ReturnType<typeof createCrossWindowTarget> = createCrossWindowTarget(
    state,
    registry,
    connection,
    {
      session,
      presentation,
      createSessionId,
      crossWindowTargetBridge,
      crossWindowCodec,
    },
  );
  const inboundFiles: ReturnType<typeof createInboundFiles> = createInboundFiles(state, {
    session,
    geometry,
    inboundFileBridge,
    createSessionId,
  });
  const domEvents: ReturnType<typeof createDomEvents> = createDomEvents(state, connection, {
    pointer,
    session,
    geometry,
    keyboard,
    externalSources,
    crossWindowTarget,
    crossWindowTargetBridge,
  });

  function assertLive(): void {
    if (connection.destroyed || destroying) {
      throw new Error("DragDropController has been destroyed");
    }
  }

  function unregisterSource(id: string): void {
    const entry = registry.sources.get(id);
    if (!entry) {
      return;
    }
    pointer.stopSourceCandidate(id);
    if (
      state.context.session?.sourceId === id &&
      state.phase !== "idle" &&
      state.phase !== "ended" &&
      state.phase !== "cancelled"
    ) {
      session.dispatch({ type: "SOURCE_LOST", sessionId: state.context.session.sessionId });
    }
    restoreSourceDom(entry);
    resizeObserver?.unobserve(entry.element);
    registry.sources.delete(id);
    registry.sourcesByElement.delete(entry.element);
    geometry.forgetLayout(entry.element);
  }

  function loseIntentTarget(id: string): void {
    if (state.context.session?.intent?.targetId !== id) {
      return;
    }
    if (state.phase === "dropping") {
      session.dispatch({
        type: "DROP_REJECTED",
        sessionId: state.context.session.sessionId,
        reason: "target-unavailable",
      });
    } else if (state.phase === "dragging") {
      session.dispatch({
        type: "TARGET_LOST",
        sessionId: state.context.session.sessionId,
        targetId: id,
      });
    }
  }

  function unregisterTarget(id: string): void {
    const entry = registry.targets.get(id);
    if (!entry) {
      return;
    }
    if (!(
      state.inputKind === "keyboard" &&
      keyboard.usesLogicalKeyboard() &&
      registry.keyboardTargets.has(id)
    )) {
      loseIntentTarget(id);
    }
    entry.element.removeAttribute(TARGET_ATTR);
    entry.element.removeAttribute(POSITION_ATTR);
    resizeObserver?.unobserve(entry.element);
    registry.targets.delete(id);
    registry.targetsByElement.delete(entry.element);
    geometry.forgetLayout(entry.element);
  }

  function unregisterKeyboardTarget(id: string): void {
    const entry = registry.keyboardTargets.get(id);
    if (!entry) {
      return;
    }
    if (state.inputKind === "keyboard" && keyboard.usesLogicalKeyboard()) {
      loseIntentTarget(id);
    }
    registry.keyboardTargets.delete(id);
  }

  function teardownConnection(): void {
    disconnectRoot = null;
    domEvents.unbindDocument();
    try {
      pointer.stopCandidate();
      if (state.context.session) {
        session.dispatch({ type: "CANCEL", sessionId: state.context.session.sessionId });
      }
    } finally {
      geometry.stopAutoScroll();
      pointer.clearCompatibilityClickGuard();
      presentation.clearAnnouncementTimer();
      pointer.releasePointerHardware();
      pointer.clearGesture();
      externalSources.releaseCrossWindowSource("transport-lost");
      crossWindowTarget.releaseCrossWindowTarget();
      externalSources.releaseFileExport("transport-lost");
      inboundFiles.releaseInboundFiles("cancelled");
      for (const cleanup of hostCleanups.reverse()) {
        safeCancel(cleanup);
      }
      hostCleanups.length = 0;
      resizeObserver?.disconnect();
      resizeObserver = null;
      connection.connectedRoot = null;
      connection.connectedDocument = null;
      connection.connectedWindow = null;
    }
  }

  return {
    capabilities: CAPABILITIES,

    connect(root: Element): () => void {
      assertLive();
      if (connection.connectedRoot) {
        throw new Error("DragDropController is already connected");
      }

      const doc = root.ownerDocument;
      const win = doc.defaultView;
      if (!win) {
        throw new Error("DragDropController.connect requires a window");
      }

      function disconnect(): void {
        if (disconnectRoot === disconnect) {
          teardownConnection();
        }
      }

      function keepCleanup(cleanup: () => void): void {
        if (disconnectRoot === disconnect) {
          hostCleanups.push(cleanup);
        } else {
          // A synchronous host callback can close the connection during setup.
          safeCancel(cleanup);
        }
      }

      disconnectRoot = disconnect;
      connection.connectedRoot = root;
      connection.connectedDocument = doc;
      connection.connectedWindow = win;
      try {
        domEvents.bindDocument(doc, win);
        if (crossWindowTargetBridge) {
          if (
            crossWindowTargetBridge.capabilities.keyboardTargetPicker &&
            !crossWindowTargetBridge.pickTarget
          ) {
            throw new Error(
              "crossWindowTargetBridge advertises keyboardTargetPicker but implements no pickTarget",
            );
          }
          keepCleanup(
            crossWindowTargetBridge.subscribe((event) => {
              if (disconnectRoot === disconnect) {
                crossWindowTarget.onCrossWindowTargetEvent(event);
              }
            }),
          );
        }

        if (inboundFileBridge && disconnectRoot === disconnect) {
          const dom = inboundFileBridge as Partial<InboundFileDomBridge>;
          const bindsDocument = typeof dom.connect === "function";
          if (inboundFileBridge.capabilities.transport === "data-transfer" && !bindsDocument) {
            throw new Error(
              "inboundFileBridge claims the data-transfer transport but cannot connect to a document",
            );
          }
          if (inboundFileBridge.capabilities.transport === "host" && bindsDocument) {
            throw new Error(
              "inboundFileBridge claims the host transport and must not also bind document drag events",
            );
          }
          const answered = inboundFiles.beginInboundSubscription();
          keepCleanup(
            inboundFileBridge.subscribe((event) => {
              if (disconnectRoot === disconnect) {
                inboundFiles.onInboundFileEvent(event);
              } else if (event.type === "entered") {
                inboundFiles.refuseInboundBatch(event.batch.batchId, "rejected", answered);
              }
            }),
          );
          if (disconnectRoot === disconnect && dom.connect) {
            keepCleanup(dom.connect(doc));
          }
        }

        if (disconnectRoot === disconnect && typeof ResizeObserver === "function") {
          resizeObserver = new ResizeObserver(() => domEvents.onScrollOrResize());
          resizeObserver.observe(root);
          for (const source of registry.sources.values()) {
            resizeObserver.observe(source.element);
          }
          for (const target of registry.targets.values()) {
            resizeObserver.observe(target.element);
          }
        }
      } catch (error) {
        safeCancel(disconnect);
        throw error;
      }

      return disconnect;
    },

    registerSource(element: Element, registration: DragSourceRegistration): DragSourceHandle {
      assertLive();
      if (registry.sources.has(registration.sourceId)) {
        throw new Error(`Duplicate drag source id "${registration.sourceId}"`);
      }
      if (registry.sourcesByElement.has(element)) {
        throw new Error("Element is already registered as a drag source");
      }
      assertOneExternalBridge(registration);

      const entry: SourceEntry = {
        element,
        registration,
        order: nextOrder++,
        authoredTabIndex: element.getAttribute("tabindex"),
        authoredAriaLabel: element.getAttribute("aria-label"),
        authoredAriaDescription: element.getAttribute("aria-description"),
        authoredDraggable: element.getAttribute("draggable"),
        addedTabIndex: false,
        addedAriaLabel: false,
      };
      registry.sources.set(registration.sourceId, entry);
      registry.sourcesByElement.set(element, registration.sourceId);
      presentation.applySourceDom(entry);
      resizeObserver?.observe(element);
      geometry.markLayoutDirty();

      let live = true;
      return {
        update(next: DragSourceRegistration) {
          if (!live || connection.destroyed) {
            return;
          }
          if (next.sourceId !== entry.registration.sourceId) {
            throw new Error(
              `Drag source id "${entry.registration.sourceId}" is immutable on a live handle`,
            );
          }
          assertOneExternalBridge(next);
          const id = entry.registration.sourceId;
          const wasDisabled = entry.registration.disabled;
          entry.registration = next;
          presentation.applySourceDom(entry);
          if (!wasDisabled && next.disabled) {
            pointer.stopSourceCandidate(id);
            if (state.context.session?.sourceId === id) {
              session.dispatch({ type: "SOURCE_LOST", sessionId: state.context.session.sessionId });
            }
          }
          geometry.markLayoutDirty();
        },
        unregister() {
          if (!live) {
            return;
          }
          live = false;
          if (connection.destroyed) {
            return;
          }
          unregisterSource(entry.registration.sourceId);
        },
      };
    },

    registerTarget(element: Element, registration: DropTargetRegistration): DropTargetHandle {
      assertLive();
      if (registry.targets.has(registration.targetId)) {
        throw new Error(`Duplicate drop target id "${registration.targetId}"`);
      }
      if (registry.targetsByElement.has(element)) {
        throw new Error("Element is already registered as a drop target");
      }

      const entry: TargetEntry = {
        element,
        registration,
        order: nextOrder++,
      };
      registry.targets.set(registration.targetId, entry);
      registry.targetsByElement.set(element, registration.targetId);
      resizeObserver?.observe(element);
      geometry.markLayoutDirty();

      let live = true;
      return {
        update(next: DropTargetRegistration) {
          if (!live || connection.destroyed) {
            return;
          }
          if (next.targetId !== entry.registration.targetId) {
            throw new Error(
              `Drop target id "${entry.registration.targetId}" is immutable on a live handle`,
            );
          }
          const id = entry.registration.targetId;
          const wasDisabled = entry.registration.disabled;
          entry.registration = next;
          geometry.markLayoutDirty();
          if (
            !wasDisabled &&
            next.disabled &&
            state.phase === "dropping" &&
            state.context.session?.intent?.targetId === id
          ) {
            session.dispatch({
              type: "DROP_REJECTED",
              sessionId: state.context.session.sessionId,
              reason: "target-unavailable",
            });
          }
        },
        unregister() {
          if (!live) {
            return;
          }
          live = false;
          if (connection.destroyed) {
            return;
          }
          unregisterTarget(entry.registration.targetId);
        },
      };
    },

    requestKeyboardDrop: keyboard.requestKeyboardDrop,

    registerKeyboardTarget(registration: KeyboardDropTargetRegistration): KeyboardDropTargetHandle {
      assertLive();
      if (registry.keyboardTargets.has(registration.targetId)) {
        throw new Error(`Duplicate keyboard drop target id "${registration.targetId}"`);
      }

      const entry: KeyboardTargetEntry = {
        registration,
        order: nextOrder++,
      };
      registry.keyboardTargets.set(registration.targetId, entry);

      let live = true;
      return {
        update(next: KeyboardDropTargetRegistration) {
          if (!live || connection.destroyed) {
            return;
          }
          if (next.targetId !== entry.registration.targetId) {
            throw new Error(
              `Keyboard drop target id "${entry.registration.targetId}" is immutable on a live handle`,
            );
          }
          const id = entry.registration.targetId;
          const wasDisabled = entry.registration.disabled;
          entry.registration = next;
          if (
            !wasDisabled &&
            next.disabled &&
            state.phase === "dropping" &&
            state.context.session?.intent?.targetId === id &&
            state.inputKind === "keyboard" &&
            keyboard.usesLogicalKeyboard()
          ) {
            session.dispatch({
              type: "DROP_REJECTED",
              sessionId: state.context.session.sessionId,
              reason: "target-unavailable",
            });
          }
        },
        unregister() {
          if (!live) {
            return;
          }
          live = false;
          if (connection.destroyed) {
            return;
          }
          unregisterKeyboardTarget(entry.registration.targetId);
        },
      };
    },

    getSnapshot: presentation.getSnapshot,
    subscribe: presentation.subscribe,

    invalidateLayout() {
      geometry.markLayoutDirty();
      if (state.phase === "dragging" && state.pointerPosition) {
        geometry.hitTest(state.pointerPosition.x, state.pointerPosition.y);
      }
    },

    cancel() {
      geometry.stopAutoScroll();
      pointer.stopCandidate();
      if (!state.context.session) {
        return;
      }
      session.dispatch({ type: "CANCEL", sessionId: state.context.session.sessionId });
    },

    destroy() {
      if (connection.destroyed || destroying) {
        return;
      }
      destroying = true;
      try {
        if (disconnectRoot || !connection.connectedRoot) {
          teardownConnection();
        }
      } finally {
        for (const id of registry.sources.keys()) {
          unregisterSource(id);
        }
        for (const id of registry.targets.keys()) {
          unregisterTarget(id);
        }
        for (const id of registry.keyboardTargets.keys()) {
          unregisterKeyboardTarget(id);
        }
        presentation.clearListeners();
        connection.destroyed = true;
      }
    },
  };
}
