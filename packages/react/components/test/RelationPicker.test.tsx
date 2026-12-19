import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RelationPicker } from "../src/RelationPicker";
import type { DrillDownConfig, DrillDownItem, DrillDownLevel, PickerItem } from "../src/types";

const items: PickerItem[] = [
  { id: "btn", label: "Button", description: "Primary control" },
  { id: "card", label: "Card", meta: "Container" },
  { id: "locked", label: "Locked", disabled: true },
];

const groupLevel: DrillDownLevel = {
  key: "group",
  label: "Group",
  items: [{ id: "g1", label: "Group One" }],
};

function pickerState(container: HTMLElement): string | null | undefined {
  return container.querySelector(".poodle-picker-shell")?.getAttribute("data-state");
}

function firstDrillButton(container: HTMLElement): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>(".poodle-drill-list__button")!;
}

// Resolves a pending promise and lets its continuation run inside act.
async function settle(resolve: () => void): Promise<void> {
  await act(async () => {
    resolve();
    await new Promise((done) => setTimeout(done, 0));
  });
}

describe("RelationPicker (react)", () => {
  it("renders the candidate list with the available-candidates label", () => {
    const { container } = render(<RelationPicker title="Select components" items={items} />);
    const list = container.querySelector(
      '.poodle-relation-picker__list[aria-label="Available candidates"]',
    );
    expect(list).not.toBeNull();
    expect(container.querySelectorAll(".poodle-relation-picker__item").length).toBe(3);
  });

  it("toggles selection in multiple mode and reports the ids", () => {
    const onSelectionChange = vi.fn();
    const { container } = render(<RelationPicker items={items} onSelectionChange={onSelectionChange} />);
    const firstButton = container.querySelector(
      ".poodle-relation-picker__item-button",
    ) as HTMLButtonElement;
    fireEvent.click(firstButton);
    expect(onSelectionChange).toHaveBeenCalledWith(["btn"]);

    fireEvent.click(firstButton);
    expect(onSelectionChange).toHaveBeenCalledWith([]);
  });

  it("selects exactly one item in single mode", () => {
    const onSelectionChange = vi.fn();
    const { container } = render(
      <RelationPicker items={items} selectionMode="single" onSelectionChange={onSelectionChange} />,
    );
    const buttons = [...container.querySelectorAll(".poodle-relation-picker__item-button")];
    fireEvent.click(buttons[0]);
    expect(onSelectionChange).toHaveBeenCalledWith(["btn"]);
    fireEvent.click(buttons[1]);
    expect(onSelectionChange).toHaveBeenCalledWith(["card"]);
  });

  it("never toggles a disabled candidate", () => {
    const onSelectionChange = vi.fn();
    const { container } = render(<RelationPicker items={items} onSelectionChange={onSelectionChange} />);
    const disabledRow = [...container.querySelectorAll(".poodle-relation-picker__item")].find(
      (row) => row.getAttribute("data-disabled") === "true",
    ) as HTMLElement;
    expect(disabledRow).not.toBeNull();
    fireEvent.click(disabledRow.querySelector("button") as HTMLButtonElement);
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("marks selected rows with data-selected and reports the confirm ids", () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <RelationPicker items={items} selectedIds={["card"]} onConfirm={onConfirm} />,
    );
    const rows = [...container.querySelectorAll(".poodle-relation-picker__item")];
    expect(rows[1].getAttribute("data-selected")).toBe("true");

    const confirm = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Confirm selection"),
    ) as HTMLButtonElement;
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith(["card"]);
  });

  it("reports the cancel action", () => {
    const onCancel = vi.fn();
    const { container } = render(<RelationPicker items={items} onCancel={onCancel} />);
    const cancel = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Cancel"),
    ) as HTMLButtonElement;
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("reports query changes from the search field", () => {
    const onQueryChange = vi.fn();
    const { container } = render(<RelationPicker items={items} onQueryChange={onQueryChange} />);
    const search = container.querySelector("#relation-picker-search") as HTMLInputElement;
    fireEvent.input(search, { target: { value: "card" } });
    expect(onQueryChange).toHaveBeenCalledWith("card");
  });

  it("shows the selection summary only when something is selected", () => {
    const none = render(<RelationPicker items={items} />);
    expect(none.container.querySelector(".poodle-selection-summary")).toBeNull();

    const selected = render(<RelationPicker items={items} selectedIds={["btn"]} />);
    expect(selected.container.querySelector(".poodle-selection-summary")).not.toBeNull();
  });

  it("drills into the first level and advances through drill selection", async () => {
    const drillDown: DrillDownConfig = {
      levels: [
        {
          key: "category",
          label: "Category",
          items: [
            { id: "cat-a", label: "Category A", count: 3 },
            { id: "cat-b", label: "Category B", count: 1 },
          ],
        },
      ],
      finalItems: (query) =>
        Promise.resolve(
          items.filter((item) =>
            query ? item.label.toLowerCase().includes(query.toLowerCase()) : true,
          ),
        ),
    };
    const onDrillContext = vi.fn();
    const { container } = render(
      <RelationPicker items={items} drillDown={drillDown} onDrillContext={onDrillContext} />,
    );

    expect(container.querySelector(".poodle-drill-level-label")?.textContent).toContain("Category");
    const drillButtons = [...container.querySelectorAll(".poodle-drill-list__button")];
    expect(drillButtons.length).toBe(2);

    fireEvent.click(drillButtons[0]);
    // drillSelect advances depth synchronously; the finalItems promise resolves
    // in a microtask, so flush it inside act.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(onDrillContext).toHaveBeenCalledWith({ category: "cat-a" });

    // Post-drill: breadcrumbs with the chosen level and the final candidate list.
    expect(container.querySelector(".poodle-drill-breadcrumbs")).not.toBeNull();
    expect(container.querySelector(".poodle-relation-picker__list")).not.toBeNull();
  });

  it("clears drill loading when navigating back from a pending async level", async () => {
    let resolveLevel!: (result: DrillDownItem[]) => void;
    const drillDown: DrillDownConfig = {
      levels: [
        groupLevel,
        { key: "item", label: "Item", items: () => new Promise((resolve) => (resolveLevel = resolve)) },
      ],
    };
    const { container } = render(<RelationPicker items={items} drillDown={drillDown} />);
    fireEvent.click(firstDrillButton(container));
    expect(pickerState(container)).toBe("loading");

    fireEvent.click(container.querySelector(".poodle-drill-breadcrumbs__item") as HTMLButtonElement);
    expect(pickerState(container)).toBe("ready");
    expect(container.textContent).toContain("Group One");

    await settle(() => resolveLevel([{ id: "late", label: "Late Item" }]));
    expect(container.textContent).toContain("Group One");
    expect(container.textContent).not.toContain("Late Item");
  });

  it("clears drill loading when a pending async level is replaced by static items", async () => {
    let resolveLevel!: (result: DrillDownItem[]) => void;
    const asyncDrillDown: DrillDownConfig = {
      levels: [
        groupLevel,
        { key: "item", label: "Item", items: () => new Promise((resolve) => (resolveLevel = resolve)) },
      ],
    };
    const staticDrillDown: DrillDownConfig = {
      levels: [groupLevel, { key: "item", label: "Item", items: [{ id: "i1", label: "Item One" }] }],
    };
    const { container, rerender } = render(<RelationPicker items={items} drillDown={asyncDrillDown} />);
    fireEvent.click(firstDrillButton(container));
    expect(pickerState(container)).toBe("loading");

    rerender(<RelationPicker items={items} drillDown={staticDrillDown} />);
    expect(pickerState(container)).toBe("ready");
    expect(container.textContent).toContain("Item One");

    await settle(() => resolveLevel([{ id: "late", label: "Late Item" }]));
    expect(container.textContent).toContain("Item One");
    expect(container.textContent).not.toContain("Late Item");
  });

  it("clears drill loading when the pending level is left with no current level", () => {
    const drillDown: DrillDownConfig = {
      levels: [groupLevel, { key: "item", label: "Item", items: () => new Promise(() => {}) }],
    };
    const { container, rerender } = render(<RelationPicker items={items} drillDown={drillDown} />);
    fireEvent.click(firstDrillButton(container));
    expect(pickerState(container)).toBe("loading");

    // The pending level disappears, leaving depth past the last level.
    rerender(<RelationPicker items={items} drillDown={{ levels: [groupLevel] }} />);
    expect(pickerState(container)).toBe("ready");

    // Going back to a static level must not inherit the stale loading flag.
    fireEvent.click(container.querySelector('button[aria-label="Go back"]') as HTMLButtonElement);
    expect(pickerState(container)).toBe("ready");
    expect(container.textContent).toContain("Group One");
  });

  it("clears final loading when finalItems is removed while pending", async () => {
    let resolveFinal!: (result: PickerItem[]) => void;
    const withFinal: DrillDownConfig = {
      levels: [groupLevel],
      finalItems: () => new Promise((resolve) => (resolveFinal = resolve)),
    };
    const { container, rerender } = render(<RelationPicker items={items} drillDown={withFinal} />);
    fireEvent.click(firstDrillButton(container));
    expect(pickerState(container)).toBe("loading");

    rerender(<RelationPicker items={items} drillDown={{ levels: [groupLevel] }} />);
    expect(pickerState(container)).toBe("ready");

    await settle(() => resolveFinal([{ id: "late", label: "Late Candidate" }]));
    expect(container.textContent).not.toContain("Late Candidate");
  });

  it("keeps loading until a newer async drill load settles", async () => {
    const pending: Array<(result: DrillDownItem[]) => void> = [];
    const drillDown: DrillDownConfig = {
      levels: [
        {
          key: "item",
          label: "Item",
          items: () => new Promise((resolve) => pending.push(resolve)),
        },
      ],
    };
    const { container } = render(<RelationPicker items={items} drillDown={drillDown} />);
    expect(pickerState(container)).toBe("loading");

    fireEvent.change(container.querySelector('input[type="search"]') as HTMLInputElement, {
      target: { value: "b" },
    });
    expect(pending).toHaveLength(2);

    await settle(() => pending[0]([{ id: "old", label: "Old Item" }]));
    expect(pickerState(container)).toBe("loading");
    expect(container.textContent).not.toContain("Old Item");

    await settle(() => pending[1]([{ id: "new", label: "New Item" }]));
    expect(pickerState(container)).toBe("ready");
    expect(container.textContent).toContain("New Item");
  });
});