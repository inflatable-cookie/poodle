import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDragDropController } from "../../packages/core/src";
import type { DropTargetRegistration } from "../../packages/core/src";
import {
  layout,
  missingResolution,
  pointer,
  sourceReg,
  targetReg,
  mountDragDropFixture,
  cleanupDragDropFixture,
} from "./drag-drop-fixture";

const NESTED_BOX = { x: 20, y: 90, width: 40, height: 10 };

const rejectSelf =
  (id: string): DropTargetRegistration["canDrop"] =>
  (intent, subject) =>
    subject.id === id ? { accepted: false, reason: "same" } : { accepted: true, intent };

describe("createDragDropController pointer targeting", () => {
  let root: HTMLElement;
  let sourceEl: HTMLElement;
  let targetEl: HTMLElement;

  beforeEach(() => {
    ({ root, sourceEl, targetEl } = mountDragDropFixture());
  });
  afterEach(cleanupDragDropFixture);

  it("marks a containing ineligible target as rejected", () => {
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(
      targetEl,
      targetReg({
        canDrop: () => ({ accepted: false, reason: "occupied" }),
      }),
    );

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().targetPosture).toBe("rejected");
    expect(controller.getSnapshot().rejectedReason).toBe("occupied");
    expect(targetEl.getAttribute("data-poodle-drop-target")).toBe("rejected");
    controller.destroy();
  });

  it("prefers the deeper nested target through the kernel resolver", () => {
    const nested = layout(document.createElement("div"), NESTED_BOX);
    targetEl.append(nested);
    const onDrop = vi.fn(() => ({ status: "committed" as const }));
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg({ targetId: "outer", label: "Outer" }));
    controller.registerTarget(nested, targetReg({ targetId: "inner", label: "Inner", onDrop }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 95 }));
    expect(controller.getSnapshot().session?.intent?.targetId).toBe("inner");
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 95 }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    controller.destroy();
  });

  it("a new gesture remasures after a committed drop moved the elements", () => {
    const controller = createDragDropController();
    controller.connect(root);
    const left = layout(document.createElement("button"), { x: 0, y: 0, width: 100, height: 30 });
    const right = layout(document.createElement("button"), {
      x: 100,
      y: 0,
      width: 100,
      height: 30,
    });
    left.textContent = "A";
    right.textContent = "B";
    root.append(left, right);

    controller.registerSource(
      left,
      sourceReg({ sourceId: "src-a", subject: { kind: "item", id: "a" } }),
    );
    controller.registerSource(
      right,
      sourceReg({ sourceId: "src-b", subject: { kind: "item", id: "b" } }),
    );
    controller.registerTarget(
      left,
      targetReg({
        targetId: "tgt-a",
        canDrop: rejectSelf("a"),
        resolvePosition: () => "before",
      }),
    );
    controller.registerTarget(
      right,
      targetReg({
        targetId: "tgt-b",
        canDrop: rejectSelf("b"),
        resolvePosition: () => "after",
      }),
    );

    left.dispatchEvent(pointer("pointerdown", { clientX: 50, clientY: 15 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 150, clientY: 15 }));
    expect(controller.getSnapshot().targetId).toBe("tgt-b");
    document.dispatchEvent(pointer("pointerup", { clientX: 150, clientY: 15 }));

    // The drop reordered the row: A now sits where B was.
    layout(left, { x: 100, y: 0, width: 100, height: 30 });
    layout(right, { x: 0, y: 0, width: 100, height: 30 });

    left.dispatchEvent(pointer("pointerdown", { clientX: 150, clientY: 15 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 160, clientY: 15 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect(controller.getSnapshot().targetId).not.toBe("tgt-b");
    expect(right.getAttribute("data-poodle-drop-target")).toBeNull();
    controller.destroy();
  });

  it("preview position follows the pointer while the target stays the same", () => {
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 20 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect(controller.getSnapshot().preview).toEqual(
      expect.objectContaining({ x: 42, y: 32, label: "Alpha" }),
    );

    document.dispatchEvent(pointer("pointermove", { clientX: 70, clientY: 24 }));
    expect(controller.getSnapshot().preview).toEqual(
      expect.objectContaining({ x: 82, y: 36, label: "Alpha" }),
    );
    controller.destroy();
  });

  it("re-hit-tests after invalidateLayout", () => {
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 50 }));
    expect(controller.getSnapshot().targetPosture).not.toBe("accepted");

    layout(targetEl, { x: 10, y: 40, width: 80, height: 20 });
    controller.invalidateLayout();
    expect(controller.getSnapshot().targetPosture).toBe("accepted");
    controller.destroy();
  });

  it("re-hit-tests the pointer-up coordinates, not a queued move", () => {
    const queued: Array<FrameRequestCallback> = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      queued.push(callback);
      return queued.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      queued.length = 0;
    });

    const onDrop = vi.fn(() => ({ status: "committed" as const }));
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg({ onDrop }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 20 }));
    queued.splice(0).forEach((callback) => callback(0));
    expect(controller.getSnapshot().phase).toBe("dragging");

    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 50 }));
    expect(queued.length).toBeGreaterThanOrEqual(1);
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("rejects an async drop when the target is disabled or unregistered before commit", async () => {
    let finish: (value: { status: "committed" }) => void = missingResolution;
    const pending = new Promise<{ status: "committed" }>((resolve) => {
      finish = resolve;
    });
    const onEnd = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    const handle = controller.registerTarget(targetEl, targetReg({ onDrop: () => pending }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dropping");

    handle.update(targetReg({ onDrop: () => pending, disabled: true }));
    expect(onEnd.mock.calls.at(-1)?.[0]).toEqual({
      status: "rejected",
      reason: "target-unavailable",
    });
    expect(controller.getSnapshot().phase).toBe("idle");

    finish({ status: "committed" });
    await pending;
    await Promise.resolve();
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();

    let finishAgain: (value: { status: "committed" }) => void = missingResolution;
    const pendingAgain = new Promise<{ status: "committed" }>((resolve) => {
      finishAgain = resolve;
    });
    const onEndAgain = vi.fn();
    const again = createDragDropController();
    again.connect(root);
    again.registerSource(sourceEl, sourceReg({ onDragEnd: onEndAgain }));
    const live = again.registerTarget(targetEl, targetReg({ onDrop: () => pendingAgain }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    live.unregister();
    expect(onEndAgain.mock.calls.at(-1)?.[0]).toEqual({
      status: "rejected",
      reason: "target-unavailable",
    });

    finishAgain({ status: "committed" });
    await pendingAgain;
    await Promise.resolve();
    expect(again.getSnapshot().phase).toBe("idle");
    again.destroy();
  });

  it("re-hit-tests when ResizeObserver reports a target size change", () => {
    let notify: (() => void) | undefined;
    class MockObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        notify = () => callback([], this);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal("ResizeObserver", MockObserver);

    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 50 }));
    expect(controller.getSnapshot().targetPosture).not.toBe("accepted");

    layout(targetEl, { x: 10, y: 40, width: 80, height: 20 });
    if (!notify) {
      throw new Error("Expected a ResizeObserver subscription");
    }
    notify();
    expect(controller.getSnapshot().targetPosture).toBe("accepted");
    controller.destroy();
  });
});
