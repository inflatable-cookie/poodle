import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CROSS_WINDOW_DRAG_PROTOCOL_VERSION,
  type CrossWindowDragSourceBridge,
} from "@inflatable-cookie/poodle-core";
import Tabs from "../src/Tabs.svelte";
import TabsPartHooksHarness from "./TabsPartHooksHarness.svelte";

const items = [
  { value: "mix", label: "Mix" },
  { value: "master", label: "Master", disabled: true },
  { value: "notes", label: "Notes", closable: true },
];

function tabs() {
  return screen.getAllByRole("tab");
}

function itemsOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(".poodle-tabs__item")];
}

/**
 * Lay the strip out horizontally.
 *
 * The substrate hit-tests measured rectangles, and happy-dom measures
 * everything as an empty box at the origin — every tab would contain every
 * point. Giving each item its real place is what makes "dropped on the third
 * tab" mean anything here.
 */
function layout(container: HTMLElement): void {
  itemsOf(container).forEach((item, index) => {
    const rect = {
      x: index * 100,
      y: 0,
      width: 100,
      height: 30,
      top: 0,
      left: index * 100,
      right: index * 100 + 100,
      bottom: 30,
      toJSON() {
        return this;
      },
    } as DOMRect;
    item.getBoundingClientRect = () => rect;
    const tab = item.querySelector<HTMLElement>(".poodle-tabs__tab");
    if (tab) {
      tab.getBoundingClientRect = () => rect;
      tab.setPointerCapture = vi.fn();
      tab.releasePointerCapture = vi.fn();
      tab.hasPointerCapture = () => false;
    }
  });
}

function pointer(type: string, x: number, y: number): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    isPrimary: true,
    clientX: x,
    clientY: y,
  });
}

