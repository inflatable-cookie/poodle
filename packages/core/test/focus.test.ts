import { afterEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";

import {
  createOverlayFocusReturn,
  getFocusableElements,
  openFocusLayer,
  trapFocusKeydown,
  setFocusSuccessor,
  resolveFocusReturn,
} from "../src/dom/focus.ts";

let activeWindow: Window | null = null;

function createDom(): { window: Window; document: Document } {
  const window = new Window();
  activeWindow = window;
  return { window, document: window.document as unknown as Document };
}

afterEach(() => {
  activeWindow?.close();
  activeWindow = null;
});

function pressTab(window: Window, surface: HTMLElement, shiftKey = false): KeyboardEvent {
  const event = new window.KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey,
    cancelable: true,
  }) as unknown as KeyboardEvent;
  trapFocusKeydown(surface, event);
  return event;
}

describe("getFocusableElements (happy-dom)", () => {
  test("includes position: fixed elements even when offsetParent is null", () => {
    const { document } = createDom();
    const root = document.createElement("div");
    const fixed = document.createElement("button");
    fixed.style.position = "fixed";
    Object.defineProperty(fixed, "offsetParent", { value: null, configurable: true });
    root.appendChild(fixed);
    document.body.appendChild(root);

    expect(getFocusableElements(root)).toEqual([fixed]);
  });

  test("filters out hidden elements and elements with no client rects", () => {
    const { document } = createDom();
    const root = document.createElement("div");

    const visible = document.createElement("button");
    const hiddenAttr = document.createElement("button");
    hiddenAttr.setAttribute("hidden", "");
    const zeroRects = document.createElement("button");
    zeroRects.getClientRects = () => [] as unknown as DOMRectList;

    root.append(visible, hiddenAttr, zeroRects);
    document.body.appendChild(root);

    expect(getFocusableElements(root)).toEqual([visible]);
  });

  test("matches a[href], area[href], [contenteditable], and summary; excludes non-link [href] and contenteditable=false", () => {
    const { document } = createDom();
    const root = document.createElement("div");

    const anchor = document.createElement("a");
    anchor.setAttribute("href", "#top");
    const anchorNoHref = document.createElement("a");
    const map = document.createElement("map");
    const area = document.createElement("area");
    area.setAttribute("href", "#region");
    map.appendChild(area);
    const linkEl = document.createElement("link");
    linkEl.setAttribute("href", "style.css");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "");
    const editableTrue = document.createElement("div");
    editableTrue.setAttribute("contenteditable", "true");
    const editableFalse = document.createElement("div");
    editableFalse.setAttribute("contenteditable", "false");
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "More";
    details.appendChild(summary);

    root.append(anchor, anchorNoHref, map, linkEl, editable, editableTrue, editableFalse, details);
    document.body.appendChild(root);

    expect(getFocusableElements(root)).toEqual([anchor, area, editable, editableTrue, summary]);
  });

  test("excludes candidates removed from sequential tab order via negative tabindex, type=hidden, or inert", () => {
    const { document } = createDom();
    const root = document.createElement("div");

    const button = document.createElement("button");
    const editableNegative = document.createElement("div");
    editableNegative.setAttribute("contenteditable", "true");
    editableNegative.setAttribute("tabindex", "-1");
    const buttonNegative = document.createElement("button");
    buttonNegative.setAttribute("tabindex", "-1");
    const linkNegative = document.createElement("a");
    linkNegative.setAttribute("href", "#skip");
    linkNegative.setAttribute("tabindex", "-2");
    const hiddenInput = document.createElement("input");
    hiddenInput.type = "hidden";
    const inertWrapper = document.createElement("div");
    inertWrapper.setAttribute("inert", "");
    const inertButton = document.createElement("button");
    inertWrapper.appendChild(inertButton);

    root.append(button, editableNegative, buttonNegative, linkNegative, hiddenInput, inertWrapper);
    document.body.appendChild(root);

    expect(getFocusableElements(root)).toEqual([button]);
  });

  test("excludes nested contenteditable elements unless they have an explicit non-negative tabindex or sit inside contenteditable=false", () => {
    const { document } = createDom();
    const root = document.createElement("div");

    const outer = document.createElement("div");
    outer.setAttribute("contenteditable", "");
    const nestedPlain = document.createElement("span");
    nestedPlain.setAttribute("contenteditable", "");
    const nestedTabbable = document.createElement("span");
    nestedTabbable.setAttribute("contenteditable", "");
    nestedTabbable.setAttribute("tabindex", "0");
    const nonEditableIsland = document.createElement("div");
    nonEditableIsland.setAttribute("contenteditable", "false");
    const nestedHost = document.createElement("span");
    nestedHost.setAttribute("contenteditable", "");
    nonEditableIsland.appendChild(nestedHost);

    outer.append(nestedPlain, nestedTabbable, nonEditableIsland);
    root.appendChild(outer);
    document.body.appendChild(root);

    expect(getFocusableElements(root)).toEqual([outer, nestedTabbable, nestedHost]);
  });
});

