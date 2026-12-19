import { fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Menubar } from "../src/Menubar";
import type { MenubarItem } from "../src/types";

const items: MenubarItem[] = [
  {
    value: "file",
    label: "File",
    items: [
      { value: "new", label: "New" },
      { value: "open", label: "Open" },
    ],
  },
];

describe("Menubar (react) dismissOnOutsideInteract", () => {
  const triggerOf = (container: HTMLElement) =>
    container.querySelector(".poodle-menubar__trigger") as HTMLButtonElement;

  // The open menu is portalled to the theme root via the anchored surface, so
  // it is not reachable from the render container.
  const overlayOf = () => document.querySelector(".poodle-menubar__overlay") as HTMLElement;

  it("dismisses the open menu on outside mousedown by default", async () => {
    const { container } = render(<Menubar items={items} />);
    await fireEvent.click(triggerOf(container));
    expect(overlayOf()).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    expect(overlayOf()).toBeNull();
  });

  it("keeps the menu open on outside mousedown when dismissOnOutsideInteract=false", async () => {
    const { container } = render(<Menubar items={items} dismissOnOutsideInteract={false} />);
    await fireEvent.click(triggerOf(container));
    expect(overlayOf()).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    expect(overlayOf()).not.toBeNull();
  });
});

describe("Menubar (react) menu focus", () => {
  const menus: MenubarItem[] = [
    ...items,
    {
      value: "edit",
      label: "Edit",
      items: [
        { value: "undo", label: "Undo", disabled: true },
        { value: "redo", label: "Redo" },
      ],
    },
  ];
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find((node) => node.textContent === label)!;
  const focused = () => document.activeElement?.textContent;
  const openMenus = () => document.querySelectorAll('[role="menu"]').length;

  it.each(["Enter", " ", "ArrowDown"])("focuses the first item when %j opens a menu", (key) => {
    render(<Menubar items={menus} />);
    fireEvent.keyDown(button("File"), { key });
    expect(focused()).toBe("New");
  });

  it("focuses the first item when a click opens a menu, and again on reopen", () => {
    render(<Menubar items={menus} />);
    fireEvent.click(button("File"));
    expect(focused()).toBe("New");

    fireEvent.click(button("File"));
    expect(openMenus()).toBe(0);
    button("File").focus();
    fireEvent.click(button("File"));
    expect(focused()).toBe("New");
  });

  it("focuses the first item when mounted with defaultValue", () => {
    render(<Menubar items={menus} defaultValue="file" />);
    expect(focused()).toBe("New");
  });

  it("focuses the first item when mounted with value, and follows the host", () => {
    const view = render(<Menubar items={menus} value="file" />);
    expect(focused()).toBe("New");
    view.rerender(<Menubar items={menus} value="edit" />);
    expect(focused()).toBe("Redo");
  });

  it("focuses the first enabled item when moving between open menus", () => {
    render(<Menubar items={menus} />);
    fireEvent.click(button("File"));
    fireEvent.mouseEnter(button("Edit"));
    expect(focused()).toBe("Redo");
    fireEvent.keyDown(button("Redo"), { key: "ArrowLeft" });
    expect(focused()).toBe("New");
    fireEvent.keyDown(button("New"), { key: "ArrowRight" });
    expect(focused()).toBe("Redo");
    // The highlight starts on the focused item, so the arrows move from it.
    fireEvent.keyDown(button("Redo"), { key: "ArrowDown" });
    expect(focused()).toBe("Redo");
  });

  it("leaves focus alone when the host passes an equal items array", () => {
    const view = render(<Menubar items={menus} defaultValue="file" />);
    button("Open").focus();
    view.rerender(<Menubar items={[...menus]} defaultValue="file" />);
    expect(focused()).toBe("Open");
  });

  it("focuses the first item when items arrive for an open menu", () => {
    const view = render(<Menubar items={[{ value: "file", label: "File", items: [] }]} defaultValue="file" />);
    view.rerender(<Menubar items={menus} defaultValue="file" />);
    expect(focused()).toBe("New");
  });

  it("returns focus to the trigger on Escape", async () => {
    render(<Menubar items={menus} defaultValue="file" />);
    fireEvent.keyDown(button("New"), { key: "Escape" });
    expect(openMenus()).toBe(0);
    await waitFor(() => expect(document.activeElement).toBe(button("File")));
  });
});

it("closes when a controlled value returns to null", async () => {
  const view = render(<Menubar items={items} value={null} />);
  await fireEvent.click(view.getByRole("menuitem", { name: "File" }));
  view.rerender(<Menubar items={items} value="file" />);
  view.rerender(<Menubar items={items} value={null} />);
  expect(document.querySelector(".poodle-menubar__overlay")).toBeNull();
});

it("navigates enabled ends and keeps focus when switching to an all-disabled menu", () => {
  const menus: MenubarItem[] = [
    { value: "file", label: "File", items: [{ value: "a", label: "A", disabled: true }, { value: "b", label: "B" }, { value: "c", label: "C" }, { value: "d", label: "D", disabled: true }] },
    { value: "edit", label: "Edit", items: [{ value: "x", label: "X", disabled: true }] },
  ];
  const view = render(<Menubar items={menus} />);
  fireEvent.click(view.getByText("File"));
  expect(document.activeElement?.textContent).toBe("B");
  fireEvent.keyDown(document.activeElement!, { key: "End" });
  expect(document.activeElement?.textContent).toBe("C");
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  expect(document.activeElement?.textContent).toBe("B");
  fireEvent.mouseEnter(view.getByText("Edit"));
  expect(document.activeElement?.textContent).toBe("Edit");
});

it("clears a default value when mounted controlled", () => {
  const view = render(<Menubar items={items} value="file" defaultValue="file" />);
  view.rerender(<Menubar items={items} value={null} defaultValue="file" />);
  expect(document.querySelector('[role="menu"]')).toBeNull();
});
