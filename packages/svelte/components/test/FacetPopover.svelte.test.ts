import axe from "axe-core";
import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import FacetPopover from "../../preview/src/recipes/facet-popover/FacetPopover.svelte";

describe("facet popover recipe", () => {
  it("opens, navigates, toggles and dismisses with focus restored", async () => {
    const { container } = render(FacetPopover);
    const trigger = screen.getByRole("button", { name: "Filters" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await fireEvent.keyDown(trigger, { key: "ArrowDown" });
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
    await fireEvent.keyDown(design, { key: "ArrowDown" });
    expect(document.activeElement).toBe(research);
    await fireEvent.keyDown(research, { key: "Home" });
    expect(document.activeElement).toBe(design);
    await fireEvent.keyDown(design, { key: "End" });
    expect(document.activeElement).toBe(research);
    await fireEvent.keyDown(research, { key: "ArrowUp" });
    expect(document.activeElement).toBe(design);
    await fireEvent.keyDown(design, { key: "ArrowDown" });
    await fireEvent.click(research);
    expect(research.getAttribute("aria-checked")).toBe("true");
    expect((await axe.run(menu)).violations).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("Research selected");
    await fireEvent.mouseDown(research);
    expect(menu.isConnected).toBe(true);
    await fireEvent.click(research);
    expect(research.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("status").textContent).toContain("Research removed");
    await fireEvent.keyDown(research, { key: "Escape" });
    expect(menu.isConnected).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    await fireEvent.click(trigger);
    await fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