describe("trapFocusKeydown (happy-dom)", () => {
  test("wraps Tab on an outer contenteditable containing a nested contenteditable without tabindex", () => {
    const { window, document } = createDom();
    const surface = document.createElement("div");
    surface.tabIndex = -1;
    const outer = document.createElement("div");
    outer.setAttribute("contenteditable", "");
    const inner = document.createElement("span");
    inner.setAttribute("contenteditable", "");
    inner.textContent = "text";
    outer.appendChild(inner);
    surface.appendChild(outer);
    document.body.appendChild(surface);

    outer.focus();
    const forward = pressTab(window, surface, false);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(outer);

    surface.focus();
    const backward = pressTab(window, surface, true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(outer);
  });
  test("wraps Tab and Shift+Tab around a button followed by a contenteditable[tabindex=-1] element", () => {
    const { window, document } = createDom();
    const surface = document.createElement("div");
    surface.tabIndex = -1;
    const button = document.createElement("button");
    const editableNegative = document.createElement("div");
    editableNegative.setAttribute("contenteditable", "true");
    editableNegative.setAttribute("tabindex", "-1");
    surface.append(button, editableNegative);
    document.body.appendChild(surface);

    button.focus();
    const forward = pressTab(window, surface, false);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(button);

    surface.focus();
    const backward = pressTab(window, surface, true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(button);
  });
  test("wraps Shift+Tab to last when focus is on the surface itself", () => {
    const { window, document } = createDom();
    const surface = document.createElement("div");
    surface.tabIndex = -1;
    const first = document.createElement("button");
    const last = document.createElement("button");
    surface.append(first, last);
    document.body.appendChild(surface);

    surface.focus();
    expect(document.activeElement).toBe(surface);

    const event = pressTab(window, surface, true);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  test("wraps Shift+Tab to last and Tab to first when focus is outside the focusable list", () => {
    const { window, document } = createDom();
    const outside = document.createElement("button");
    const surface = document.createElement("div");
    surface.tabIndex = -1;
    const first = document.createElement("button");
    const last = document.createElement("button");
    surface.append(first, last);
    document.body.append(outside, surface);

    outside.focus();
    const back = pressTab(window, surface, true);
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    outside.focus();
    const forward = pressTab(window, surface, false);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  test("wraps first<->last and lets middle elements tab naturally", () => {
    const { window, document } = createDom();
    const surface = document.createElement("div");
    const first = document.createElement("button");
    const middle = document.createElement("button");
    const last = document.createElement("button");
    surface.append(first, middle, last);
    document.body.appendChild(surface);

    first.focus();
    const wrapBack = pressTab(window, surface, true);
    expect(wrapBack.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    const wrapForward = pressTab(window, surface, false);
    expect(wrapForward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    middle.focus();
    const middleForward = pressTab(window, surface, false);
    expect(middleForward.defaultPrevented).toBe(false);
    const middleBack = pressTab(window, surface, true);
    expect(middleBack.defaultPrevented).toBe(false);
  });

  test("wraps at sequential tab boundaries with disabled, hidden and positive tabindex controls", () => {
    const { window, document } = createDom();
    const surface = document.createElement("div");
    const normal = document.createElement("button");
    const hidden = document.createElement("div");
    hidden.hidden = true;
    hidden.append(document.createElement("button"));
    const fieldset = document.createElement("fieldset");
    fieldset.disabled = true;
    const legend = document.createElement("legend");
    const legendButton = document.createElement("button");
    legendButton.tabIndex = 3;
    legend.append(legendButton);
    const disabled = document.createElement("button");
    fieldset.append(legend, disabled);
    const second = document.createElement("button");
    second.tabIndex = 2;
    const first = document.createElement("button");
    first.tabIndex = 1;
    surface.append(normal, hidden, fieldset, second, first);
    document.body.append(surface);

    expect(getFocusableElements(surface).map((element) => element.tabIndex)).toEqual([1, 2, 3, 0]);
    first.focus();
    expect(pressTab(window, surface, true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(normal);
    expect(pressTab(window, surface).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    second.focus();
    expect(pressTab(window, surface).defaultPrevented).toBe(false);
  });

  test("pins focus to the surface when there are no focusable children", () => {
    const { window, document } = createDom();
    const surface = document.createElement("div");
    surface.tabIndex = -1;
    document.body.appendChild(surface);

    const event = pressTab(window, surface, false);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(surface);
  });
});

describe("openFocusLayer (happy-dom)", () => {
  test("keeps a focused SVG control as the return target", () => {
    const { document } = createDom();
    const previous = globalThis.document;
    globalThis.document = document;
    try {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("tabindex", "0");
      document.body.appendChild(icon);
      icon.focus();

      const layer = openFocusLayer(
        () => null,
        () => true,
      );
      layer.release();

      expect(layer.returnTarget as Element | null).toBe(icon);
    } finally {
      globalThis.document = previous;
    }
  });
});

describe("captured focus on removed surfaces", () => {
  test.each(["leaving", "successor", "inside"])("handles %s", async (kind) => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const { document } = createDom();
    const previous = globalThis.document;
    globalThis.document = document;
    try {
      const trigger = document.createElement("button");
      const surface = document.createElement("div");
      const menu = document.createElement("div");
      const item = document.createElement("button");
      document.body.append(trigger, surface);
      surface.append(menu);
      menu.append(item);
      setFocusSuccessor(menu, () => trigger);
      trigger.focus();
      let open = true;
      const old =
        kind === "successor"
          ? null
          : openFocusLayer(
              () => surface,
              () => true,
              () => open,
            );
      item.focus();
      const recorded = document.activeElement;
      surface.remove();
      open = false;
      const next = openFocusLayer(
        () => null,
        () => true,
        () => true,
        recorded,
      );
      expect(resolveFocusReturn(next.returnTarget!)).toBe(trigger);
      next.release();
      old?.release();
    } finally {
      globalThis.document = previous;
    }
  });
});

test("a removed capture inherits a closing layer whose surface is gone", async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { document } = createDom();
  const previous = globalThis.document;
  globalThis.document = document;
  try {
    const trigger = document.createElement("button");
    const removed = document.createElement("button");
    document.body.append(trigger, removed);
    trigger.focus();
    let open = true;
    const old = openFocusLayer(
      () => null,
      () => true,
      () => open,
    );
    removed.focus();
    removed.remove();
    open = false;
    const next = openFocusLayer(
      () => null,
      () => true,
      () => true,
      removed,
    );
    expect(next.returnTarget).toBe(trigger);
    next.release();
    old.release();
  } finally {
    globalThis.document = previous;
  }
});

test("a removed capture keeps its successor when the closing layer has no target", async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { document } = createDom();
  const previous = globalThis.document;
  globalThis.document = document;
  try {
    const trigger = document.createElement("button");
    const surface = document.createElement("div");
    const item = document.createElement("button");
    document.body.append(trigger, surface);
    surface.append(item);
    setFocusSuccessor(surface, () => trigger);
    let open = true;
    const old = openFocusLayer(
      () => surface,
      () => true,
      () => open,
    );
    item.focus();
    surface.remove();
    open = false;
    const next = openFocusLayer(
      () => null,
      () => true,
      () => true,
      item,
    );
    expect(next.returnTarget).toBe(item);
    expect(resolveFocusReturn(next.returnTarget!)).toBe(trigger);
    next.release();
    old.release();
  } finally {
    globalThis.document = previous;
  }
});

describe("transient overlay focus return", () => {
  test("reopening before a queued return leaves a surface that never took focus alone", async () => {
    const { document } = createDom();
    const trigger = document.createElement("button");
    const surface = document.createElement("div");
    const action = document.createElement("button");
    surface.append(action);
    document.body.append(trigger, surface);
    const update = createOverlayFocusReturn();
    const resolveTrigger = () => trigger;

    update(surface, resolveTrigger);
    action.focus();
    expect(document.activeElement).toBe(action);
    action.blur();
    update(null, resolveTrigger);

    update(surface, resolveTrigger);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(document.body);

    update(null, resolveTrigger);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(document.body);
  });
});
