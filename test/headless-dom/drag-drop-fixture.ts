import { vi } from "vitest";

import type {
  DragSourceRegistration,
  DropTargetRegistration,
  KeyboardDropTargetRegistration,
} from "../../packages/core/src";

// The shared dragDrop vectors cover kernel transitions. This fixture mounts
// the DOM adapter with measured elements and synchronous animation frames.

export function missingResolution(): never {
  throw new Error("Async drop was not started");
}

export const SOURCE_BOX = { x: 10, y: 10, width: 80, height: 20 };
export const TARGET_BOX = { x: 10, y: 80, width: 80, height: 20 };

function asRect(box: { x: number; y: number; width: number; height: number }): DOMRect {
  return {
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    top: box.y,
    left: box.x,
    right: box.x + box.width,
    bottom: box.y + box.height,
    toJSON() {
      return this;
    },
  };
}

export function layout<T extends Element>(
  element: T,
  box: { x: number; y: number; width: number; height: number },
): T {
  element.getBoundingClientRect = () => asRect(box);
  element.setPointerCapture = vi.fn();
  element.releasePointerCapture = vi.fn();
  return element;
}

export function pointer(
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel" | "lostpointercapture",
  init: PointerEventInit,
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
    isPrimary: true,
    clientX: 0,
    clientY: 0,
    ...init,
  });
}

export function sourceReg(overrides: Partial<DragSourceRegistration> = {}): DragSourceRegistration {
  return {
    sourceId: "src",
    subject: { kind: "item", id: "a" },
    allowedOperations: ["move"],
    label: "Alpha",
    ...overrides,
  };
}

export function targetReg(overrides: Partial<DropTargetRegistration> = {}): DropTargetRegistration {
  return {
    targetId: "dst",
    acceptedKinds: ["item"],
    label: "List",
    resolvePosition: () => "inside",
    canDrop: (intent) => ({ accepted: true, intent }),
    onDrop: () => ({ status: "committed" }),
    ...overrides,
  };
}

export function keyboardTargetReg(
  overrides: Partial<KeyboardDropTargetRegistration> = {},
): KeyboardDropTargetRegistration {
  return {
    targetId: "dst",
    acceptedKinds: ["item"],
    label: "List",
    order: 0,
    resolvePosition: (input) =>
      input.direction === "previous" || input.direction === "first" ? "before" : "after",
    canDrop: (intent, subject) =>
      subject.id === intent.targetId
        ? { accepted: false, reason: "self" }
        : { accepted: true, intent },
    onDrop: () => ({ status: "committed" }),
    ...overrides,
  };
}

export function mountDragDropFixture() {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const root = document.createElement("div");
  const sourceEl = layout(document.createElement("button"), SOURCE_BOX);
  sourceEl.textContent = "Alpha";
  const targetEl = layout(document.createElement("div"), TARGET_BOX);
  targetEl.textContent = "List";
  root.append(sourceEl, targetEl);
  document.body.append(root);
  return { root, sourceEl, targetEl };
}

export function cleanupDragDropFixture(): void {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
}
