import { setFocusSuccessor } from "@inflatable-cookie/poodle-core/internal";
import { render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Harness from "./OverlayUnmountFocusHarness.svelte";

const button = (name: string) => screen.getByRole("button", { name });
/** Outlives every deferred restore, which are zero-delay timers. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe.each(["Dialog", "AlertDialog", "Drawer"] as const)("%s (svelte) focus return on unmount", (kind) => {
  async function openFromTrigger(extra: Record<string, unknown> = {}) {
    const view = render(Harness, { props: { kind, ...extra } });
    button("Trigger").focus();
    await view.rerender({ shown: true });
    await settle();
    expect(document.activeElement).not.toBe(button("Trigger"));
    expect(document.activeElement).not.toBe(document.body);
    return view;
  }

  it("returns focus when unmounted while open, one macrotask later", async () => {
    const view = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await view.rerender({ shown: false });
    expect(focus).not.toHaveBeenCalled();
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("leaves focus where the application put it during unmount", async () => {
    const view = await openFromTrigger();
    await view.rerender({ shown: false });
    button("Elsewhere").focus();
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("restores once when a close is followed at once by unmount", async () => {
    const view = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await view.rerender({ open: false });
    await view.rerender({ shown: false });
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("restores once when closed and unmounted in the same update", async () => {
    const view = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await view.rerender({ open: false, shown: false });
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("does nothing when the target left the document without a successor", async () => {
    const view = await openFromTrigger();
    const trigger = button("Trigger");
    trigger.remove();
    await view.rerender({ shown: false });
    await settle();
    expect(document.activeElement).toBe(document.body);
  });

  it("returns to the successor of a removed target", async () => {
    const view = await openFromTrigger();
    const trigger = button("Trigger");
    setFocusSuccessor(trigger, () => button("Elsewhere"));
    trigger.remove();
    await view.rerender({ shown: false });
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it.each([
    { second: "Dialog", secondInitialFocus: "auto" },
    { second: "Dialog", secondInitialFocus: "none" },
    { second: "Drawer", secondInitialFocus: "auto" },
  ] as const)(
    "does not reach behind a $second ($secondInitialFocus) that replaces it",
    async (next) => {
      const view = await openFromTrigger();
      const focus = vi.spyOn(button("Trigger"), "focus");
      await view.rerender({ shown: false, ...next });
      await settle();
      await settle();
      expect(focus).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(button("Trigger"));
      if (next.secondInitialFocus === "auto") {
        const surface = button("Second inside").closest('[role="dialog"]')!;
        expect(surface.contains(document.activeElement)).toBe(true);
      }
    },
  );

  it("returns into the dialog underneath when the top one is unmounted", async () => {
    const view = render(Harness, { props: { kind, second: "Dialog" } });
    await settle();
    expect(document.activeElement).toBe(button("Second inside"));
    await view.rerender({ shown: true });
    await settle();
    expect(document.activeElement).not.toBe(button("Second inside"));
    await view.rerender({ shown: false });
    await settle();
    expect(document.activeElement).toBe(button("Second inside"));
  });
});

describe.each(["Dialog", "AlertDialog"] as const)("%s (svelte) reopened before its restore", (kind) => {
  it("cancels the queued restore", async () => {
    const view = render(Harness, { props: { kind } });
    button("Trigger").focus();
    await view.rerender({ shown: true });
    await settle();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await view.rerender({ open: false });
    await view.rerender({ open: true });
    await settle();
    expect(focus).not.toHaveBeenCalled();
    const surface = screen.getByRole(kind === "Dialog" ? "dialog" : "alertdialog");
    expect(surface.contains(document.activeElement)).toBe(true);
  });
});

describe("Dialog (svelte) replaced on the close edge", () => {
  it("does not pull focus behind a dialog opened as it closes", async () => {
    const view = render(Harness, { props: { kind: "Dialog" } });
    button("Trigger").focus();
    await view.rerender({ shown: true });
    await settle();
    const focus = vi.spyOn(button("Trigger"), "focus");
    await view.rerender({ open: false, second: "Dialog", secondInitialFocus: "none" });
    await settle();
    expect(focus).not.toHaveBeenCalled();
  });
});

describe("non-modal Drawer (svelte)", () => {
  it("returns focus when unmounted while open", async () => {
    const view = render(Harness, { props: { kind: "Drawer", modal: false } });
    button("Trigger").focus();
    await view.rerender({ shown: true });
    await settle();
    await view.rerender({ shown: false });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });
});


it("returns to the original trigger after a self-focusing replacement closes", async () => {
  const view = render(Harness, { props: { kind: "Dialog" } });
  button("Trigger").focus();
  await view.rerender({ shown: true });
  await settle();
  await view.rerender({ shown: false, second: "Dialog", selfFocus: true });
  await settle();
  expect(document.activeElement).toBe(screen.getByLabelText("target"));
  await view.rerender({ second: null });
  await settle();
  expect(document.activeElement).toBe(button("Trigger"));
});


it("returns to the trigger after a self-focusing drawer closes", async () => {
  const view = render(Harness, { props: { kind: "Drawer", selfFocus: true } });
  button("Trigger").focus();
  await view.rerender({ shown: true });
  await settle();
  expect(document.activeElement).toBe(screen.getByLabelText("target"));
  await view.rerender({ shown: false });
  await settle();
  expect(document.activeElement).toBe(button("Trigger"));
});
