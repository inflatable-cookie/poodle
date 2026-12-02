import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Calendar } from "../src/Calendar";

function day(container: HTMLElement, label: string): HTMLButtonElement {
  return container.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement;
}

describe("Calendar (react)", () => {
  it("selects a single date and reports the ISO value with selected semantics", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <Calendar defaultValue="2026-03-14" onValueChange={onValueChange} />,
    );

    const selected = day(container, "Mar 15, 2026");
    fireEvent.click(selected);

    expect(onValueChange).toHaveBeenCalledWith("2026-03-15");
    expect(selected.getAttribute("data-selected")).toBe("true");
    expect(selected.closest('[role="gridcell"]')?.getAttribute("aria-selected")).toBe("true");
    expect(day(container, "Mar 14, 2026").getAttribute("data-selected")).toBe("false");
  });

  it("builds a two-click range in range mode and flags in-range days", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <Calendar mode="range" visibleMonth="2026-03-01" onValueChange={onValueChange} />,
    );

    fireEvent.click(day(container, "Mar 20, 2026"));
    expect(onValueChange).toHaveBeenLastCalledWith({ start: "2026-03-20", end: null });

    fireEvent.click(day(container, "Mar 10, 2026"));

    expect(onValueChange).toHaveBeenLastCalledWith({ start: "2026-03-10", end: "2026-03-20" });
    expect(day(container, "Mar 10, 2026").getAttribute("data-range-start")).toBe("true");
    expect(day(container, "Mar 20, 2026").getAttribute("data-range-end")).toBe("true");
    expect(day(container, "Mar 12, 2026").getAttribute("data-in-range")).toBe("true");
    expect(day(container, "Mar 5, 2026").getAttribute("data-in-range")).toBe("false");
  });

  it("moves focus with arrow keys via roving tabindex and selects with Enter", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <Calendar defaultValue="2026-03-14" onValueChange={onValueChange} />,
    );

    const from = day(container, "Mar 14, 2026");
    expect(from.tabIndex).toBe(0);

    fireEvent.keyDown(from, { key: "ArrowRight" });

    const next = day(container, "Mar 15, 2026");
    expect(next.tabIndex).toBe(0);
    expect(from.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(next);

    fireEvent.keyDown(next, { key: "Enter" });
    expect(onValueChange).toHaveBeenCalledWith("2026-03-15");
  });

  it("navigates months with the nav buttons and reports the month", () => {
    const onMonthChange = vi.fn();
    const { container } = render(
      <Calendar defaultValue="2026-03-14" onMonthChange={onMonthChange} />,
    );

    expect(container.querySelector(".poodle-calendar__month-name")?.textContent).toBe("March");

    fireEvent.click(container.querySelector<HTMLButtonElement>('[aria-label="Previous month"]')!);
    expect(onMonthChange).toHaveBeenLastCalledWith("2026-02-01");
    expect(container.querySelector(".poodle-calendar__month-name")?.textContent).toBe("February");

    fireEvent.click(container.querySelector<HTMLButtonElement>('[aria-label="Next month"]')!);
    fireEvent.click(container.querySelector<HTMLButtonElement>('[aria-label="Next month"]')!);
    expect(onMonthChange).toHaveBeenLastCalledWith("2026-04-01");
    expect(container.querySelector(".poodle-calendar__month-name")?.textContent).toBe("April");
  });

  it("pages months with PageUp/PageDown and lands focus in the new month", () => {
    const onMonthChange = vi.fn();
    const { container } = render(
      <Calendar defaultValue="2026-03-14" onMonthChange={onMonthChange} />,
    );

    fireEvent.keyDown(day(container, "Mar 14, 2026"), { key: "PageDown" });

    expect(onMonthChange).toHaveBeenCalledWith("2026-04-01");
    expect(container.querySelector(".poodle-calendar__month-name")?.textContent).toBe("April");
    expect(day(container, "Apr 14, 2026").tabIndex).toBe(0);
  });

  it("disables all interaction when disabled", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <Calendar defaultValue="2026-03-14" disabled onValueChange={onValueChange} />,
    );

    const buttons = [...container.querySelectorAll<HTMLButtonElement>(".poodle-calendar__day")];
    expect(buttons.every((button) => button.disabled)).toBe(true);
    expect(
      (container.querySelector('[aria-label="Previous month"]') as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(day(container, "Mar 15, 2026"));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("month edits in an early year keep its century", () => {
    const onMonthChange = vi.fn();
    const { container } = render(
      <Calendar visibleMonth="0050-03-14" onMonthChange={onMonthChange} />,
    );

    fireEvent.doubleClick(container.querySelector<HTMLButtonElement>(".poodle-calendar__month-button")!);
    const select = container.querySelector<HTMLSelectElement>(".poodle-calendar__month-select")!;
    fireEvent.change(select, { target: { value: "5" } });
    expect(onMonthChange).toHaveBeenLastCalledWith("0050-06-01");
  });

  it("year edits to an early year keep its century", () => {
    const onMonthChange = vi.fn();
    const { container } = render(
      <Calendar visibleMonth="0050-03-14" onMonthChange={onMonthChange} />,
    );

    fireEvent.doubleClick(container.querySelector<HTMLButtonElement>(".poodle-calendar__year-button")!);
    const input = container.querySelector<HTMLInputElement>(".poodle-calendar__year-input")!;
    fireEvent.change(input, { target: { value: "0060" } });
    fireEvent.blur(input);
    expect(onMonthChange).toHaveBeenLastCalledWith("0060-03-01");
  });

  it("January 0000 offers only real days: out-of-range cells are empty, unselectable and key-unique", () => {
    const onValueChange = vi.fn();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { container } = render(
        <Calendar
          visibleMonth="0000-01-01"
          today="0000-01-01"
          weekStartsOn="sunday"
          onValueChange={onValueChange}
        />,
      );

      const cells = [...container.querySelectorAll<HTMLElement>('[role="gridcell"]')];
      expect(cells).toHaveLength(42);
      const outOfRange = cells.filter((cell) => cell.getAttribute("data-out-of-range") === "true");
      expect(outOfRange).toHaveLength(6);
      for (const cell of outOfRange) {
        expect(cell.querySelector("button")).toBeNull();
        expect(cell.textContent?.trim()).toBe("");
        expect(cell.getAttribute("aria-selected")).toBe("false");
      }

      const buttons = [...container.querySelectorAll<HTMLButtonElement>(".poodle-calendar__day")];
      expect(buttons).toHaveLength(36);
      expect(buttons.every((button) => (button.getAttribute("aria-label") ?? "").trim() !== "")).toBe(true);

      fireEvent.click(buttons[0]!);
      expect(onValueChange).toHaveBeenCalledWith("0000-01-01");
      expect(onValueChange).not.toHaveBeenCalledWith("");

      const duplicateKeyWarnings = errors.mock.calls.filter((args) =>
        String(args[0]).includes("same key"),
      );
      expect(duplicateKeyWarnings).toHaveLength(0);
    } finally {
      errors.mockRestore();
    }
  });

  it("arrowing off January 0000 stops at the edge instead of jumping to today", () => {
    const { container } = render(
      <Calendar visibleMonth="0000-01-01" today="0000-01-01" weekStartsOn="sunday" />,
    );

    const first = container.querySelector<HTMLButtonElement>(".poodle-calendar__day")!;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(first);
  });

  it("pins today date deterministically via today prop", () => {
    const { container } = render(
      <Calendar visibleMonth="2026-03-01" today="2026-03-25" />,
    );

    const pinnedToday = day(container, "Mar 25, 2026");
    expect(pinnedToday.getAttribute("data-today")).toBe("true");

    const otherDay = day(container, "Mar 24, 2026");
    expect(otherDay.getAttribute("data-today")).toBe("false");
  });
});
