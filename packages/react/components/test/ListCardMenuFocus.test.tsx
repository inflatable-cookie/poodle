import { act, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AlertDialog, ListCard, type MenuItem } from "../src";

const defaultItems: MenuItem[] = [
  { value: "rename", label: "Rename" },
  { value: "delete", label: "Delete" },
];

interface HarnessProps {
  title?: string;
  interactive?: boolean;
  href?: string | null;
  contextMenuTrigger?: "context" | "leading";
  contextMenuItems?: MenuItem[] | null;
  contextMenuAriaLabel?: string | null;
  withLeading?: boolean;
  withActionChild?: boolean;
  showActionChild?: boolean;
  confirm?: boolean;
  onContextAction?: (value: string) => void;
}

function Harness({
  title = "Media clip",
  interactive = false,
  href = null,
  contextMenuTrigger = "leading",
  contextMenuItems = defaultItems,
  contextMenuAriaLabel = "Clip actions",
  withLeading = true,
  withActionChild = false,
  showActionChild = true,
  confirm = false,
  onContextAction,
}: HarnessProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <AlertDialog open={confirming} title="Delete?" onOpenChange={setConfirming} />
      <button type="button">Elsewhere</button>
      <ListCard
        title={title}
        interactive={interactive}
        href={href}
        contextMenuTrigger={contextMenuTrigger}
        contextMenuItems={contextMenuItems}
        contextMenuAriaLabel={contextMenuAriaLabel}
        onContextAction={(value) => {
          if (confirm && value === "delete") setConfirming(true);
          onContextAction?.(value);
        }}
        leading={withLeading ? <span>M</span> : undefined}
        actions={
          withActionChild && showActionChild ? (
            <button type="button" data-testid="card-action">
              Inspect
            </button>
          ) : undefined
        }
      />
    </>
  );
}

const cardOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".poodle-list-card")!;
const leadingButtonOf = () =>
  document.querySelector<HTMLButtonElement>(".poodle-list-card__leading-button")!;
const menuOf = () =>
  document.querySelector<HTMLElement>(".poodle-list-card__context-menu");
