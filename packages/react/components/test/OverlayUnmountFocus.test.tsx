import { StrictMode, type ReactElement } from "react";
import { setFocusSuccessor } from "@inflatable-cookie/poodle-core/internal";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AlertDialog, Dialog, Drawer } from "../src";

interface HarnessProps {
  kind?: "Dialog" | "AlertDialog" | "Drawer";
  shown?: boolean;
  open?: boolean;
  modal?: boolean;
  /** A second overlay, mounted independently of the first. */
  second?: "Dialog" | "Drawer" | null;
  secondInitialFocus?: "auto" | "none";
}

function Harness({
  kind = "Dialog",
  shown = false,
  open = true,
  modal = true,
  second = null,
  secondInitialFocus = "auto",
}: HarnessProps) {
  return (
    <>
      <button type="button">Trigger</button>
      <button type="button">Elsewhere</button>
      {!shown ? null : kind === "Dialog" ? (
        <Dialog open={open} title="First">
          <button type="button">Inside</button>
        </Dialog>
      ) : kind === "AlertDialog" ? (
        <AlertDialog open={open} title="First" />
      ) : (
        <Drawer open={open} modal={modal} title="First">
          <button type="button">Inside</button>
        </Drawer>
      )}
      {second === "Dialog" ? (
        <Dialog open title="Second" initialFocus={secondInitialFocus}>
          <button type="button">Second inside</button>
        </Dialog>
      ) : second === "Drawer" ? (
        <Drawer open title="Second">
          <button type="button">Second inside</button>
        </Drawer>
      ) : null}
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
/** Outlives every deferred restore, which are zero-delay timers. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

function mount(props: HarnessProps, wrap: (node: ReactElement) => ReactElement = (node) => node) {
  const view = render(wrap(<Harness {...props} />));
  let current = props;
  return (next: HarnessProps) => {
    current = { ...current, ...next };
    act(() => view.rerender(wrap(<Harness {...current} />)));
  };
}

describe.each(["Dialog", "AlertDialog", "Drawer"] as const)("%s (react) focus return on unmount", (kind) => {
  async function openFromTrigger(wrap?: (node: ReactElement) => ReactElement) {
    const update = mount({ kind }, wrap);
    button("Trigger").focus();
    update({ shown: true });
    await settle();
    expect(document.activeElement).not.toBe(button("Trigger"));
    expect(document.activeElement).not.toBe(document.body);
    return update;
  }

  it("returns focus when unmounted while open, one macrotask later", async () => {
    const update = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    update({ shown: false });
    expect(focus).not.toHaveBeenCalled();
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("keeps its target through StrictMode's doubled effects", async () => {
    const wrap = (node: ReactElement) => <StrictMode>{node}</StrictMode>;
    const view = render(wrap(<Harness kind={kind} />));
    button("Trigger").focus();
    view.rerender(wrap(<Harness kind={kind} shown />));
    await settle();
    expect(document.activeElement).not.toBe(button("Trigger"));
    expect(document.activeElement).not.toBe(document.body);
    view.rerender(wrap(<Harness kind={kind} />));
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("leaves focus where the application put it during unmount", async () => {
    const update = await openFromTrigger();
    update({ shown: false });
    button("Elsewhere").focus();
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("restores once when a close is followed at once by unmount", async () => {
    const update = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    update({ open: false });
    update({ shown: false });
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("restores once when closed and unmounted in the same update", async () => {
    const update = await openFromTrigger();
    const focus = vi.spyOn(button("Trigger"), "focus");
    update({ open: false, shown: false });
    await settle();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Trigger"));
  });

  it("does nothing when the target left the document without a successor", async () => {
    const update = await openFromTrigger();
    const trigger = button("Trigger");
    const parent = trigger.parentElement!;
    const next = trigger.nextSibling;
    trigger.remove();
    update({ shown: false });
    await settle();
    expect(document.activeElement).toBe(document.body);
    parent.insertBefore(trigger, next);
  });

  it("returns to the successor of a removed target", async () => {
    const update = await openFromTrigger();
    const trigger = button("Trigger");
    const parent = trigger.parentElement!;
    const next = trigger.nextSibling;
    setFocusSuccessor(trigger, () => button("Elsewhere"));
    trigger.remove();
    update({ shown: false });
    await settle();
    expect(document.activeElement).toBe(button("Elsewhere"));
    parent.insertBefore(trigger, next);
  });

  it.each([
    { second: "Dialog", secondInitialFocus: "auto" },
    { second: "Dialog", secondInitialFocus: "none" },
    { second: "Drawer", secondInitialFocus: "auto" },
  ] as const)(
    "does not reach behind a $second ($secondInitialFocus) that replaces it",
    async (next) => {
      const update = await openFromTrigger();
      const focus = vi.spyOn(button("Trigger"), "focus");
      update({ shown: false, ...next });
      await settle();
      await settle();
      expect(focus).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(button("Trigger"));
      if (next.secondInitialFocus === "auto") {
        expect(document.activeElement).toBe(button("Second inside"));
      }
    },
  );

  it("returns into the dialog underneath when the top one is unmounted", async () => {
    const update = mount({ kind, second: "Dialog" });
    await settle();
    expect(document.activeElement).toBe(button("Second inside"));
    update({ shown: true });
    await settle();
    expect(document.activeElement).not.toBe(button("Second inside"));
    update({ shown: false });
    await settle();
    expect(document.activeElement).toBe(button("Second inside"));
  });
});

describe.each(["Dialog", "AlertDialog"] as const)("%s (react) reopened before its restore", (kind) => {
  it("cancels the queued restore", async () => {
    const update = mount({ kind });
    button("Trigger").focus();
    update({ shown: true });
    await settle();
    const focus = vi.spyOn(button("Trigger"), "focus");
    update({ open: false });
    update({ open: true });
    await settle();
    expect(focus).not.toHaveBeenCalled();
    expect(screen.getByRole(kind === "Dialog" ? "dialog" : "alertdialog").contains(document.activeElement)).toBe(true);
  });
});

describe("Dialog (react) replaced on the close edge", () => {
  it("does not pull focus behind a dialog opened as it closes", async () => {
    const update = mount({ kind: "Dialog" });
    button("Trigger").focus();
    update({ shown: true });
    await settle();
    const focus = vi.spyOn(button("Trigger"), "focus");
    update({ open: false, second: "Dialog", secondInitialFocus: "none" });
    await settle();
    expect(focus).not.toHaveBeenCalled();
  });
});

describe("non-modal Drawer (react)", () => {
  it("returns focus when unmounted while open", async () => {
    const update = mount({ kind: "Drawer", modal: false });
    button("Trigger").focus();
    update({ shown: true });
    await settle();
    update({ shown: false });
    await settle();
    expect(document.activeElement).toBe(button("Trigger"));
  });
});
