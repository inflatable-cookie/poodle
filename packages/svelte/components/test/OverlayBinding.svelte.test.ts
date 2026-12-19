import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Harness from "./OverlayBindingHarness.svelte";

function surfaceFor(trigger: HTMLElement) {
  const id = trigger.getAttribute("aria-controls");
  const surface = id && document.getElementById(id);
  if (!surface) throw new Error("Expected the trigger to control a mounted surface");
  return surface;
}

describe("createOverlayBinding", () => {
  it("exposes the named anatomy and keeps a generated surface id across openings", async () => {
    const { container } = render(Harness);
    const trigger = screen.getByRole("button", { name: "Outer" });
    const root = trigger.closest('[data-part="root"]');
    expect(root?.getAttribute("data-state")).toBe("closed");
    expect(trigger.dataset.part).toBe("trigger");
    expect(trigger.dataset.state).toBe("closed");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.hasAttribute("aria-controls")).toBe(false);

    await fireEvent.click(trigger);
    const surface = surfaceFor(trigger);
    expect(container.contains(surface)).toBe(false);
    expect(surface.dataset.poodleAnchored).toBe("true");
    expect(surface.dataset.part).toBe("surface");
    expect(surface.dataset.state).toBe("open");
    expect(root?.getAttribute("data-state")).toBe("open");
    expect(trigger.dataset.state).toBe("open");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(surface.id);

    await fireEvent.click(trigger);
    expect(surface.isConnected).toBe(false);
    expect(trigger.hasAttribute("aria-controls")).toBe(false);
    await fireEvent.click(trigger);
    expect(surfaceFor(trigger).id).toBe(surface.id);
  });

  it("keeps root, trigger and portalled interactions inside the layer and unregisters on unmount", async () => {
    const onDismiss = vi.fn();
    const { unmount } = render(Harness, { id: "custom-svelte-surface", onDismiss });
    const trigger = screen.getByRole("button", { name: "Outer" });
    await fireEvent.click(trigger);
    const surface = surfaceFor(trigger);
    expect(surface.id).toBe("custom-svelte-surface");
    await fireEvent.mouseDown(trigger);
    await fireEvent.mouseDown(trigger.parentElement ?? trigger);
    await fireEvent.mouseDown(screen.getByRole("button", { name: "Close Outer" }));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(surface.isConnected).toBe(true);

    await fireEvent.mouseDown(document.body);
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("outside");
    expect(surface.isConnected).toBe(false);
    await fireEvent.click(trigger);
    unmount();
    await fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("spares the host on an inner portal hit and closes nested overlays in Escape order", async () => {
    render(Harness, { nested: true });
    const outerTrigger = screen.getByRole("button", { name: "Outer" });
    await fireEvent.click(outerTrigger);
    const outer = surfaceFor(outerTrigger);
    const innerTrigger = screen.getByRole("button", { name: "Inner" });
    await fireEvent.click(innerTrigger);
    const inner = surfaceFor(innerTrigger);
    expect(outer.contains(innerTrigger)).toBe(true);
    expect(outer.contains(inner)).toBe(false);
    expect(inner.id).not.toBe(outer.id);

    await fireEvent.mouseDown(inner);
    expect(inner.isConnected).toBe(true);
    expect(outer.isConnected).toBe(true);
    await fireEvent.keyDown(inner, { key: "Escape" });
    expect(inner.isConnected).toBe(false);
    expect(outer.isConnected).toBe(true);
    await fireEvent.keyDown(outer, { key: "Escape" });
    expect(outer.isConnected).toBe(false);
  });

  it.each([true, false])("restores trigger focus on close when enabled (%s)", async (restoreFocus) => {
    const onDismiss = vi.fn();
    render(Harness, { restoreFocus, onDismiss });
    const trigger = screen.getByRole("button", { name: "Outer" });
    await fireEvent.click(trigger);
    const close = screen.getByRole("button", { name: "Close Outer" });
    close.focus();
    expect(document.activeElement).toBe(close);

    await fireEvent.keyDown(close, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("escape");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement === trigger).toBe(restoreFocus);
  });
});
