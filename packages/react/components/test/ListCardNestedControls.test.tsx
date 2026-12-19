import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ListCard, ListCardCounter, type MenuItem } from "../src";

// jsdom does not turn key presses into clicks, so these tests assert the
// keydown side of the contract: whether the card cancels the key press (which
// would cancel the nested control's own activation) and whether the card acts.
// Headless Chromium confirms the activation itself.

const KEYS = ["Enter", " "] as const;
const items: MenuItem[] = [{ value: "rename", label: "Rename" }];

interface HarnessProps {
  interactive?: boolean;
  selectable?: boolean;
  contextMenuTrigger?: "context" | "leading";
  contextMenuItems?: MenuItem[] | null;
  onClick?: (event: unknown) => void;
  onSelectedChange?: (next: boolean) => void;
  footer?: ReactNode;
}

function Harness({
  interactive = false,
  selectable = false,
  contextMenuTrigger = "context",
  contextMenuItems = items,
  onClick,
  onSelectedChange,
  footer,
}: HarnessProps) {
  return (
    <ListCard
      title="Trashed clip"
      interactive={interactive}
      selectable={selectable}
      contextMenuTrigger={contextMenuTrigger}
      contextMenuItems={contextMenuItems}
      leading={<span>M</span>}
      onClick={onClick}
      onSelectedChange={onSelectedChange}
      footer={
        footer ?? (
          <>
            <button type="button" data-testid="restore">
              Restore
            </button>
            <ListCardCounter icon="file-text" count={3} href="#notes" />
            <input type="text" aria-label="Note" data-testid="note" />
            <input type="checkbox" aria-label="Flag" data-testid="flag" />
          </>
        )
      }
    />
  );
}

const cardOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".poodle-list-card")!;
const byTestId = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const counterLinkOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".poodle-list-card-counter")!;
const leadingButtonOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".poodle-list-card__leading-button");
const menuOf = () => document.querySelector(".poodle-list-card__context-menu");

describe("ListCard (react) keys pressed on nested controls", () => {
  describe.each(KEYS)("key %j", (key) => {
    it("leaves a footer button's activation to the button in an interactive card", () => {
      const onClick = vi.fn();
      const { container } = render(<Harness interactive onClick={onClick} />);

      const notCancelled = fireEvent.keyDown(byTestId(container, "restore"), { key });

      expect(notCancelled).toBe(true);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("leaves a footer button's activation to the button in a selectable card", () => {
      const onSelectedChange = vi.fn();
      const { container } = render(
        <Harness selectable onSelectedChange={onSelectedChange} />,
      );

      const notCancelled = fireEvent.keyDown(byTestId(container, "restore"), { key });

      expect(notCancelled).toBe(true);
      expect(onSelectedChange).not.toHaveBeenCalled();
    });

    it("leaves a counter link's activation to the link in an interactive card", () => {
      const onClick = vi.fn();
      const { container } = render(<Harness interactive onClick={onClick} />);

      const notCancelled = fireEvent.keyDown(counterLinkOf(container), { key });

      expect(notCancelled).toBe(true);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("leaves a counter link's activation to the link in a selectable card", () => {
      const onSelectedChange = vi.fn();
      const { container } = render(
        <Harness selectable onSelectedChange={onSelectedChange} />,
      );

      const notCancelled = fireEvent.keyDown(counterLinkOf(container), { key });

      expect(notCancelled).toBe(true);
      expect(onSelectedChange).not.toHaveBeenCalled();
    });

    it("leaves a text input's key press alone, so typing works", () => {
      const onClick = vi.fn();
      const { container } = render(<Harness interactive onClick={onClick} />);

      const notCancelled = fireEvent.keyDown(byTestId(container, "note"), { key });

      expect(notCancelled).toBe(true);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("leaves a checkbox's key press alone in an interactive card", () => {
      const onClick = vi.fn();
      const { container } = render(<Harness interactive onClick={onClick} />);

      const notCancelled = fireEvent.keyDown(byTestId(container, "flag"), { key });

      expect(notCancelled).toBe(true);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("does not let a leading menu trigger's key press also activate the card", () => {
      const onClick = vi.fn();
      const { container } = render(
        <Harness interactive contextMenuTrigger="leading" onClick={onClick} />,
      );
      const trigger = leadingButtonOf(container);
      expect(trigger).not.toBeNull();

      const notCancelled = fireEvent.keyDown(trigger!, { key });

      // The trigger itself cancels the key and opens its menu.
      expect(notCancelled).toBe(false);
      expect(menuOf()).not.toBeNull();
      expect(onClick).not.toHaveBeenCalled();
    });

    it("does not let a key press inside a portal from the card reach the card action", () => {
      const onClick = vi.fn();
      const { container } = render(
        <Harness
          interactive
          onClick={onClick}
          footer={createPortal(
            <div role="dialog" aria-label="Confirm">
              <button type="button" data-testid="confirm">
                Confirm
              </button>
            </div>,
            document.body,
          )}
        />,
      );
      expect(container.querySelector(".poodle-list-card")).not.toBeNull();

      const notCancelled = fireEvent.keyDown(byTestId(document.body, "confirm"), { key });

      expect(notCancelled).toBe(true);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("still activates the card once when the card root itself has focus", () => {
      const onClick = vi.fn();
      const { container } = render(<Harness interactive onClick={onClick} />);

      const notCancelled = fireEvent.keyDown(cardOf(container), { key });

      expect(notCancelled).toBe(false);
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("still toggles a selectable card once when the card root itself has focus", () => {
      const onSelectedChange = vi.fn();
      const { container } = render(
        <Harness selectable onSelectedChange={onSelectedChange} />,
      );

      const notCancelled = fireEvent.keyDown(cardOf(container), { key });

      expect(notCancelled).toBe(false);
      expect(onSelectedChange).toHaveBeenCalledTimes(1);
      expect(onSelectedChange).toHaveBeenCalledWith(true);
    });
  });

  it.each([
    ["ContextMenu", {}],
    ["F10", { shiftKey: true }],
  ] as const)("opens the context menu from a footer button on %s", (key, init) => {
    const { container } = render(<Harness interactive />);

    fireEvent.keyDown(byTestId(container, "restore"), { key, ...init });

    expect(menuOf()).not.toBeNull();
  });
});
