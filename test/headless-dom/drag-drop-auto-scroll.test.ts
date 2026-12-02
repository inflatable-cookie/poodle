import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDragDropController } from "../../packages/core/src";
import {
  layout,
  pointer,
  sourceReg,
  targetReg,
  mountDragDropFixture,
  cleanupDragDropFixture,
} from "./drag-drop-fixture";

function scroller(
  element: HTMLElement,
  box: { x: number; y: number; width: number; height: number },
  values: { scrollTop: number; scrollHeight: number; clientHeight: number },
): HTMLElement {
  element.style.overflow = "auto";
  layout(element, box);
  Object.defineProperty(element, "scrollTop", {
    configurable: true,
    writable: true,
    value: values.scrollTop,
  });
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    get: () => values.scrollHeight,
  });
  Object.defineProperty(element, "clientHeight", {
    configurable: true,
    get: () => values.clientHeight,
  });
  return element;
}

describe("createDragDropController auto-scroll", () => {
  let root: HTMLElement;
  let sourceEl: HTMLElement;
  let targetEl: HTMLElement;

  beforeEach(() => {
    ({ root, sourceEl, targetEl } = mountDragDropFixture());
  });
  afterEach(cleanupDragDropFixture);

  it("auto-scrolls the nearest nested container and stops on cancel", () => {
    const frames: Array<FrameRequestCallback> = [];
    let now = 1000;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames.length = 0;
    });

    const outerState = { scrollTop: 40, scrollHeight: 400, clientHeight: 100 };
    const innerState = { scrollTop: 40, scrollHeight: 300, clientHeight: 80 };
    const outer = scroller(
      document.createElement("div"),
      { x: 0, y: 0, width: 200, height: 100 },
      outerState,
    );
    const inner = scroller(
      document.createElement("div"),
      { x: 10, y: 10, width: 180, height: 80 },
      innerState,
    );
    Object.defineProperty(outer, "scrollTop", {
      configurable: true,
      get: () => outerState.scrollTop,
      set: (value: number) => {
        outerState.scrollTop = value;
      },
    });
    Object.defineProperty(inner, "scrollTop", {
      configurable: true,
      get: () => innerState.scrollTop,
      set: (value: number) => {
        innerState.scrollTop = value;
      },
    });
    inner.append(targetEl);
    outer.append(inner);
    root.append(outer);
    layout(targetEl, { x: 20, y: 20, width: 80, height: 20 });

    const originalFromPoint = document.elementFromPoint.bind(document);
    document.elementFromPoint = () => inner;

    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg({ autoScroll: true }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 14 }));
    frames.splice(0).forEach((frame) => frame(now));
    expect(controller.getSnapshot().phase).toBe("dragging");

    const innerBefore = innerState.scrollTop;
    const outerBefore = outerState.scrollTop;
    now += 16;
    frames.splice(0).forEach((frame) => frame(now));
    expect(innerState.scrollTop).toBeLessThan(innerBefore);
    expect(outerState.scrollTop).toBe(outerBefore);

    innerState.scrollTop = 0;
    innerState.scrollHeight = 80;
    now += 16;
    frames.splice(0).forEach((frame) => frame(now));
    expect(outerState.scrollTop).toBeLessThan(outerBefore);

    const outerAfterInnerExhausted = outerState.scrollTop;
    controller.cancel();
    now += 16;
    frames.splice(0).forEach((frame) => frame(now));
    expect(outerState.scrollTop).toBe(outerAfterInnerExhausted);
    expect(controller.getSnapshot().phase).toBe("idle");

    document.elementFromPoint = originalFromPoint;
    controller.destroy();
  });

  it("stops the auto-scroll frame on leave and exhaustion, then restarts on re-entry", () => {
    const frames = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    let now = 1000;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = nextId++;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      frames.delete(id);
    });
    function flush(): void {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((frame) => frame(now));
    }
    function drain(): void {
      for (let i = 0; i < 8 && frames.size > 0; i += 1) {
        now += 16;
        flush();
      }
    }

    const innerState = { scrollTop: 80, scrollHeight: 300, clientHeight: 80 };
    const inner = document.createElement("div");
    inner.style.overflow = "auto";
    layout(inner, { x: 10, y: 10, width: 180, height: 80 });
    Object.defineProperty(inner, "scrollTop", {
      configurable: true,
      get: () => innerState.scrollTop,
      set: (value: number) => {
        innerState.scrollTop = value;
      },
    });
    Object.defineProperty(inner, "scrollHeight", {
      configurable: true,
      get: () => innerState.scrollHeight,
    });
    Object.defineProperty(inner, "clientHeight", {
      configurable: true,
      get: () => innerState.clientHeight,
    });
    inner.append(targetEl);
    root.append(inner);
    layout(targetEl, { x: 20, y: 20, width: 80, height: 20 });

    const originalFromPoint = document.elementFromPoint.bind(document);
    document.elementFromPoint = () => inner;

    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg({ autoScroll: true }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 20 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 50 }));
    flush();
    expect(controller.getSnapshot().phase).toBe("dragging");
    now += 16;
    flush();
    expect(frames.size).toBe(0);

    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 14 }));
    now += 16;
    flush();
    now += 16;
    flush();
    expect(innerState.scrollTop).toBeLessThan(80);
    expect(frames.size).toBeGreaterThan(0);

    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 50 }));
    drain();
    expect(frames.size).toBe(0);
    const afterLeave = innerState.scrollTop;
    now += 16;
    flush();
    expect(frames.size).toBe(0);
    expect(innerState.scrollTop).toBe(afterLeave);

    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 14 }));
    now += 16;
    flush();
    now += 16;
    flush();
    expect(innerState.scrollTop).toBeLessThan(afterLeave);
    expect(frames.size).toBeGreaterThan(0);

    innerState.scrollTop = 0;
    drain();
    expect(frames.size).toBe(0);
    const exhausted = innerState.scrollTop;
    now += 16;
    flush();
    expect(frames.size).toBe(0);
    expect(innerState.scrollTop).toBe(exhausted);

    document.elementFromPoint = originalFromPoint;
    controller.destroy();
  });

  it("does not auto-scroll an ancestor that already shows every source and target", () => {
    const frames: Array<FrameRequestCallback> = [];
    let now = 1000;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames.length = 0;
    });

    const catalogState = { scrollTop: 80, scrollHeight: 800, clientHeight: 200 };
    const catalog = document.createElement("div");
    catalog.style.overflow = "auto";
    layout(catalog, { x: 0, y: 0, width: 400, height: 200 });
    Object.defineProperty(catalog, "scrollTop", {
      configurable: true,
      get: () => catalogState.scrollTop,
      set: (value: number) => {
        catalogState.scrollTop = value;
      },
    });
    Object.defineProperty(catalog, "scrollHeight", {
      configurable: true,
      get: () => catalogState.scrollHeight,
    });
    Object.defineProperty(catalog, "clientHeight", {
      configurable: true,
      get: () => catalogState.clientHeight,
    });

    const strip = document.createElement("div");
    // A focus-ring's worth of ink can poke 2px past the clip; that must not
    // count as "clipped work" or the strip wobbles under the pointer.
    layout(sourceEl, { x: 8, y: -2, width: 80, height: 24 });
    layout(targetEl, { x: 96, y: 8, width: 80, height: 24 });
    strip.append(sourceEl, targetEl);
    catalog.append(strip);
    root.append(catalog);

    const originalFromPoint = document.elementFromPoint.bind(document);
    document.elementFromPoint = () => sourceEl;

    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg());

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 16 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 12 }));
    frames.splice(0).forEach((frame) => frame(now));
    expect(controller.getSnapshot().phase).toBe("dragging");

    now += 16;
    frames.splice(0).forEach((frame) => frame(now));
    expect(catalogState.scrollTop).toBe(80);

    document.elementFromPoint = originalFromPoint;
    controller.destroy();
  });

  it("does not vertically auto-scroll a horizontal-only tablist", () => {
    const frames: Array<FrameRequestCallback> = [];
    let now = 1000;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames.length = 0;
    });

    const listState = { scrollTop: 2, scrollHeight: 48, clientHeight: 44 };
    const list = document.createElement("div");
    list.style.overflowX = "auto";
    list.style.overflowY = "hidden";
    layout(list, { x: 0, y: 0, width: 400, height: 44 });
    Object.defineProperty(list, "scrollTop", {
      configurable: true,
      get: () => listState.scrollTop,
      set: (value: number) => {
        listState.scrollTop = value;
      },
    });
    Object.defineProperty(list, "scrollHeight", {
      configurable: true,
      get: () => listState.scrollHeight,
    });
    Object.defineProperty(list, "clientHeight", {
      configurable: true,
      get: () => listState.clientHeight,
    });
    layout(sourceEl, { x: 8, y: 4, width: 80, height: 36 });
    layout(targetEl, { x: 96, y: 4, width: 80, height: 36 });
    list.append(sourceEl, targetEl);
    root.append(list);

    const originalFromPoint = document.elementFromPoint.bind(document);
    document.elementFromPoint = () => sourceEl;

    const controller = createDragDropController();
    controller.connect(root);
    controller.registerSource(sourceEl, sourceReg());
    controller.registerTarget(targetEl, targetReg({ autoScroll: true }));

    sourceEl.dispatchEvent(pointer("pointerdown", { clientX: 20, clientY: 16 }));
    document.dispatchEvent(pointer("pointermove", { clientX: 40, clientY: 8 }));
    frames.splice(0).forEach((frame) => frame(now));
    expect(controller.getSnapshot().phase).toBe("dragging");

    now += 16;
    frames.splice(0).forEach((frame) => frame(now));
    expect(listState.scrollTop).toBe(2);

    document.elementFromPoint = originalFromPoint;
    controller.destroy();
  });
});
