import { act, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AlertDialog, IconButton, Menu, type MenuItem } from "../src";

const items: MenuItem[] = [
  { value: "rename", label: "Rename" },
  { value: "delete", label: "Delete" },
  { value: "move", label: "Move", children: [{ value: "archive", label: "Archive" }] },
];

interface HarnessProps {
  interactive?: boolean;
  open?: boolean | null;
  defaultOpen?: boolean;
  refuseClose?: boolean;
  confirm?: boolean;
  /** Opens the dialog from a later task, as an async `onAction` would. */
  confirmDelay?: number;
  onAction?: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
}

/** `open` is controlled when given: React hosts refuse a close by not applying it. */
function Harness({
  interactive = false,
  open = null,
  defaultOpen,
  refuseClose = false,
  confirm = false,
  confirmDelay = 0,
  onAction,
  onOpenChange,
}: HarnessProps) {
  const [confirming, setConfirming] = useState(false);
  const [closed, setClosed] = useState(false);

  const menuProps = {
    items,
    defaultOpen,
    open: open === null ? null : open && !closed,
    onAction: (value: string) => {
      if (confirm && confirmDelay > 0) setTimeout(() => setConfirming(true), confirmDelay);
      else if (confirm) setConfirming(true);
      onAction?.(value);
    },
    onOpenChange: (next: boolean) => {
      if (!refuseClose) setClosed(!next);
      onOpenChange?.(next);
    },
  };

  return (
    <>
      <AlertDialog open={confirming} title="Delete?" onOpenChange={setConfirming} />
      {interactive ? (
        <Menu
          {...menuProps}
          triggerIsInteractive
          trigger={(state) => (
            <IconButton icon="ellipsis" ariaLabel="Actions" expanded={state.expanded} hasPopup={state.hasPopup} />
          )}
        />
      ) : (
        <Menu {...menuProps} triggerAriaLabel="Actions" trigger="Actions" />
      )}
      <button type="button">Elsewhere</button>
    </>
  );
}

