import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";

import Harness from "./DrawerInitialFocusHarness.svelte";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(async () => {
  cleanup();
  await settle();
});

describe("Drawer initial focus (svelte)", () => {
  it.each([true, false])("focuses the first focusable control (modal=%s)", async (modal) => {
    render(Harness, { props: { modal } });
    await settle();
    expect(document.activeElement).toBe(document.querySelector('[data-testid="first-control"]'));
  });

  it("focuses the surface when there is no focusable control", async () => {
    render(Harness, { props: { content: "empty" } });
    await settle();
    expect(document.activeElement).toBe(document.querySelector(".poodle-drawer__surface"));
  });

  it("does not move focus that is already inside the surface", async () => {
    render(Harness, { props: {} });
    const second = document.querySelector<HTMLElement>('[data-testid="second-control"]');
    second?.focus();
    await settle();
    expect(document.activeElement).toBe(second);
  });
});
