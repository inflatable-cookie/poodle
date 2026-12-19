import { setFocusSuccessor } from "@inflatable-cookie/poodle-core/internal";
import { act, render, screen } from "@testing-library/react";
import { StrictMode, useEffect, useRef, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { AlertDialog, Dialog, Drawer } from "../src";

interface Slot {
  kind: "Dialog" | "AlertDialog" | "Drawer";
  open?: boolean;
  modal?: boolean;
  initialFocus?: "auto" | "none";
  /** A control inside the overlay focuses itself from its own effect. */
  autofocus?: boolean;
}

type Name = "a" | "b" | "c";
type Slots = Partial<Record<Name, Slot | null>>;

function Content({ name, slot }: { name: string; slot: Slot }) {
  const field = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (slot.autofocus) field.current?.focus();
  }, []);
  return (
    <>
      <button type="button">{name} inside</button>
      <button type="button" ref={field}>{name} field</button>
    </>
  );
}

function Overlay({ name, slot }: { name: string; slot: Slot | null | undefined }) {
  if (!slot) return null;
  const open = slot.open ?? true;
  if (slot.kind === "Dialog") {
    return (
      <Dialog open={open} title={name} initialFocus={slot.initialFocus ?? "auto"}>
        <Content name={name} slot={slot} />
      </Dialog>
    );
  }
  if (slot.kind === "AlertDialog") return <AlertDialog open={open} title={name} />;
  return (
    <Drawer open={open} modal={slot.modal ?? true} title={name}>
      <Content name={name} slot={slot} />
    </Drawer>
  );
}

function Harness({ a, b, c }: Slots) {
  return (
    <>
      <button type="button">Trigger</button>
      <button type="button">Elsewhere</button>
      <Overlay name="A" slot={a} />
      <Overlay name="B" slot={b} />
      <Overlay name="C" slot={c} />
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
/** Outlives every deferred restore, which are zero-delay timers. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const surface = (name: string) =>
  [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].find(
    (node) => document.getElementById(node.getAttribute("aria-labelledby") ?? "")?.textContent === name,
  )!;
const focusIsIn = (name: string) => surface(name).contains(document.activeElement);

function mount(slots: Slots = {}, wrap: (node: ReactElement) => ReactElement = (node) => node) {
  const view = render(wrap(<Harness {...slots} />));
  let current = slots;
  return async (next: Slots) => {
    current = { ...current, ...next };
    act(() => view.rerender(wrap(<Harness {...current} />)));
  };
}

describe.each([true, false])("Drawer (react) close edge, modal=%s", (modal) => {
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

describe("non-modal Drawer (react) with focus on the page", () => {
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

describe.each(pairs)("%s replaced by %s (react)", (firstKind, secondKind) => {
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

describe("replacement chains and stacks (react)", () => {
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
    expect(document.activeElement).toBe(button("B field"));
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

  it("carries it under StrictMode", async () => {
    const update = mount({}, (node) => <StrictMode>{node}</StrictMode>);
    button("Trigger").focus();
    await update({ a: { kind: "Drawer" } });
    await settle();
    await update({ a: null, b: { kind: "Dialog" } });
    await settle();
    await update({ b: null, c: { kind: "Drawer" } });
    await settle();
    await update({ c: null });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("resolves a removed target to its successor after a swap", async () => {
    const update = await openA();
    const trigger = button("Trigger");
    setFocusSuccessor(trigger, () => button("Elsewhere"));
    const parent = trigger.parentElement!;
    const next = trigger.nextSibling;
    trigger.remove();
    await update({ a: null, b: { kind: "Dialog" } });
    await settle();
    await update({ b: null });
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
    parent.insertBefore(trigger, next);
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
