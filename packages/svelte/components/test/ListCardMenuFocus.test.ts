import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Harness from "./ListCardMenuFocusHarness.svelte";
import type { MenuItem } from "../src/types";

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
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("ListCard (svelte) leading menu focus and semantics", () => {
  it("exposes aria-haspopup and tracks aria-expanded on the leading button", async () => {
    render(Harness, { props: { contextMenuTrigger: "leading" } });
    const trigger = leadingButtonOf();
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(menuOf()).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("returns focus to the leading control on Escape", async () => {
    render(Harness, { props: { contextMenuTrigger: "leading" } });
    const trigger = leadingButtonOf();
    trigger.focus();

    await fireEvent.click(trigger);
    await settle();
    expect(document.activeElement).toBe(menuItems()[0]);

    await fireEvent.keyDown(menuItems()[0], { key: "Escape" });
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("returns focus to the leading control after choosing an item and ignores held key repeats", async () => {
    const onContextAction = vi.fn();
    render(Harness, { props: { contextMenuTrigger: "leading", onContextAction } });
    const trigger = leadingButtonOf();

    await fireEvent.click(trigger);
    await settle();
    await fireEvent.keyDown(menuItems()[0], { key: "Enter" });
    await settle();

    expect(onContextAction).toHaveBeenCalledWith("rename");
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);

    expect(await fireEvent.keyDown(trigger, { key: "Enter", repeat: true })).toBe(false);
    expect(menuOf()).toBeNull();
  });

  it("returns focus to the leading control when toggled closed", async () => {
    render(Harness, { props: { contextMenuTrigger: "leading" } });
    const trigger = leadingButtonOf();

    await fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();
    expect(document.activeElement).toBe(menuItems()[0]);

    await fireEvent.click(trigger);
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
    render(Harness, { props: { contextMenuTrigger: "leading", contextMenuItems: items } });

    await fireEvent.click(leadingButtonOf());
    await settle();
    const rows = menuItems();
    expect(document.activeElement).toBe(rows[1]);

    await fireEvent.keyDown(rows[1], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[3]);

    await fireEvent.keyDown(rows[3], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);

    await fireEvent.keyDown(rows[1], { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[3]);

    await fireEvent.keyDown(rows[3], { key: "Home" });
    expect(document.activeElement).toBe(rows[1]);

    await fireEvent.keyDown(rows[1], { key: "End" });
    expect(document.activeElement).toBe(rows[3]);
  });

  it("returns focus to the leading control after cancelling an AlertDialog opened from an item", async () => {
    render(Harness, { props: { contextMenuTrigger: "leading", confirm: true } });
    const trigger = leadingButtonOf();

    await fireEvent.click(trigger);
    await settle();
    await fireEvent.keyDown(menuItems()[0], { key: "ArrowDown" });
    await fireEvent.keyDown(menuItems()[1], { key: "Enter" });
    await settle();

    expect(menuOf()).toBeNull();
    expect(screen.getByRole("alertdialog").contains(document.activeElement)).toBe(true);

    await fireEvent.click(button("Cancel"));
    await settle();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("leaves focus where onContextAction placed it", async () => {
    render(Harness, {
      props: {
        contextMenuTrigger: "leading",
        onContextAction: () => button("Elsewhere").focus(),
      },
    });

    await fireEvent.click(leadingButtonOf());
    await settle();
    await fireEvent.click(menuItems()[0]);
    await settle();

    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(button("Elsewhere"));
  });

  it("leaves focus on another pressed control and restores on empty-space press", async () => {
    render(Harness, { props: { contextMenuTrigger: "leading" } });
    const trigger = leadingButtonOf();
    const elsewhere = button("Elsewhere");

    await fireEvent.click(trigger);
    await settle();
    await fireEvent.mouseDown(elsewhere);
    elsewhere.focus();
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(elsewhere);

    await fireEvent.click(trigger);
    await settle();
    await fireEvent.mouseDown(document.body);
    await settle();
    expect(menuOf()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("ListCard (svelte) context trigger focus return", () => {
  it("returns focus to an interactive card root on right-click and keyboard close", async () => {
    const { container } = render(Harness, {
      props: { contextMenuTrigger: "context", interactive: true },
    });
    const card = cardOf(container);
    card.focus();

    await fireEvent.contextMenu(card);
    await settle();
    expect(menuOf()).not.toBeNull();
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(card);

    await fireEvent.keyDown(card, { key: "ContextMenu" });
    await settle();
    expect(menuOf()).not.toBeNull();
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(card);

    await fireEvent.keyDown(card, { key: "F10", shiftKey: true });
    await settle();
    expect(menuOf()).not.toBeNull();
    await fireEvent.keyDown(menuItems()[0], { key: "Enter" });
    await settle();
    expect(document.activeElement).toBe(card);
  });

  it("returns focus to a child invoker and falls back to the interactive card root if removed", async () => {
    const view = render(Harness, {
      props: {
        contextMenuTrigger: "context",
        interactive: true,
        withActionChild: true,
        showActionChild: true,
      },
    });
    const card = cardOf(view.container);
    const child = screen.getByTestId("card-action");
    child.focus();

    await fireEvent.keyDown(child, { key: "F10", shiftKey: true });
    await settle();
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(child);

    await fireEvent.contextMenu(child);
    await settle();
    await view.rerender({ showActionChild: false });
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(card);
  });

  it("does not make a non-interactive card focusable or steal focus to it", async () => {
    const view = render(Harness, {
      props: {
        contextMenuTrigger: "context",
        interactive: false,
        withActionChild: true,
        showActionChild: true,
      },
    });
    const card = cardOf(view.container);
    const elsewhere = button("Elsewhere");
    expect(card.tabIndex).toBe(-1);
    expect(card.getAttribute("role")).toBeNull();

    elsewhere.focus();
    await fireEvent.contextMenu(card);
    await settle();
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(elsewhere);
    expect(card.tabIndex).toBe(-1);

    const child = screen.getByTestId("card-action");
    child.focus();
    await fireEvent.keyDown(child, { key: "ContextMenu" });
    await settle();
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(child);

    await fireEvent.contextMenu(child);
    await settle();
    await view.rerender({ showActionChild: false });
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).not.toBe(card);
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves focus on body when right-clicking a non-interactive card with no prior focus", async () => {
    const { container } = render(Harness, {
      props: { contextMenuTrigger: "context", interactive: false },
    });
    const card = cardOf(container);
    (document.activeElement as HTMLElement | null)?.blur?.();

    await fireEvent.contextMenu(card);
    await settle();
    await fireEvent.keyDown(document, { key: "Escape" });
    await settle();
    expect(document.activeElement).toBe(document.body);
    expect(card.tabIndex).toBe(-1);
  });
});

describe("ListCard (svelte) unmount safety", () => {
  it("does not throw or steal focus when unmounted while open", async () => {
    const view = render(Harness, { props: { contextMenuTrigger: "leading" } });
    const trigger = leadingButtonOf();
    const focus = vi.spyOn(trigger, "focus");

    await fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    view.unmount();
    await settle();
    expect(focus).not.toHaveBeenCalled();
  });

  it("does not throw or steal focus when the menu unmounts because items become empty", async () => {
    const view = render(Harness, { props: { contextMenuTrigger: "leading" } });
    const trigger = leadingButtonOf();

    await fireEvent.click(trigger);
    await settle();
    expect(menuOf()).not.toBeNull();

    await view.rerender({ contextMenuItems: [] });
    await settle();
    expect(menuOf()).toBeNull();
  });
});
