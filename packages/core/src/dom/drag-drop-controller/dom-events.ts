import type { CrossWindowDragTargetBridge } from "../../cross-window-drag";
import type { DragConnection, DragState } from "./state";
import type { createPointerSensor } from "./pointer";
import type { createSessionDriver } from "./session";
import type { createDropGeometry } from "./geometry";
import type { createKeyboardSensor } from "./keyboard";
import type { createExternalSources } from "./external-sources";
import type { createCrossWindowTarget } from "./cross-window-target";

export function createDomEvents(
  state: DragState,
  connection: DragConnection,
  dependencies: {
    pointer: Pick<
      ReturnType<typeof createPointerSensor>,
      | "stopCandidate"
      | "onPointerDown"
      | "onPointerMove"
      | "onPointerUp"
      | "onPointerCancel"
      | "onLostCapture"
      | "onCompatibilityClick"
      | "suppressScroll"
    >;
    session: Pick<ReturnType<typeof createSessionDriver>, "dispatch">;
    geometry: Pick<
      ReturnType<typeof createDropGeometry>,
      "markLayoutDirty" | "hitTest" | "scheduleAutoScroll"
    >;
    keyboard: Pick<ReturnType<typeof createKeyboardSensor>, "onKeyDown">;
    externalSources: Pick<
      ReturnType<typeof createExternalSources>,
      "onNativeDragStart" | "onNativeDragEnd"
    >;
    crossWindowTarget: Pick<
      ReturnType<typeof createCrossWindowTarget>,
      "onNativeDragOver" | "onNativeDrop"
    >;
    crossWindowTargetBridge: CrossWindowDragTargetBridge | undefined;
  },
) {
  const { crossWindowTargetBridge } = dependencies;
  const documentListeners: Array<
    [string, EventListener, AddEventListenerOptions | boolean | undefined]
  > = [];

  function onVisibility(): void {
    if (
      !connection.connectedDocument ||
      connection.connectedDocument.visibilityState !== "hidden"
    ) {
      return;
    }
    dependencies.pointer.stopCandidate();
    const sessionId = state.context.session?.sessionId;
    if (!sessionId) {
      return;
    }
    dependencies.session.dispatch({ type: "WINDOW_LOST", sessionId });
  }

  function onScrollOrResize(): void {
    dependencies.geometry.markLayoutDirty();
    dependencies.pointer.stopCandidate();
    if (state.phase === "dragging" && state.pointerPosition) {
      dependencies.geometry.hitTest(state.pointerPosition.x, state.pointerPosition.y);
      dependencies.geometry.scheduleAutoScroll();
    }
  }

  function bindDocument(doc: Document, win: Window): void {
    const add = (
      type: string,
      listener: EventListener,
      options?: AddEventListenerOptions | boolean,
    ) => {
      doc.addEventListener(type, listener, options);
      documentListeners.push([type, listener, options]);
    };

    add("pointerdown", dependencies.pointer.onPointerDown, true);
    add("pointermove", dependencies.pointer.onPointerMove, { capture: true, passive: false });
    add("pointerup", dependencies.pointer.onPointerUp, true);
    add("pointercancel", dependencies.pointer.onPointerCancel, true);
    add("lostpointercapture", dependencies.pointer.onLostCapture, true);
    add("click", dependencies.pointer.onCompatibilityClick, true);
    add("touchmove", dependencies.pointer.suppressScroll, { capture: true, passive: false });
    add("keydown", dependencies.keyboard.onKeyDown, true);
    add("dragstart", dependencies.externalSources.onNativeDragStart, true);
    add("dragend", dependencies.externalSources.onNativeDragEnd, true);
    if (crossWindowTargetBridge) {
      add("dragover", dependencies.crossWindowTarget.onNativeDragOver, true);
      add("drop", dependencies.crossWindowTarget.onNativeDrop, true);
    }
    add("scroll", onScrollOrResize, true);
    add("visibilitychange", onVisibility);

    win.addEventListener("resize", onScrollOrResize);
    documentListeners.push(["resize", onScrollOrResize, undefined]);
  }

  function unbindDocument(): void {
    if (!connection.connectedDocument) {
      documentListeners.length = 0;
      return;
    }

    for (const [type, listener, options] of documentListeners) {
      if (type === "resize" && connection.connectedWindow) {
        connection.connectedWindow.removeEventListener("resize", listener);
      } else {
        connection.connectedDocument.removeEventListener(type, listener, options);
      }
    }
    documentListeners.length = 0;
  }

  return { unbindDocument, bindDocument, onScrollOrResize };
}