const menuItems = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>(".poodle-list-card__context-item"));
const button = (name: string) => screen.getByRole("button", { name });
/** Outlives every deferred restore, which are zero-delay timers. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe("ListCard (react) leading menu focus and semantics", () => {
  it("exposes aria-haspopup and tracks aria-expanded on the leading button", async () => {
    render(<Harness contextMenuTrigger="leading" />);
    const trigger = leadingButtonOf();
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(menuOf()).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("returns focus to the leading control on Escape", async () => {
    render(<Harness contextMenuTrigger="leading" />);
    const trigger = leadingButtonOf();
    trigger.focus();

    fireEvent.click(trigger);
    await settle();
    expect(document.activeElement).toBe(menuItems()[0]);

    fireEvent.keyDown(menuItems()[0], { key: "Escape" });
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("returns focus to the leading control after choosing an item and ignores held key repeats", async () => {
    const onContextAction = vi.fn();
    render(<Harness contextMenuTrigger="leading" onContextAction={onContextAction} />);
    const trigger = leadingButtonOf();

    fireEvent.click(trigger);
    await settle();
    fireEvent.keyDown(menuItems()[0], { key: "Enter" });
    await settle();

    expect(onContextAction).toHaveBeenCalledWith("rename");
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);

    expect(fireEvent.keyDown(trigger, { key: "Enter", repeat: true })).toBe(false);
    expect(menuOf()).toBeNull();
  });

  it("returns focus to the leading control when toggled closed", async () => {
    render(<Harness contextMenuTrigger="leading" />);
    const trigger = leadingButtonOf();

    fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();
    expect(document.activeElement).toBe(menuItems()[0]);

    fireEvent.click(trigger);
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("skips disabled items on open, ArrowDown, ArrowUp, Home, and End", async () => {
    const items: MenuItem[] = [
      { value: "first-disabled", label: "Disabled first", disabled: true },
      { value: "open", label: "Open" },
      { value: "mid-disabled", label: "Disabled mid", disabled: true },
      { value: "rename", label: "Rename" },
      { value: "last-disabled", label: "Disabled last", disabled: true },
    ];
    render(<Harness contextMenuTrigger="leading" contextMenuItems={items} />);

    fireEvent.click(leadingButtonOf());
    await settle();
    const rows = menuItems();
    expect(document.activeElement).toBe(rows[1]);

    fireEvent.keyDown(rows[1], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[3]);

    fireEvent.keyDown(rows[3], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);

    fireEvent.keyDown(rows[1], { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[3]);

    fireEvent.keyDown(rows[3], { key: "Home" });
    expect(document.activeElement).toBe(rows[1]);

    fireEvent.keyDown(rows[1], { key: "End" });
    expect(document.activeElement).toBe(rows[3]);
  });

  it("returns focus to the leading control after cancelling an AlertDialog opened from an item", async () => {
    render(<Harness contextMenuTrigger="leading" confirm />);
    const trigger = leadingButtonOf();

    fireEvent.click(trigger);
    await settle();
    fireEvent.keyDown(menuItems()[0], { key: "ArrowDown" });
    fireEvent.keyDown(menuItems()[1], { key: "Enter" });
    await settle();

    expect(menuOf()).toBeNull();
    expect(screen.getByRole("alertdialog").contains(document.activeElement)).toBe(true);

    fireEvent.click(button("Cancel"));
    await settle();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("leaves focus where onContextAction placed it", async () => {
    render(
      <Harness
        contextMenuTrigger="leading"
        onContextAction={() => button("Elsewhere").focus()}
      />,
    );

    fireEvent.click(leadingButtonOf());
    await settle();
    fireEvent.click(menuItems()[0]);
    await settle();

    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("leaves focus on another pressed control and restores on empty-space press", async () => {
    render(<Harness contextMenuTrigger="leading" />);
    const trigger = leadingButtonOf();
    const elsewhere = button("Elsewhere");

    fireEvent.click(trigger);
    await settle();
    fireEvent.mouseDown(elsewhere);
    elsewhere.focus();
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(elsewhere);

    fireEvent.click(trigger);
    await settle();
    fireEvent.mouseDown(document.body);
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("ListCard (react) context trigger focus return", () => {
  it("returns focus to an interactive card root on right-click and keyboard close", async () => {
    const { container } = render(<Harness contextMenuTrigger="context" interactive />);
    const card = cardOf(container);
    card.focus();

    fireEvent.contextMenu(card);
    await settle();
    expect(menuOf()).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(card);

    fireEvent.keyDown(card, { key: "ContextMenu" });
    await settle();
    expect(menuOf()).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(card);

    fireEvent.keyDown(card, { key: "F10", shiftKey: true });
    await settle();
    expect(menuOf()).not.toBeNull();
    fireEvent.keyDown(menuItems()[0], { key: "Enter" });
    await settle();
    expect(document.activeElement).toBe(card);
  });

  it("returns focus to a child invoker and falls back to the interactive card root if removed", async () => {
    const view = render(
      <Harness contextMenuTrigger="context" interactive withActionChild showActionChild />,
    );
    const card = cardOf(view.container);
    const child = screen.getByTestId("card-action");
    child.focus();

    fireEvent.keyDown(child, { key: "F10", shiftKey: true });
    await settle();
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(child);

    fireEvent.contextMenu(child);
    await settle();
    view.rerender(
      <Harness contextMenuTrigger="context" interactive withActionChild showActionChild={false} />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(card);
  });

  it("does not make a non-interactive card focusable or steal focus to it", async () => {
    const view = render(
      <Harness contextMenuTrigger="context" interactive={false} withActionChild showActionChild />,
    );
    const card = cardOf(view.container);
    const elsewhere = button("Elsewhere");
    expect(card.tabIndex).toBe(-1);
    expect(card.getAttribute("role")).toBeNull();

    elsewhere.focus();
    fireEvent.contextMenu(card);
    await settle();
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(elsewhere);
    expect(card.tabIndex).toBe(-1);

    const child = screen.getByTestId("card-action");
    child.focus();
    fireEvent.keyDown(child, { key: "ContextMenu" });
    await settle();
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(child);

    fireEvent.contextMenu(child);
    await settle();
    view.rerender(
      <Harness contextMenuTrigger="context" interactive={false} withActionChild showActionChild={false} />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).not.toBe(card);
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves focus on body when right-clicking a non-interactive card with no prior focus", async () => {
    const { container } = render(<Harness contextMenuTrigger="context" interactive={false} />);
    const card = cardOf(container);
    (document.activeElement as HTMLElement | null)?.blur?.();

    fireEvent.contextMenu(card);
    await settle();
    fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(document.body);
    expect(card.tabIndex).toBe(-1);
  });
});

describe("ListCard (react) unmount safety", () => {
  it("does not throw or steal focus when unmounted while open", async () => {
    const view = render(<Harness contextMenuTrigger="leading" />);
    const trigger = leadingButtonOf();
    const focus = vi.spyOn(trigger, "focus");

    fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();

    fireEvent.mouseDown(document.body);
    view.unmount();
    await settle();
    expect(focus).not.toHaveBeenCalled();
  });

  it("does not throw or steal focus when the menu unmounts because items become empty", async () => {
    const view = render(<Harness contextMenuTrigger="leading" />);
    const trigger = leadingButtonOf();

    fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();

    view.rerender(<Harness contextMenuTrigger="leading" contextMenuItems={[]} />);
    await settle();
    expect(menuOf()).toBeNull();
  });
});