describe("Tabs (svelte)", () => {
  beforeEach(() => {
    // The controller coalesces pointer movement onto a frame; the tests drive
    // it synchronously so a move and its hit test are one step.
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("automatic arrows skip disabled tabs and commit selection", async () => {
    const onValueChange = vi.fn();
    render(Tabs, { props: { items, defaultValue: "mix", onValueChange } });
    tabs()[0].focus();
    await fireEvent.keyDown(tabs()[0], { key: "ArrowRight" });
    expect(onValueChange).toHaveBeenCalledWith("notes");
    expect(tabs().map((tab) => tab.getAttribute("tabindex"))).toEqual(["-1", "-1", "0"]);
  });

  it("manual arrows move the tab stop without committing", async () => {
    const onValueChange = vi.fn();
    render(Tabs, {
      props: { items, defaultValue: "mix", activationMode: "manual", onValueChange },
    });
    tabs()[0].focus();
    await fireEvent.keyDown(tabs()[0], { key: "ArrowRight" });
    expect(onValueChange).not.toHaveBeenCalled();
    expect(tabs().map((tab) => tab.getAttribute("aria-selected"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(tabs().map((tab) => tab.getAttribute("tabindex"))).toEqual(["-1", "-1", "0"]);
  });

  it("vertical arrows are the orientation axis", async () => {
    const onValueChange = vi.fn();
    render(Tabs, {
      props: { items, defaultValue: "mix", orientation: "vertical", onValueChange },
    });
    tabs()[0].focus();
    await fireEvent.keyDown(tabs()[0], { key: "ArrowRight" });
    expect(onValueChange).not.toHaveBeenCalled();
    await fireEvent.keyDown(tabs()[0], { key: "ArrowDown" });
    expect(onValueChange).toHaveBeenCalledWith("notes");
  });

  it("Delete closes only a closable tab", async () => {
    const onClose = vi.fn();
    render(Tabs, { props: { items, defaultValue: "mix", onClose } });
    await fireEvent.keyDown(tabs()[0], { key: "Delete" });
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.keyDown(tabs()[2], { key: "Delete" });
    expect(onClose).toHaveBeenCalledWith("notes");
  });

  it("Alt+Arrow emits the complete next order", async () => {
    const onReorder = vi.fn();
    render(Tabs, {
      props: { items, defaultValue: "mix", reorderable: true, onReorder },
    });
    tabs()[0].focus();
    await fireEvent.keyDown(tabs()[0], { key: "ArrowRight", altKey: true });
    expect(onReorder).toHaveBeenCalledWith(["master", "mix", "notes"]);
  });

  it("a pointer drag posts the target and commits the same order the old drop did", async () => {
    const onReorder = vi.fn();
    const { container } = render(Tabs, {
      props: { items, defaultValue: "mix", reorderable: true, onReorder },
    });
    layout(container);
    const [source] = tabs();
    const [sourceItem, , targetItem] = itemsOf(container);

    await fireEvent(source, pointer("pointerdown", 50, 15));
    await fireEvent(document, pointer("pointermove", 90, 15));
    expect(sourceItem.getAttribute("data-drag-source")).toBe("true");

    await fireEvent(document, pointer("pointermove", 250, 15));
    expect(targetItem.getAttribute("data-drop-target")).toBe("true");

    await fireEvent(document, pointer("pointerup", 250, 15));
    await Promise.resolve();

    // Trailing half of the target: the tab lands at that tab.
    expect(onReorder).toHaveBeenCalledWith(["master", "notes", "mix"]);
    expect(container.querySelector("[data-drag-source]")).toBeNull();
    expect(container.querySelector("[data-drop-target]")).toBeNull();
  });

  it("Escape cancels a drag and clears transient source and target state", async () => {
    const onReorder = vi.fn();
    const { container } = render(Tabs, {
      props: { items, defaultValue: "mix", reorderable: true, onReorder },
    });
    layout(container);
    const [source] = tabs();

    await fireEvent(source, pointer("pointerdown", 50, 15));
    await fireEvent(document, pointer("pointermove", 250, 15));
    expect(container.querySelector("[data-drop-target]")).not.toBeNull();

    await fireEvent.keyDown(document, { key: "Escape" });

    expect(onReorder).not.toHaveBeenCalled();
    expect(container.querySelector("[data-drag-source]")).toBeNull();
    expect(container.querySelector("[data-drop-target]")).toBeNull();
  });

  it("dragging over a sibling then back to origin does not swap", async () => {
    const onReorder = vi.fn();
    const files = [
      { value: "index.ts", label: "index.ts" },
      { value: "App.svelte", label: "App.svelte", closable: true },
      { value: "utils.ts", label: "utils.ts", closable: true },
      { value: "types.ts", label: "types.ts", closable: true },
    ];
    const { container } = render(Tabs, {
      props: { items: files, defaultValue: "App.svelte", reorderable: true, onReorder },
    });
    layout(container);
    const source = tabs()[1];
    const [, sourceItem, siblingItem] = itemsOf(container);

    await fireEvent(source, pointer("pointerdown", 150, 15));
    await fireEvent(document, pointer("pointermove", 190, 15));
    await fireEvent(document, pointer("pointermove", 270, 15));
    expect(siblingItem.getAttribute("data-drop-target")).toBe("true");

    await fireEvent(document, pointer("pointermove", 150, 15));
    expect(sourceItem.getAttribute("data-drop-target")).toBeNull();
    expect(siblingItem.getAttribute("data-drop-target")).toBeNull();

    await fireEvent(document, pointer("pointerup", 150, 15));
    await Promise.resolve();
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("dropping on a sibling lands at that sibling even on the origin-facing half", async () => {
    const onReorder = vi.fn();
    const files = [
      { value: "index.ts", label: "index.ts" },
      { value: "App.svelte", label: "App.svelte", closable: true },
      { value: "utils.ts", label: "utils.ts", closable: true },
      { value: "types.ts", label: "types.ts", closable: true },
    ];
    const { container } = render(Tabs, {
      props: { items: files, defaultValue: "App.svelte", reorderable: true, onReorder },
    });
    layout(container);
    const source = tabs()[1];
    const [, , siblingItem] = itemsOf(container);

    await fireEvent(source, pointer("pointerdown", 150, 15));
    await fireEvent(document, pointer("pointermove", 190, 15));
    await fireEvent(document, pointer("pointermove", 220, 15));
    expect(siblingItem.getAttribute("data-drop-target")).toBe("true");

    await fireEvent(document, pointer("pointerup", 220, 15));
    await Promise.resolve();
    expect(onReorder).toHaveBeenCalledWith(["index.ts", "utils.ts", "App.svelte", "types.ts"]);
  });

  it("a second drag uses the post-reorder layout, not the original slots", async () => {
    const onReorder = vi.fn();
    const files = [
      { value: "index.ts", label: "index.ts" },
      { value: "App.svelte", label: "App.svelte", closable: true },
      { value: "utils.ts", label: "utils.ts", closable: true },
      { value: "types.ts", label: "types.ts", closable: true },
    ];
    const { container } = render(Tabs, {
      props: { items: files, defaultValue: "App.svelte", reorderable: true, onReorder },
    });
    layout(container);
    const source = tabs()[1];

    await fireEvent(source, pointer("pointerdown", 150, 15));
    await fireEvent(document, pointer("pointermove", 190, 15));
    await fireEvent(document, pointer("pointermove", 250, 15));
    await fireEvent(document, pointer("pointerup", 250, 15));
    await Promise.resolve();
    expect(onReorder).toHaveBeenCalledWith(["index.ts", "utils.ts", "App.svelte", "types.ts"]);

    layout(container);
    const moved = [...tabs()].find((tab) => tab.getAttribute("data-value") === "App.svelte")!;
    const occupant = itemsOf(container)[1];

    await fireEvent(moved, pointer("pointerdown", 250, 15));
    await fireEvent(document, pointer("pointermove", 260, 15));
    expect(occupant.getAttribute("data-drop-target")).toBeNull();
    expect(moved.closest(".poodle-tabs__item")?.getAttribute("data-drop-target")).toBeNull();
  });

  it("arrows follow visual order after a pointer reorder", async () => {
    const files = [
      { value: "index.ts", label: "index.ts" },
      { value: "App.svelte", label: "App.svelte", closable: true },
      { value: "utils.ts", label: "utils.ts", closable: true },
      { value: "types.ts", label: "types.ts", closable: true },
    ];
    const { container } = render(Tabs, {
      props: { items: files, defaultValue: "App.svelte", reorderable: true },
    });
    layout(container);

    await fireEvent(tabs()[1], pointer("pointerdown", 150, 15));
    await fireEvent(document, pointer("pointermove", 190, 15));
    await fireEvent(document, pointer("pointermove", 250, 15));
    await fireEvent(document, pointer("pointerup", 250, 15));
    await tick();

    expect(tabs().map((tab) => tab.getAttribute("data-value"))).toEqual([
      "index.ts",
      "utils.ts",
      "App.svelte",
      "types.ts",
    ]);
    const moved = tabs()[2];
    expect(document.activeElement).toBe(moved);
    expect(tabs().map((tab) => tab.getAttribute("tabindex"))).toEqual(["-1", "-1", "0", "-1"]);

    await fireEvent.keyDown(moved, { key: "ArrowRight" });
    await tick();
    expect(document.activeElement).toBe(tabs()[3]);
    expect(tabs()[3].getAttribute("data-value")).toBe("types.ts");
    expect(tabs().map((tab) => tab.getAttribute("tabindex"))).toEqual(["-1", "-1", "-1", "0"]);
  });

  it("the drag preview follows the pointer while the hover target stays put", async () => {
    const files = [
      { value: "index.ts", label: "index.ts" },
      { value: "App.svelte", label: "App.svelte", closable: true },
    ];
    const { container } = render(Tabs, {
      props: { items: files, defaultValue: "App.svelte", reorderable: true },
    });
    layout(container);

    await fireEvent(tabs()[1], pointer("pointerdown", 150, 15));
    await fireEvent(document, pointer("pointermove", 190, 15));
    const preview = container.querySelector<HTMLElement>(".poodle-drag-preview");
    expect(preview).not.toBeNull();
    expect(preview?.style.transform).toBe(`translate3d(${190 + 12}px, ${15 + 12}px, 0)`);

    await fireEvent(document, pointer("pointermove", 170, 18));
    expect(preview?.style.transform).toBe(`translate3d(${170 + 12}px, ${18 + 12}px, 0)`);
  });

  it("a tab dropped on itself is refused rather than reordered", async () => {
    const onReorder = vi.fn();
    const { container } = render(Tabs, {
      props: { items, defaultValue: "mix", reorderable: true, onReorder },
    });
    layout(container);
    const [source] = tabs();
    const [sourceItem] = itemsOf(container);

    await fireEvent(source, pointer("pointerdown", 50, 15));
    await fireEvent(document, pointer("pointermove", 90, 15));
    expect(sourceItem.getAttribute("data-drop-target")).toBeNull();

    await fireEvent(document, pointer("pointerup", 90, 15));
    await Promise.resolve();
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("a disabled tab cannot be picked up but is still a place to put one", async () => {
    const onReorder = vi.fn();
    const { container } = render(Tabs, {
      props: { items, defaultValue: "mix", reorderable: true, onReorder },
    });
    layout(container);
    const [, disabled] = tabs();
    const [enabledItem, disabledItem] = itemsOf(container);

    expect(enabledItem.getAttribute("data-reorderable")).toBe("true");
    expect(disabledItem.getAttribute("data-reorderable")).toBeNull();

    // Not a source.
    await fireEvent(disabled, pointer("pointerdown", 150, 15));
    await fireEvent(document, pointer("pointermove", 250, 15));
    expect(container.querySelector("[data-drag-source]")).toBeNull();
    await fireEvent(document, pointer("pointerup", 250, 15));

    // Still a landing position: a disabled tab occupies an index, and a
    // reorder that could not pass through it would be a different result.
    await fireEvent(tabs()[0], pointer("pointerdown", 50, 15));
    await fireEvent(document, pointer("pointermove", 150, 15));
    expect(disabledItem.getAttribute("data-drop-target")).toBe("true");
    await fireEvent(document, pointer("pointerup", 150, 15));
    await Promise.resolve();
    expect(onReorder).toHaveBeenCalledWith(["master", "mix", "notes"]);
  });

  it("no tab advertises a native drag without a cross-window host", () => {
    const { container } = render(Tabs, {
      props: { items, defaultValue: "mix", reorderable: true },
    });
    for (const tab of itemsOf(container).map((item) => item.querySelector(".poodle-tabs__tab"))) {
      expect(tab?.getAttribute("draggable")).toBe("false");
    }
  });

  it("forwards the cross-window bridge to the selected tab after pointer pre-drag", async () => {
    const prepare = vi.fn();
    const crossWindowSourceBridge: CrossWindowDragSourceBridge = {
      capabilities: { pointer: true, touch: false, keyboardTargetPicker: false },
      prepare: vi.fn(async (request) => {
        prepare(request.subject.id);
        return { protocolVersion: CROSS_WINDOW_DRAG_PROTOCOL_VERSION, token: "tabs-mix" };
      }),
      start: vi.fn(() => () => {}),
      cancel: vi.fn(),
    };
    const { container } = render(Tabs, {
      props: {
        items,
        defaultValue: "mix",
        reorderable: true,
        crossWindowSourceBridge,
      },
    });
    layout(container);
    const [source] = tabs();

    await fireEvent(source, pointer("pointerdown", 50, 15));
    await fireEvent(document, pointer("pointermove", 90, 15));
    await tick();

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledWith("mix");
  });

  it("hooks every rendered part with a contracted data-part", () => {
    const { container } = render(TabsPartHooksHarness, {});

    const values = (part: string) =>
      [...container.querySelectorAll<HTMLElement>(`[data-part="${part}"]`)];

    expect(container.querySelector<HTMLElement>(".poodle-tabs")?.getAttribute("data-scope")).toBe(
      "tabs",
    );
    for (const part of ["root", "list", "actions", "panel", "indicator"]) {
      expect(values(part), part).toHaveLength(1);
    }
    expect(values("item")).toHaveLength(3);
    expect(values("trigger")).toHaveLength(3);
    expect(values("label")).toHaveLength(3);
    expect(values("close")).toHaveLength(1);
    expect(values("separator")).toHaveLength(1);
    // The item keeps the drop-target hook consumers read for reorder state.
    expect(values("item")[1].getAttribute("data-drop-target")).toBeNull();
  });

  it("marks the hidden measurement list and keeps it out of the part hooks", () => {
    const { container } = render(TabsPartHooksHarness, {
      props: { collapseWhenOverflow: true },
    });

    const measure = container.querySelector<HTMLElement>(".poodle-tabs__list--measure");
    const shell = container.querySelector<HTMLElement>(".poodle-tabs__measure-shell");
    expect(measure).not.toBeNull();
    expect(measure?.getAttribute("data-measure")).toBe("true");
    expect(measure?.hasAttribute("data-part")).toBe(false);
    expect(shell?.getAttribute("aria-hidden")).toBe("true");
    expect(shell?.contains(measure)).toBe(true);

    // Only the visible list carries the list hook, so the internal
    // `:not(.poodle-tabs__list--measure)` guard becomes `:not([data-measure])`
    // while the visible list is the single `[data-part="list"]`.
    expect(container.querySelectorAll('[data-part="list"]')).toHaveLength(1);
  });

  it("uses one interactive trigger for the collapsed menu and returns focus to it on Escape", async () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    const geometry = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains("poodle-tabs")) return { width: 120 } as DOMRect;
        if (this.classList.contains("poodle-tabs__list--measure")) return { width: 400 } as DOMRect;
        return original.call(this);
      });
    try {
      const { container } = render(Tabs, {
        props: { items, defaultValue: "mix", collapseWhenOverflow: true },
      });
      await waitFor(() =>
        expect(container.querySelector(".poodle-tabs__collapsed")).not.toBeNull(),
      );

      const collapsed = container.querySelector(".poodle-tabs__collapsed") as HTMLElement;
      const wrapper = collapsed.querySelector(".poodle-menu__trigger") as HTMLElement;
      for (const attribute of ["role", "tabindex", "aria-expanded", "aria-haspopup", "aria-label"]) {
        expect(wrapper.hasAttribute(attribute)).toBe(false);
      }
      expect(wrapper.querySelectorAll("button, [tabindex]")).toHaveLength(1);
      const trigger = wrapper.querySelector("button") as HTMLButtonElement;
      expect(trigger.getAttribute("aria-label")).toBe("Mix");
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(trigger.getAttribute("aria-haspopup")).toBe("menu");

      expect(await fireEvent.keyDown(trigger, { key: "Enter" })).toBe(true);
      await fireEvent.click(trigger);
      await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);

      await waitFor(() =>
        expect(document.activeElement).toBe(document.querySelector('.poodle-menu-surface__item')),
      );
      await fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
      await waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      await waitFor(() => expect(document.activeElement).toBe(trigger));
    } finally {
      geometry.mockRestore();
    }
  });
});
