import { render } from "@testing-library/svelte";
import { tick } from "svelte";
import { describe, expect, it, vi } from "vitest";

import Harness from "./ListCardNestedControlsHarness.svelte";

// jsdom does not turn key presses into clicks, so these tests assert the
// keydown side of the contract: whether the card cancels the key press (which
// would cancel the nested control's own activation) and whether the card acts.
// Headless Chromium confirms the activation itself.

const KEYS = ["Enter", " "] as const;

const cardOf = (): HTMLElement =>
  document.querySelector<HTMLElement>(".poodle-list-card")!;
const restoreOf = (): HTMLButtonElement =>
  document.querySelector<HTMLButtonElement>('[data-testid="restore"]')!;
const noteOf = (): HTMLInputElement =>
  document.querySelector<HTMLInputElement>('[data-testid="note"]')!;
const flagOf = (): HTMLInputElement =>
  document.querySelector<HTMLInputElement>('[data-testid="flag"]')!;
const counterLinkOf = (): HTMLAnchorElement =>
  document.querySelector<HTMLAnchorElement>(".poodle-list-card-counter")!;
const leadingButtonOf = (): HTMLButtonElement | null =>
  document.querySelector<HTMLButtonElement>(".poodle-list-card__leading-button");
const menuOf = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(".poodle-list-card__context-menu");

/** Dispatches a keydown and reports whether the handler cancelled it. */
async function press(
  target: Element,
  key: string,
  init: KeyboardEventInit = {},
): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  await tick();
  return event;
}

describe("ListCard (svelte) keys pressed on nested controls", () => {
  describe.each(KEYS)("key %j", (key) => {
    it("leaves a footer button's activation to the button in an interactive card", async () => {
      const onClick = vi.fn();
      render(Harness, { props: { interactive: true, onClick } });

      const event = await press(restoreOf(), key);

      expect(event.defaultPrevented).toBe(false);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("leaves a footer button's activation to the button in a selectable card", async () => {
      const onSelectedChange = vi.fn();
      render(Harness, { props: { selectable: true, onSelectedChange } });

      const event = await press(restoreOf(), key);

      expect(event.defaultPrevented).toBe(false);
      expect(onSelectedChange).not.toHaveBeenCalled();
    });

    it("leaves a counter link's activation to the link in an interactive card", async () => {
      const onClick = vi.fn();
      render(Harness, { props: { interactive: true, onClick } });

      const event = await press(counterLinkOf(), key);

      expect(event.defaultPrevented).toBe(false);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("leaves a counter link's activation to the link in a selectable card", async () => {
      const onSelectedChange = vi.fn();
      render(Harness, { props: { selectable: true, onSelectedChange } });

      const event = await press(counterLinkOf(), key);

      expect(event.defaultPrevented).toBe(false);
      expect(onSelectedChange).not.toHaveBeenCalled();
    });

    it("leaves a text input's key press alone, so typing works", async () => {
      const onClick = vi.fn();
      render(Harness, { props: { interactive: true, onClick } });

      const event = await press(noteOf(), key);

      expect(event.defaultPrevented).toBe(false);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("leaves a checkbox's key press alone in an interactive card", async () => {
      const onClick = vi.fn();
      render(Harness, { props: { interactive: true, onClick } });

      const event = await press(flagOf(), key);

      expect(event.defaultPrevented).toBe(false);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("does not let a leading menu trigger's key press also activate the card", async () => {
      const onClick = vi.fn();
      render(Harness, {
        props: { interactive: true, contextMenuTrigger: "leading", onClick },
      });
      const trigger = leadingButtonOf()!;
      expect(trigger).not.toBeNull();

      const event = await press(trigger, key);

      // The trigger itself cancels the key and opens its menu.
      expect(event.defaultPrevented).toBe(true);
      expect(menuOf()).not.toBeNull();
      expect(onClick).not.toHaveBeenCalled();
    });

    it("still activates the card once when the card root itself has focus", async () => {
      const onClick = vi.fn();
      render(Harness, { props: { interactive: true, onClick } });

      const event = await press(cardOf(), key);

      expect(event.defaultPrevented).toBe(true);
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("still toggles a selectable card once when the card root itself has focus", async () => {
      const onSelectedChange = vi.fn();
      render(Harness, { props: { selectable: true, onSelectedChange } });

      const event = await press(cardOf(), key);

      expect(event.defaultPrevented).toBe(true);
      expect(onSelectedChange).toHaveBeenCalledTimes(1);
      expect(onSelectedChange).toHaveBeenCalledWith(true);
    });
  });

  it.each([
    ["ContextMenu", {}],
    ["F10", { shiftKey: true }],
  ] as const)("opens the context menu from a footer button on %s", async (key, init) => {
    render(Harness, { props: { interactive: true, contextMenuTrigger: "context" } });

    await press(restoreOf(), key, init);

    expect(menuOf()).not.toBeNull();
  });
});