const row = (value: string) => document.querySelector<HTMLElement>(`[data-value="${value}"]`)!;
const menu = () => document.querySelector('[role="menu"]');
const button = (name: string) => screen.getByRole("button", { name });
/** Outlives every deferred restore, which are zero-delay timers. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe.each([
  { mode: "default", interactive: false },
  { mode: "interactive", interactive: true },
])("Menu (react) focus return, $mode trigger", ({ interactive }) => {
  async function openMenu(): Promise<void> {
    await fireEvent.click(button("Actions"));
    await settle();
    expect(document.activeElement).toBe(row("rename"));
  }

  it.each([
    { prop: "open", props: { open: true } },
    { prop: "defaultOpen", props: { defaultOpen: true } },
  ])("focuses the first item when it mounts with $prop, then returns to the trigger", async ({ props }) => {
    render(<Harness interactive={interactive} {...props} />);
    await settle();
    expect(document.activeElement).toBe(row("rename"));
    await fireEvent.keyDown(row("rename"), { key: "Escape" });
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it("returns to the trigger on Escape", async () => {
    render(<Harness interactive={interactive} />);
    await openMenu();
    await fireEvent.keyDown(row("rename"), { key: "Escape" });
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it("returns to the trigger after an item activates, and ignores the held key's repeats", async () => {
    const onOpenChange = vi.fn();
    render(<Harness interactive={interactive} onOpenChange={onOpenChange} />);
    await openMenu();
    await fireEvent.keyDown(row("rename"), { key: "Enter" });
    await settle();
    expect(document.activeElement).toBe(button("Actions"));
    // `false` means the default was prevented, so a real button would not click.
    expect(await fireEvent.keyDown(button("Actions"), { key: "Enter", repeat: true })).toBe(false);
    expect(menu()).toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it("returns to the trigger when the host closes the menu", async () => {
    const view = render(<Harness interactive={interactive} open={false} />);
    view.rerender(<Harness interactive={interactive} open />);
    await settle();
    expect(document.activeElement).toBe(row("rename"));
    view.rerender(<Harness interactive={interactive} open={false} />);
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it("returns to the root trigger from inside a submenu", async () => {
    render(<Harness interactive={interactive} />);
    await openMenu();
    await fireEvent.keyDown(row("move"), { key: "ArrowRight" });
    await settle();
    expect(document.activeElement).toBe(row("archive"));
    await fireEvent.keyDown(row("archive"), { key: "Enter" });
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it("is the return target of an AlertDialog opened by an action", async () => {
    render(<Harness interactive={interactive} confirm />);
    await openMenu();
    await fireEvent.keyDown(row("delete"), { key: "Enter" });
    await settle();
    expect(screen.getByRole("alertdialog").contains(document.activeElement)).toBe(true);
    await fireEvent.click(button("Cancel"));
    await settle();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it.each([
    { opens: "at once", confirmDelay: 0 },
    { opens: "after async work", confirmDelay: 20 },
  ])("is the AlertDialog's target when it opens $opens and the host closes later still", async ({ confirmDelay }) => {
    const view = render(<Harness interactive={interactive} open={false} />);
    view.rerender(<Harness interactive={interactive} open refuseClose confirm confirmDelay={confirmDelay} />);
    await settle();
    await fireEvent.keyDown(row("delete"), { key: "Enter" });
    const dialog = await screen.findByRole("alertdialog");
    await settle();
    expect(menu()).not.toBeNull();
    view.rerender(<Harness interactive={interactive} open={false} refuseClose confirm confirmDelay={confirmDelay} />);
    await settle();
    expect(menu()).toBeNull();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await fireEvent.click(button("Cancel"));
    await settle();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it("follows the menu when an AlertDialog is cancelled before the host closes it", async () => {
    const view = render(<Harness interactive={interactive} open={false} />);
    view.rerender(<Harness interactive={interactive} open refuseClose confirm />);
    await settle();
    row("delete").focus();
    await fireEvent.keyDown(row("delete"), { key: "Enter" });
    await settle();
    await fireEvent.click(button("Cancel"));
    await settle();
    expect(document.activeElement).toBe(row("delete"));
    view.rerender(<Harness interactive={interactive} open={false} refuseClose confirm />);
    await settle();
    expect(document.activeElement).toBe(button("Actions"));
  });

  it.each(["onAction", "onOpenChange"])("leaves focus where %s put it", async (callback) => {
    render(<Harness interactive={interactive} {...{ [callback]: () => button("Elsewhere").focus() }} />);
    await fireEvent.click(button("Actions"));
    await settle();
    row("rename").focus();
    await fireEvent.click(row("rename"));
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("keeps the menu usable when a controlled host refuses the close", async () => {
    const onOpenChange = vi.fn();
    const view = render(<Harness interactive={interactive} open={false} />);
    view.rerender(<Harness interactive={interactive} open refuseClose onOpenChange={onOpenChange} />);
    await settle();
    for (const key of ["Escape", "Enter"]) {
      await fireEvent.keyDown(row("rename"), { key });
      await settle();
      expect(document.activeElement).toBe(row("rename"));
    }
    expect(onOpenChange.mock.calls).toEqual([[false], [false]]);
    await fireEvent.keyDown(row("rename"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("delete"));
  });

  it("restores after an outside press only if nothing else took focus", async () => {
    render(<Harness interactive={interactive} />);
    await openMenu();
    await fireEvent.mouseDown(document.body);
    await settle();
    expect(document.activeElement).toBe(button("Actions"));

    await openMenu();
    await fireEvent.mouseDown(button("Elsewhere"));
    // The browser focuses the pressed control after mousedown handlers run.
    button("Elsewhere").focus();
    await settle();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("drops a pending restore on reopen and on unmount", async () => {
    const view = render(<Harness interactive={interactive} />);
    await openMenu();
    const focus = vi.spyOn(button("Actions"), "focus");
    await fireEvent.mouseDown(document.body);
    await fireEvent.click(button("Actions"));
    await settle();
    expect(document.activeElement).toBe(row("rename"));

    await fireEvent.mouseDown(document.body);
    view.unmount();
    await settle();
    expect(focus).not.toHaveBeenCalled();
  });

  it("opens once on Arrow Down", async () => {
    const onOpenChange = vi.fn();
    render(<Harness interactive={interactive} onOpenChange={onOpenChange} />);
    await fireEvent.keyDown(button("Actions"), { key: "ArrowDown" });
    await settle();
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(document.activeElement).toBe(row("rename"));
  });
});

describe("Menu (react) trigger semantics", () => {
  const wrapper = () => document.querySelector<HTMLElement>(".poodle-menu__trigger")!;

  it.each(["Enter", " "])("the default wrapper is the button and opens on %j", async (key) => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    expect(button("Actions")).toBe(wrapper());
    expect(wrapper().tabIndex).toBe(0);
    expect(wrapper().getAttribute("aria-expanded")).toBe("false");
    await fireEvent.keyDown(wrapper(), { key });
    await settle();
    expect(wrapper().getAttribute("aria-expanded")).toBe("true");
    expect(onOpenChange.mock.calls).toEqual([[true]]);
  });

  it("an interactive trigger is the only control and carries the disclosure state", async () => {
    render(<Harness interactive />);
    for (const attribute of ["role", "tabindex", "aria-expanded", "aria-haspopup", "aria-label"]) {
      expect(wrapper().hasAttribute(attribute)).toBe(false);
    }
    const control = button("Actions");
    expect(control.tagName).toBe("BUTTON");
    expect(wrapper().querySelectorAll("button, [tabindex]")).toHaveLength(1);
    expect(control.getAttribute("aria-haspopup")).toBe("menu");
    expect(control.getAttribute("aria-expanded")).toBe("false");
    await fireEvent.click(control);
    expect(control.getAttribute("aria-expanded")).toBe("true");
    // Enter and Space reach an interactive trigger as the control's own click,
    // so the wrapper must leave them alone or the menu would toggle twice.
    await fireEvent.keyDown(control, { key: "Escape" });
    expect(await fireEvent.keyDown(control, { key: "Enter" })).toBe(true);
    expect(menu()).toBeNull();
  });
});
