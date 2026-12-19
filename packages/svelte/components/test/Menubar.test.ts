import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";

import Menubar from "../src/Menubar.svelte";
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

describe("Menubar (svelte) dismissOnOutsideInteract", () => {
  const triggerOf = (container: HTMLElement) =>
    container.querySelector(".poodle-menubar__trigger") as HTMLButtonElement;

  // The open menu is portalled to the theme root via the anchored action, so
  // it is not reachable from the render container.
  const overlayOf = () => document.querySelector(".poodle-menubar__overlay") as HTMLElement;

  it("dismisses the open menu on outside mousedown by default", async () => {
    const { container } = render(Menubar, { props: { items } });
    await fireEvent.click(triggerOf(container));
    expect(overlayOf()).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    expect(overlayOf()).toBeNull();
  });

  it("keeps the menu open on outside mousedown when dismissOnOutsideInteract=false", async () => {
    const { container } = render(Menubar, {
      props: { items, dismissOnOutsideInteract: false },
    });
    await fireEvent.click(triggerOf(container));
    expect(overlayOf()).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    expect(overlayOf()).not.toBeNull();
  });
});

it("closes when a controlled value returns to null", async () => {
  const view = render(Menubar, { props: { items, value: null } });
  await fireEvent.click(view.getByText("File"));
  await view.rerender({ value: "file" });
  await view.rerender({ value: null });
  expect(document.querySelector('[role="menu"]')).toBeNull();
});

it("focuses enabled ends and the trigger of an all-disabled menu", async () => {
  const menus: MenubarItem[] = [
    { value: "file", label: "File", items: [{ value: "a", label: "A", disabled: true }, { value: "b", label: "B" }, { value: "c", label: "C" }, { value: "d", label: "D", disabled: true }] },
    { value: "edit", label: "Edit", items: [{ value: "x", label: "X", disabled: true }] },
  ];
  const view = render(Menubar, { props: { items: menus } });
  await fireEvent.click(view.getByText("File"));
  expect(document.activeElement?.textContent?.trim()).toBe("B");
  await fireEvent.keyDown(document.activeElement!, { key: "End" });
  expect(document.activeElement?.textContent?.trim()).toBe("C");
  await fireEvent.keyDown(document.activeElement!, { key: "Home" });
  expect(document.activeElement?.textContent?.trim()).toBe("B");
  await fireEvent.mouseEnter(view.getByText("Edit"));
  expect(document.activeElement?.textContent?.trim()).toBe("Edit");
});

it("clears a default value when mounted controlled", async () => {
  const view = render(Menubar, { props: { items, value: "file", defaultValue: "file" } });
  await view.rerender({ value: null });
  expect(document.querySelector('[role="menu"]')).toBeNull();
});
