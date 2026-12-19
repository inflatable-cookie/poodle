import axe from "axe-core";
import {
  moveActiveOption,
  popoverTransition,
  selectionTransition,
  type PopoverEvent,
  type PopoverState,
} from "@inflatable-cookie/poodle-core";
import { AnchoredSurface, useOverlayBinding } from "@inflatable-cookie/poodle-react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState, type KeyboardEvent } from "react";
import { describe, expect, it } from "vitest";

const options = [
  { value: "design", label: "Design", disabled: false },
  { value: "archive", label: "Archive", disabled: true },
  { value: "research", label: "Research", disabled: false },
];
const context = {
  disabled: false,
  dismissOnOutsideInteract: true,
  initialFocus: "first-focusable",
} as const;

function FacetPopover() {
  const [state, setState] = useState<PopoverState>("closed");
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [active, setActive] = useState("design");
  const [message, setMessage] = useState("");
  const surface = useRef<HTMLDivElement>(null);
  function transition(event: PopoverEvent) {
    const next = popoverTransition(state, context, event);
    if (state === "closed" && next.state === "open") setActive("design");
    setState(next.state);
  }
  const overlay = useOverlayBinding({
    open: state === "open",
    onDismiss: (reason) =>
      transition({ type: reason === "escape" ? "ESCAPE" : "OUTSIDE_INTERACT" }),
    focusSurface: true,
    restoreFocus: true,
  });
  function toggle(option: (typeof options)[number]) {
    const next = selectionTransition(
      selected,
      { type: "TOGGLE", item: option.value, disabled: option.disabled },
      { mode: "multiple" },
    );
    if (next === selected) return;
    setSelected(next);
    setMessage(
      `${option.label} ${next.includes(option.value) ? "selected" : "removed"}. ${next.length} filters selected.`,
    );
  }
  function navigate(event: KeyboardEvent) {
    const movement =
      event.key === "ArrowDown"
        ? "next"
        : event.key === "ArrowUp"
          ? "previous"
          : event.key === "Home"
            ? "first"
            : event.key === "End"
              ? "last"
              : null;
    if (!movement) return;
    event.preventDefault();
    const next = moveActiveOption(options, active, movement);
    if (next) {
      setActive(next);
      surface.current?.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
    }
  }
  return (
    <div {...overlay.root}>
      <button
        {...overlay.trigger}
        type="button"
        aria-haspopup="menu"
        onClick={() => transition({ type: "TOGGLE" })}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            transition({ type: "OPEN" });
          }
        }}
      >
        Filters
      </button>
      <span role="status">{message}</span>
      {state === "open" && (
        <AnchoredSurface {...overlay.surface} role="menu" aria-label="Filters" onKeyDown={navigate}>
          <div ref={surface}>
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="menuitemcheckbox"
                aria-checked={selected.includes(option.value)}
                disabled={option.disabled}
                tabIndex={active === option.value ? 0 : -1}
                data-value={option.value}
                onFocus={() => setActive(option.value)}
                onClick={() => toggle(option)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </AnchoredSurface>
      )}
    </div>
  );
}

describe("React facet popover recipe", () => {
  it("opens, navigates, toggles and dismisses with focus restored", async () => {
    const { container } = render(<FacetPopover />);
    const trigger = screen.getByRole("button", { name: "Filters" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const menu = screen.getByRole("menu", { name: "Filters" });
    const design = screen.getByRole("menuitemcheckbox", { name: "Design" });
    const research = screen.getByRole("menuitemcheckbox", { name: "Research" });
    expect(container.contains(menu)).toBe(false);
    expect(menu.dataset.poodleAnchored).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(menu.id);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(design);
    expect(screen.getByRole("menuitemcheckbox", { name: "Archive" }).hasAttribute("disabled")).toBe(
      true,
    );
    fireEvent.keyDown(design, { key: "ArrowDown" });
    expect(document.activeElement).toBe(research);
    await fireEvent.keyDown(research, { key: "Home" });
    expect(document.activeElement).toBe(design);
    await fireEvent.keyDown(design, { key: "End" });
    expect(document.activeElement).toBe(research);
    await fireEvent.keyDown(research, { key: "ArrowUp" });
    expect(document.activeElement).toBe(design);
    await fireEvent.keyDown(design, { key: "ArrowDown" });
    fireEvent.click(research);
    expect(research.getAttribute("aria-checked")).toBe("true");
    expect((await axe.run(menu)).violations).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("Research selected");
    fireEvent.mouseDown(research);
    expect(menu.isConnected).toBe(true);
    await fireEvent.click(research);
    expect(research.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("status").textContent).toContain("Research removed");
    fireEvent.keyDown(research, { key: "Escape" });
    expect(menu.isConnected).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
