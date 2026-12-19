import { setFocusSuccessor } from "@inflatable-cookie/poodle-core/internal";
import { render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Harness from "./OverlaySwapFocusHarness.svelte";
import type { Slot } from "./overlaySwapSlot";

type Name = "a" | "b" | "c";
type Slots = Partial<Record<Name, Slot | null>>;

const button = (name: string) => screen.getByRole("button", { name });
/** Outlives every deferred restore, which are zero-delay timers. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const surface = (name: string) =>
  [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].find(
    (node) => document.getElementById(node.getAttribute("aria-labelledby") ?? "")?.textContent === name,
  )!;
const focusIsIn = (name: string) => surface(name).contains(document.activeElement);

function mount(slots: Slots = {}) {
  const view = render(Harness, { props: slots });
  return async (next: Slots) => {
    await view.rerender(next);
  };
}

describe.each([true, false])("Drawer (svelte) close edge, modal=%s", (modal) => {
  const drawer = (open: boolean): Slot => ({ kind: "Drawer", modal, open });

  async function openFromTrigger() {
    const update = mount({ a: drawer(false) });
    button("Trigger").focus();
    await update({ a: drawer(true) });
    await settle();
    expect(focusIsIn("A")).toBe(true);
    return update;
  }

  it("returns focus one macrotask later, so a pending keyup misses the trigger", async () => {
    const update = await openFromTrigger();
    const keyup = vi.fn();
    button("Trigger").addEventListener("keyup", keyup);
    const focus = vi.spyOn(button("Trigger"), "focus");
    await update({ a: drawer(false) });
    expect(focus).not.toHaveBeenCalled();
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keyup", { key: "Enter", bubbles: true }),
    );
    expect(keyup).not.toHaveBeenCalled();
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("leaves focus where the application put it", async () => {
    const update = await openFromTrigger();
    await update({ a: drawer(false) });
    button("Elsewhere").focus();
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it.each(["auto", "none"] as const)("does not reach behind a dialog (%s) opened as it closes", async (initialFocus) => {
    const update = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await update({ a: drawer(false), b: { kind: "Dialog", initialFocus } });
    await settle();
    expect(focus).not.toHaveBeenCalled();
    if (initialFocus === "auto") expect(focusIsIn("B")).toBe(true);
  });

  it("cancels the queued restore on reopen, and still returns afterwards", async () => {
    const update = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await update({ a: drawer(false) });
    await update({ a: drawer(true) });
    await settle();
    expect(focus).not.toHaveBeenCalled();
    expect(focusIsIn("A")).toBe(true);
    await update({ a: drawer(false) });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });
});

describe("non-modal Drawer (svelte) with focus on the page", () => {
  it("leaves it there on close", async () => {
    const update = mount({ a: { kind: "Drawer", modal: false, open: false } });
    button("Trigger").focus();
    await update({ a: { kind: "Drawer", modal: false, open: true } });
    await settle();
    button("Elsewhere").focus();
    await update({ a: { kind: "Drawer", modal: false, open: false } });
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });
});

const pairs = [
  ["Dialog", "Dialog"],
  ["Drawer", "Drawer"],
  ["Dialog", "Drawer"],
  ["Drawer", "Dialog"],
  ["AlertDialog", "Dialog"],
] as const;

/** `order` is where the two sit in the markup, which decides which effect runs first. */
const layouts = [
  { order: ["a", "b"], how: "unmount" },
  { order: ["a", "b"], how: "open" },
  { order: ["b", "a"], how: "unmount" },
  { order: ["b", "a"], how: "open" },
] as const;

describe.each(pairs)("%s replaced by %s (svelte)", (firstKind, secondKind) => {
  describe.each(layouts)("by $how, markup order $order", ({ order: [first, second], how }) => {
    it.each(["open", "unmount"])("returns to the trigger when the second goes by %s", async (leave) => {
      const closedSecond: Slot | null = how === "open" ? { kind: secondKind, open: false } : null;
      const update = mount({ [first]: { kind: firstKind, open: false }, [second]: closedSecond });
      button("Trigger").focus();
      await update({ [first]: { kind: firstKind, open: true } });
      await settle();

      await update({
        [first]: how === "open" ? { kind: firstKind, open: false } : null,
        [second]: { kind: secondKind, open: true },
      });
      await settle();
      expect(focusIsIn(second.toUpperCase())).toBe(true);

      await update({ [second]: leave === "open" ? { kind: secondKind, open: false } : null });
      await settle();
      expect(document.activeElement).toBe(button("Trigger"));
    });
  });
});

describe("replacement chains and stacks (svelte)", () => {
  async function openA(slot: Slot = { kind: "Dialog" }) {
    const update = mount();
    button("Trigger").focus();
    await update({ a: slot });
    await settle();
    return update;
  }

  it("carries the trigger across a chain of three", async () => {
    const update = await openA();
    await update({ a: null, b: { kind: "Drawer" } });
    await settle();
    await update({ b: null, c: { kind: "Dialog" } });
    await settle();
    expect(focusIsIn("C")).toBe(true);
    await update({ c: null });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("carries it when the second takes no focus", async () => {
    const update = await openA();
    await update({ a: null, b: { kind: "Dialog", initialFocus: "none" } });
    await settle();
    await update({ b: null });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it.each(["Dialog", "Drawer"] as const)("carries it past a control %s focused itself", async (kind) => {
    const update = await openA();
    await update({ a: null, b: { kind, autofocus: true } });
    await settle();
    // A Svelte Dialog's portal move drops that focus again; a Drawer keeps it.
    if (kind === "Drawer") expect(document.activeElement).toBe(button("B field"));
    expect(focusIsIn("B")).toBe(true);
    await update({ b: null });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("keeps a real control focused before the second opened", async () => {
    const update = await openA();
    await update({ a: null });
    button("Elsewhere").focus();
    await update({ b: { kind: "Dialog" } });
    await settle();
    await update({ b: null });
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("returns into the dialog underneath when the top one is replaced", async () => {
    const update = await openA();
    button("A field").focus();
    await update({ b: { kind: "Dialog" } });
    await settle();
    await update({ b: null, c: { kind: "Dialog" } });
    await settle();
    await update({ c: null });
    await settle();
    expect(document.activeElement).toBe(button("A field"));
  });

  it.each(["Dialog", "Drawer"] as const)("returns past a whole %s stack replaced at once", async (kind) => {
    const update = await openA({ kind });
    await update({ b: { kind: "Dialog" } });
    await settle();
    await update({ a: null, b: null, c: { kind: "Dialog" } });
    await settle();
    await update({ c: null });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("resolves a removed target to its successor after a swap", async () => {
    const update = await openA();
    const trigger = button("Trigger");
    setFocusSuccessor(trigger, () => button("Elsewhere"));
    trigger.remove();
    await update({ a: null, b: { kind: "Dialog" } });
    await settle();
    await update({ b: null });
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("forgets the first target once its restore has run", async () => {
    const update = await openA();
    await update({ a: null });
    await settle();
    (document.activeElement as HTMLElement).blur();
    await update({ b: { kind: "Dialog" } });
    await settle();
    await update({ b: null });
    await settle();
    expect(document.activeElement).toBe(document.body);
  });
});

it("returns to the trigger after an else-if replacement", async () => {
  const { default: ElseHarness } = await import("./OverlayElseSwapHarness.svelte");
  const view = render(ElseHarness);
  button("Trigger").focus();
  await view.rerender({ step: 1 });
  await settle();
  await view.rerender({ step: 2 });
  await settle();
  await view.rerender({ step: 0 });
  await settle();
  expect(document.activeElement).toBe(button("Trigger"));
});
