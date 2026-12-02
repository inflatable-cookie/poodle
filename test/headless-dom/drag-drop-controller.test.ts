import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDragDropController } from "../../packages/core/src";
import {
  SOURCE_BOX,
  TARGET_BOX,
  layout,
  missingResolution,
  pointer,
  sourceReg,
  targetReg,
  mountDragDropFixture,
  cleanupDragDropFixture,
} from "./drag-drop-fixture";

describe("createDragDropController lifetime", () => {
  let root: HTMLElement;
  let sourceEl: HTMLElement;
  let targetEl: HTMLElement;

  beforeEach(() => {
    ({ root, sourceEl, targetEl } = mountDragDropFixture());
  });
  afterEach(cleanupDragDropFixture);

  it("connects once and treats a second connect as an error", () => {
    const controller = createDragDropController();
    const disconnect = controller.connect(root);
    expect(() => controller.connect(root)).toThrow(/already connected/);
    disconnect();
    const again = controller.connect(root);
    disconnect();
    expect(() => controller.connect(root)).toThrow(/already connected/);
    again();
    controller.destroy();
  });

  it("rolls back partial connection setup and can connect again", () => {
    const unsubscribe = vi.fn();
    const stopObserving = vi.fn();
    const observe = vi.fn().mockImplementationOnce(() => {
      throw new Error("cannot observe root");
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = observe;
        disconnect = stopObserving;
      },
    );
    const removeDocumentListener = vi.spyOn(document, "removeEventListener");
    const controller = createDragDropController({
      crossWindowTargetBridge: {
        capabilities: { pointer: true, touch: false, keyboardTargetPicker: false },
        subscribe: () => unsubscribe,
        commit: () => Promise.resolve({ status: "committed" }),
      },
    });

    try {
      expect(() => controller.connect(root)).toThrow("cannot observe root");
      expect(unsubscribe).toHaveBeenCalledTimes(1);
      expect(stopObserving).toHaveBeenCalledTimes(1);
      expect(removeDocumentListener).toHaveBeenCalledWith(
        "pointerdown",
        expect.any(Function),
        true,
      );
      const disconnect = controller.connect(root);
      disconnect();
      expect(unsubscribe).toHaveBeenCalledTimes(2);
      expect(stopObserving).toHaveBeenCalledTimes(2);
    } finally {
      controller.destroy();
      removeDocumentListener.mockRestore();
    }
  });

  it("cleans up the connected observer and active gesture when destroyed first", () => {
    const stopObserving = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = stopObserving;
      },
    );
    const onDragEnd = vi.fn();
    const controller = createDragDropController();
    const disconnect = controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragEnd }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    controller.destroy();
    disconnect();

    expect(controller.getSnapshot().phase).toBe("idle");
    expect(onDragEnd.mock.calls).toEqual([[{ status: "cancelled", reason: "explicit" }]]);
    expect(sourceEl.releasePointerCapture).toHaveBeenCalledTimes(1);
    expect(stopObserving).toHaveBeenCalledTimes(1);
    expect(sourceEl.hasAttribute("data-poodle-drag-source")).toBe(false);
  });

  it("rejects duplicate live source and target ids", () => {
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    const other = layout(document.createElement("button"), {
      x: 200,
      y: 10,
      width: 80,
      height: 20,
    });
    root.append(other);
    expect(() => controller.registerSource(other, sourceReg())).toThrow(/Duplicate drag source id/);

    controller.registerTarget(targetEl, targetReg());
    const otherTarget = layout(document.createElement("div"), {
      x: 200,
      y: 80,
      width: 80,
      height: 20,
    });
    root.append(otherTarget);
    expect(() => controller.registerTarget(otherTarget, targetReg())).toThrow(
      /Duplicate drop target id/,
    );
    controller.destroy();
  });

  it("unregisters idempotently and isolates two controllers", () => {
    const first = createDragDropController();
    const second = createDragDropController();
    first.connect(root);
    const rootB = document.createElement("div");
    const sourceB = layout(document.createElement("button"), SOURCE_BOX);
    sourceB.textContent = "Beta";
    const targetB = layout(document.createElement("div"), TARGET_BOX);
    rootB.append(sourceB, targetB);
    document.body.append(rootB);
    second.connect(rootB);

    const handle = first.registerSource(sourceEl, sourceReg());
    first.registerTarget(targetEl, targetReg());
    second.registerSource(sourceB, sourceReg({ sourceId: "src", label: "Beta" }));
    second.registerTarget(targetB, targetReg());

    handle.unregister();
    handle.unregister();

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 20, clientY: 40 }));
    expect(first.getSnapshot().phase).toBe("idle");

    sourceB.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceB.dispatchEvent(pointer("pointermove", { clientX: 20, clientY: 90 }));
    expect(second.getSnapshot().phase).toBe("dragging");
    expect(first.getSnapshot().phase).toBe("idle");

    first.destroy();
    second.destroy();
  });

  it("cancels an active session on Escape", () => {
    const onEnd = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 20, clientY: 40 }));
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

    expect(onEnd).toHaveBeenCalledWith({ status: "cancelled", reason: "escape" });
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("cancels when the dragging source unregisters", () => {
    const onEnd = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    const handle = controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    handle.unregister();

    expect(onEnd.mock.calls[0]?.[0]).toEqual({ status: "cancelled", reason: "source-lost" });
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("cancels when the current target unregisters during a drag", () => {
    const onEnd = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    const handle = controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().targetId).toBe("dst");
    handle.unregister();

    expect(onEnd.mock.calls[0]?.[0]).toEqual({ status: "cancelled", reason: "target-lost" });
    controller.destroy();
  });

  it("ignores a late async drop after the session was cancelled", async () => {
    let finish: (value: { status: "committed" }) => void = missingResolution;
    const pending = new Promise<{ status: "committed" }>((resolve) => {
      finish = resolve;
    });
    const onEnd = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    controller.registerTarget(targetEl, targetReg({ onDrop: () => pending }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dropping");

    controller.cancel();
    expect(controller.getSnapshot().phase).toBe("idle");
    const cancelled = onEnd.mock.calls.at(-1)?.[0];

    finish({ status: "committed" });
    await pending;
    await Promise.resolve();

    expect(onEnd.mock.calls.at(-1)?.[0]).toEqual(cancelled);
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("returns an immutable snapshot", () => {
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    const snap = controller.getSnapshot();
    expect(() => {
      (snap as { phase: string }).phase = "dragging";
    }).toThrow();
    controller.destroy();
  });

  it("disconnects an injected controller without destroying it", () => {
    const controller = createDragDropController();
    const disconnect = controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    disconnect();
    expect(() => controller.registerTarget(targetEl, targetReg())).not.toThrow();
    const reconnect = controller.connect(root);
    reconnect();
    controller.destroy();
    expect(() => controller.registerSource(sourceEl, sourceReg({ sourceId: "other" }))).toThrow(
      /destroyed/,
    );
  });

  it("destroy is idempotent and leaves no source attributes", () => {
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 20, clientY: 40 }));
    controller.destroy();
    controller.destroy();
    expect(sourceEl.hasAttribute("data-poodle-drag-source")).toBe(false);
    expect(sourceEl.getAttribute("draggable")).toBeNull();
  });

  it("restores authored source attributes and ignores post-destroy handles", () => {
    sourceEl.setAttribute("tabindex", "2");
    sourceEl.setAttribute("aria-label", "Mine");
    sourceEl.setAttribute("aria-description", "Hint");
    sourceEl.setAttribute("draggable", "true");
    document.body.style.setProperty("user-select", "text");
    root.style.setProperty("user-select", "auto");

    const controller = createDragDropController();
    controller.connect(root);
    const handle = controller.registerSource(sourceEl, sourceReg({ instructions: "Drag me" }));
    controller.registerTarget(targetEl, targetReg());
    expect(sourceEl.getAttribute("draggable")).toBe("false");
    expect(sourceEl.getAttribute("aria-description")).toBe("Drag me");

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 20 }));
    expect(root.style.getPropertyValue("user-select")).toBe("none");
    expect(document.body.style.getPropertyValue("user-select")).toBe("text");

    handle.unregister();
    expect(sourceEl.getAttribute("tabindex")).toBe("2");
    expect(sourceEl.getAttribute("aria-label")).toBe("Mine");
    expect(sourceEl.getAttribute("aria-description")).toBe("Hint");
    expect(sourceEl.getAttribute("draggable")).toBe("true");
    expect(root.style.getPropertyValue("user-select")).toBe("auto");
    expect(document.body.style.getPropertyValue("user-select")).toBe("text");

    const again = controller.registerSource(sourceEl, sourceReg());
    controller.destroy();
    expect(sourceEl.getAttribute("tabindex")).toBe("2");
    again.update(sourceReg({ label: "Mutated" }));
    again.unregister();
    expect(sourceEl.getAttribute("aria-label")).toBe("Mine");
    expect(sourceEl.getAttribute("draggable")).toBe("true");
    document.body.style.removeProperty("user-select");
    root.style.removeProperty("user-select");
  });

  it("treats source and target ids as immutable on a live handle", () => {
    const onEnd = vi.fn();
    const onDrop = vi.fn(() => ({ status: "committed" as const }));
    const controller = createDragDropController();
    controller.connect(root);
    const sourceHandle = controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    const targetHandle = controller.registerTarget(targetEl, targetReg({ onDrop }));

    expect(() => sourceHandle.update(sourceReg({ sourceId: "renamed", onDragEnd: onEnd }))).toThrow(
      /immutable/,
    );
    expect(() => targetHandle.update(targetReg({ targetId: "renamed", onDrop }))).toThrow(
      /immutable/,
    );

    vi.useFakeTimers();
    sourceEl.dispatchEvent(
      pointer("pointerdown", { pointerType: "touch", clientX: 20, clientY: 20 }),
    );
    sourceHandle.unregister();
    const afterCandidate = controller.registerSource(
      sourceEl,
      sourceReg({ sourceId: "renamed", onDragEnd: onEnd }),
    );
    vi.advanceTimersByTime(300);
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(onEnd).not.toHaveBeenCalled();
    afterCandidate.unregister();
    vi.useRealTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });

    const active = controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect(controller.getSnapshot().preview?.label).toBe("Alpha");
    active.unregister();
    expect(onEnd).toHaveBeenCalledWith({ status: "cancelled", reason: "source-lost" });
    expect(controller.getSnapshot().phase).toBe("idle");

    const keyboard = controller.registerSource(
      sourceEl,
      sourceReg({ onDragEnd: onEnd, label: "Keys", keyboardOrder: 0 }),
    );
    sourceEl.focus();
    sourceEl.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    keyboard.unregister();
    expect(onEnd).toHaveBeenCalledWith({ status: "cancelled", reason: "source-lost" });

    const next = controller.registerSource(
      sourceEl,
      sourceReg({ sourceId: "renamed", label: "Beta", onDragEnd: onEnd }),
    );
    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls.at(-1)?.[0]).toEqual({
      status: "committed",
      intent: { targetId: "dst", position: "inside", operation: "move" },
    });
    next.unregister();
    controller.destroy();
  });
});
