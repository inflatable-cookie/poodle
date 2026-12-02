import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDragDropController } from "../../packages/core/src";
import {
  SOURCE_BOX,
  layout,
  pointer,
  sourceReg,
  targetReg,
  mountDragDropFixture,
  cleanupDragDropFixture,
} from "./drag-drop-fixture";

describe("createDragDropController pointer activation", () => {
  let root: HTMLElement;
  let sourceEl: HTMLElement;
  let targetEl: HTMLElement;

  beforeEach(() => {
    ({ root, sourceEl, targetEl } = mountDragDropFixture());
  });
  afterEach(cleanupDragDropFixture);

  it("activates mouse drag after distance and commits on an accepted target", () => {
    const onDrop = vi.fn(() => ({ status: "committed" as const }));
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const controller = createDragDropController({ createSessionId: () => "s1" });
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragStart: onStart, onDragEnd: onEnd }));
    controller.registerTarget(targetEl, targetReg({ onDrop }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    expect(controller.getSnapshot().phase).toBe("idle");

    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 24, clientY: 20 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(sourceEl.getAttribute("data-poodle-drag-source")).toBe("dragging");

    document.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().targetPosture).toBe("accepted");
    expect(targetEl.getAttribute("data-poodle-drop-target")).toBe("accepted");

    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({
      status: "committed",
      intent: { targetId: "dst", position: "inside", operation: "move" },
    });
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(sourceEl.hasAttribute("data-poodle-drag-source")).toBe(false);
    expect(targetEl.hasAttribute("data-poodle-drop-target")).toBe(false);
    controller.destroy();
  });

  it("commits the drop when lostpointercapture arrives before the pointerup", () => {
    const onDrop = vi.fn(() => ({ status: "committed" as const }));
    const onEnd = vi.fn();
    const controller = createDragDropController({ createSessionId: () => "s1" });
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragEnd: onEnd }));
    controller.registerTarget(targetEl, targetReg({ onDrop }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dragging");

    // Released away from the handle: the browser drops capture first, with the
    // button already up, and only then dispatches `pointerup`.
    document.dispatchEvent(pointer("lostpointercapture", { clientX: 30, clientY: 90, buttons: 0 }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith({
      status: "committed",
      intent: { targetId: "dst", position: "inside", operation: "move" },
    });
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(sourceEl.hasAttribute("data-poodle-drag-source")).toBe(false);
    expect(targetEl.hasAttribute("data-poodle-drop-target")).toBe(false);

    // The pointerup that follows must not end the session a second time.
    document.dispatchEvent(pointer("pointerup", { clientX: 30, clientY: 90 }));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    controller.destroy();
  });

  it("still cancels when capture is lost while the button is down", () => {
    const onDrop = vi.fn(() => ({ status: "committed" as const }));
    const controller = createDragDropController({ createSessionId: () => "s1" });
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg({ onDrop }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dragging");

    // The element went away or another capture took over: the button is still
    // down, so the gesture is a lost transport, not a release.
    document.dispatchEvent(pointer("lostpointercapture", { clientX: 30, clientY: 90, buttons: 1 }));
    expect(onDrop).not.toHaveBeenCalled();
    expect(sourceEl.hasAttribute("data-poodle-drag-source")).toBe(false);
    expect(targetEl.hasAttribute("data-poodle-drop-target")).toBe(false);
    controller.destroy();
  });

  it("treats a mouse press that never travels as a tap", () => {
    const onStart = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg({ onDragStart: onStart }));
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    sourceEl.dispatchEvent(pointer("pointerup", { clientX: 21, clientY: 20 }));
    expect(onStart).not.toHaveBeenCalled();
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(controller.getSnapshot().announcement).toBeNull();
    controller.destroy();
  });

  it("lets a native scroll before the hold cancel the candidate", () => {
    vi.useFakeTimers();
    const onStart = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(
      sourceEl,
      sourceReg({
        onDragStart: onStart,
        activation: { touch: { holdMs: 250, tolerance: 8 } },
      }),
    );
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(
      pointer("pointerdown", { pointerType: "touch", clientX: 20, clientY: 20 }),
    );
    root.dispatchEvent(new Event("scroll", { bubbles: true }));
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("lets touch scrolling win when movement exceeds tolerance before the hold", () => {
    vi.useFakeTimers();
    const onStart = vi.fn();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(
      sourceEl,
      sourceReg({
        onDragStart: onStart,
        activation: { touch: { holdMs: 250, tolerance: 8 } },
      }),
    );
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(
      pointer("pointerdown", { pointerType: "touch", clientX: 20, clientY: 20 }),
    );
    sourceEl.dispatchEvent(
      pointer("pointermove", { pointerType: "touch", clientX: 20, clientY: 40 }),
    );
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(sourceEl.setPointerCapture).not.toHaveBeenCalled();
    controller.destroy();
  });

  it("activates touch after the hold while movement stays inside tolerance", () => {
    vi.useFakeTimers();
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(
      sourceEl,
      sourceReg({ activation: { touch: { holdMs: 250, tolerance: 8 } } }),
    );
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(
      pointer("pointerdown", { pointerType: "touch", clientX: 20, clientY: 20 }),
    );
    sourceEl.dispatchEvent(
      pointer("pointermove", { pointerType: "touch", clientX: 22, clientY: 21 }),
    );
    expect(controller.getSnapshot().phase).toBe("idle");
    vi.advanceTimersByTime(250);
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect(sourceEl.setPointerCapture).toHaveBeenCalledWith(1);
    controller.destroy();
  });

  it("does not start a pointer drag from a data-poodle-no-drag descendant", () => {
    const row = layout(document.createElement("div"), SOURCE_BOX);
    const twisty = document.createElement("span");
    twisty.setAttribute("data-poodle-no-drag", "");
    row.append(twisty);
    root.replaceChildren(row, targetEl);
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(row, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    twisty.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    expect(root.style.getPropertyValue("user-select")).toBe("");
    twisty.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("does not start a pointer drag from an interactive descendant of a whole-row source", () => {
    const row = layout(document.createElement("div"), SOURCE_BOX);
    const button = document.createElement("button");
    button.textContent = "Remove";
    row.append(button);
    root.replaceChildren(row, targetEl);
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(row, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    button.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    expect(root.style.getPropertyValue("user-select")).toBe("");
    button.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("keeps role=slider host and descendant gestures local while source chrome still drags", () => {
    const row = layout(document.createElement("div"), SOURCE_BOX);
    const slider = document.createElement("div");
    slider.setAttribute("role", "slider");
    const thumb = document.createElement("span");
    thumb.textContent = "Thumb";
    slider.append(thumb);
    const chrome = document.createElement("span");
    chrome.textContent = "Chrome";
    row.append(slider, chrome);
    root.replaceChildren(row, targetEl);
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(row, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    slider.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    expect(root.style.getPropertyValue("user-select")).toBe("");
    slider.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(controller.getSnapshot().session).toBeNull();
    expect((row as HTMLElement).setPointerCapture).not.toHaveBeenCalled();

    thumb.dispatchEvent(pointer("pointerdown", { clientX: 22, clientY: 22 }));
    expect(root.style.getPropertyValue("user-select")).toBe("");
    thumb.dispatchEvent(pointer("pointermove", { clientX: 32, clientY: 92 }));
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(controller.getSnapshot().session).toBeNull();
    expect((row as HTMLElement).setPointerCapture).not.toHaveBeenCalled();

    chrome.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    expect(root.style.getPropertyValue("user-select")).toBe("none");
    chrome.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect((row as HTMLElement).setPointerCapture).toHaveBeenCalledWith(1);
    controller.destroy();
  });

  it("does not start a pointer drag from a bare contenteditable descendant", () => {
    const row = layout(document.createElement("div"), SOURCE_BOX);
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "");
    editor.textContent = "Edit me";
    row.append(editor);
    root.replaceChildren(row, targetEl);
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(row, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    editor.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    expect(root.style.getPropertyValue("user-select")).toBe("");
    editor.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 90 }));
    expect(controller.getSnapshot().phase).toBe("idle");
    controller.destroy();
  });

  it("abandons a pre-activation hold on disconnect, cancel, unregister, disable, visibility, and Escape", () => {
    vi.useFakeTimers();
    const onStart = vi.fn();
    const touch = { activation: { touch: { holdMs: 250, tolerance: 8 } }, onDragStart: onStart };

    function press() {
      const controller = createDragDropController();
      const disconnect = controller.connect(root);
      const handle = controller.registerSource(sourceEl, sourceReg(touch));
      controller.registerTarget(targetEl, targetReg());
      sourceEl.dispatchEvent(
        pointer("pointerdown", { pointerType: "touch", clientX: 20, clientY: 20 }),
      );
      expect(controller.getSnapshot().phase).toBe("idle");
      return { controller, handle, disconnect };
    }

    const disconnected = press();
    disconnected.disconnect();
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    disconnected.controller.destroy();

    const cancelled = press();
    cancelled.controller.cancel();
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    cancelled.controller.destroy();

    const unregistered = press();
    unregistered.handle.unregister();
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    unregistered.controller.destroy();

    const disabled = press();
    disabled.handle.update(sourceReg({ ...touch, disabled: true }));
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    disabled.controller.destroy();

    const hidden = press();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    hidden.controller.destroy();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });

    const escaped = press();
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    vi.advanceTimersByTime(300);
    expect(onStart).not.toHaveBeenCalled();
    expect(escaped.controller.getSnapshot().announcement).toBeNull();
    escaped.controller.destroy();
  });

  it("captures an SVG source after activation", () => {
    const svg = layout(document.createElementNS("http://www.w3.org/2000/svg", "rect"), SOURCE_BOX);
    root.replaceChildren(svg, targetEl);
    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(svg, sourceReg({ label: "Shape" }));
    controller.registerTarget(targetEl, targetReg());

    svg.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    svg.dispatchEvent(pointer("pointermove", { clientX: 30, clientY: 20 }));
    expect(controller.getSnapshot().phase).toBe("dragging");
    expect(svg.setPointerCapture).toHaveBeenCalledWith(1);
    controller.destroy();
  });
});
