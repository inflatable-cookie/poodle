import { act, createEvent, fireEvent, render, waitFor } from "@testing-library/react";
import type { MouseEvent } from "react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../src/Button";
import { ConfirmAction } from "../src/ConfirmAction";

const keyboardCases = [
  { kind: "native-button", key: "Enter", nativeActivation: true },
  { kind: "native-button", key: " ", nativeActivation: true },
  { kind: "poodle-button", key: "Enter", nativeActivation: true },
  { kind: "poodle-button", key: " ", nativeActivation: true },
  { kind: "link", key: "Enter", nativeActivation: true },
  { kind: "link", key: " ", nativeActivation: false },
  { kind: "focusable", key: "Enter", nativeActivation: false },
  { kind: "focusable", key: " ", nativeActivation: false },
] as const;

describe("ConfirmAction (react)", () => {
  it.each(keyboardCases)("activates a $kind trigger once with $key", async ({ kind, key, nativeActivation }) => {
    const onTrigger = vi.fn((event: MouseEvent<HTMLElement>) => {
      if (event.currentTarget instanceof HTMLAnchorElement) event.preventDefault();
    });
    const trigger =
      kind === "poodle-button" ? (
        <Button onClick={onTrigger}>Trigger</Button>
      ) : kind === "link" ? (
        <a href="#trigger" onClick={onTrigger}>Trigger</a>
      ) : kind === "focusable" ? (
        <div role="button" tabIndex={0} onClick={onTrigger}>Trigger</div>
      ) : (
        <button type="button" onClick={onTrigger}>Trigger</button>
      );
    const { container } = render(<ConfirmAction title="Delete?" trigger={trigger} />);
    const triggerElement = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;
    const keydown = createEvent.keyDown(triggerElement, { key });
    fireEvent(triggerElement, keydown);

    if (nativeActivation) {
      expect(keydown.defaultPrevented).toBe(false);
      fireEvent.keyUp(triggerElement, { key });
      // jsdom does not synthesize the click that native controls produce in a browser.
      fireEvent.click(triggerElement);
    } else {
      expect(keydown.defaultPrevented).toBe(true);
      fireEvent.keyUp(triggerElement, { key });
    }

    await waitFor(() => {
      expect(onTrigger).toHaveBeenCalledTimes(1);
      expect(document.querySelectorAll(".poodle-dialog__surface")).toHaveLength(1);
    });
  });

  it("ignores a held Enter key after a focusable trigger opens the dialog", async () => {
    const onTrigger = vi.fn();
    const { container } = render(
      <ConfirmAction
        title="Delete?"
        trigger={<div role="button" tabIndex={0} onClick={onTrigger}>Trigger</div>}
      />,
    );
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;

    fireEvent.keyDown(trigger, { key: "Enter" });
    const repeatedKeydown = createEvent.keyDown(trigger, { key: "Enter", repeat: true });
    fireEvent(trigger, repeatedKeydown);
    fireEvent.keyUp(trigger, { key: "Enter" });

    expect(repeatedKeydown.defaultPrevented).toBe(true);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(".poodle-dialog__surface")).toHaveLength(1);
  });

  it("waits for the same key to be released before activating a focusable trigger", async () => {
    const onTrigger = vi.fn();
    const { container } = render(
      <ConfirmAction
        title="Delete?"
        trigger={<div role="button" tabIndex={0} onClick={onTrigger}>Trigger</div>}
      />,
    );
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;

    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.keyUp(trigger, { key: " " });
    expect(onTrigger).not.toHaveBeenCalled();
    expect(document.querySelector(".poodle-dialog__surface")).toBeNull();

    fireEvent.keyUp(trigger, { key: "Enter" });
    await waitFor(() => {
      expect(onTrigger).toHaveBeenCalledTimes(1);
      expect(document.querySelectorAll(".poodle-dialog__surface")).toHaveLength(1);
    });
  });

  it("does not open for a disabled native trigger", async () => {
    const onTrigger = vi.fn();
    const { container } = render(
      <ConfirmAction
        title="Delete?"
        trigger={<Button disabled onClick={onTrigger}>Trigger</Button>}
      />,
    );
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;

    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.keyUp(trigger, { key: "Enter" });

    expect(onTrigger).not.toHaveBeenCalled();
    expect(document.querySelector(".poodle-dialog__surface")).toBeNull();
  });

  it("returns focus to the trigger after cancellation", async () => {
    const { container } = render(
      <ConfirmAction title="Delete?" trigger={<button type="button">Trigger</button>} />,
    );
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull());

    fireEvent.click(
      [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Cancel"))!,
    );

    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("can be unmounted during confirmation", async () => {
    const warning = vi.spyOn(console, "error");
    let unmount: () => void;
    const result = render(
      <ConfirmAction
        title="Delete?"
        onConfirm={async () => {
          unmount();
        }}
      />,
    );
    unmount = result.unmount;
    fireEvent.click(result.container.querySelector("button")!);
    await waitFor(() => expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull());
    await act(async () => {
      fireEvent.click(
        [...document.querySelectorAll("button")].find((el) => el.textContent?.includes("Confirm"))!,
      );
    });
    expect(warning).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it("keeps the dialog open when confirmation rejects", async () => {
    const { container } = render(
      <ConfirmAction title="Delete?" onConfirm={() => Promise.reject(new Error("failed"))} />,
    );
    fireEvent.click(container.querySelector("button")!);
    await waitFor(() => expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull());
    await act(async () => {
      fireEvent.click(
        [...document.querySelectorAll("button")].find((el) => el.textContent?.includes("Confirm"))!,
      );
    });
    expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull();
  });

  it("renders the default trigger button with the trigger label", () => {
    const { container } = render(
      <ConfirmAction title="Delete record?" triggerLabel="Delete record" />,
    );
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete record"),
    ) as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(container.querySelector(".poodle-confirm-action__trigger")).toBeNull();
  });

  it("opens the alert dialog from the default trigger and confirms", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <ConfirmAction title="Delete record?" description="Permanent." onConfirm={onConfirm} />,
    );
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete"),
    ) as HTMLButtonElement;
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull();
    });

    const surface = document.querySelector(".poodle-dialog__surface") as HTMLElement;
    expect(surface.getAttribute("role")).toBe("alertdialog");
    expect(surface.textContent).toContain("Delete record?");

    const confirm = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Confirm"),
    ) as HTMLButtonElement;
    // handleConfirm awaits the async callback before closing, so the close
    // update lands outside the synchronous click — wrap it in act.
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("runs onCancel when the dialog is dismissed through the cancel action", async () => {
    const onCancel = vi.fn();
    const { container } = render(<ConfirmAction title="Delete record?" onCancel={onCancel} />);
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete"),
    ) as HTMLButtonElement;
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull();
    });

    const cancel = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Cancel"),
    ) as HTMLButtonElement;
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("renders a custom trigger when the snippet is provided", async () => {
    const { container } = render(
      <ConfirmAction title="Clear all?" trigger={<button>Clear filters</button>} />,
    );
    const wrapper = container.querySelector(".poodle-confirm-action__trigger") as HTMLElement;
    expect(wrapper.getAttribute("role")).toBe("presentation");
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Clear filters"),
    ) as HTMLButtonElement;
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull();
    });
  });

  it("derives a danger tone for the default trigger", () => {
    const { container } = render(
      <ConfirmAction title="Delete record?" triggerLabel="Delete record" tone="danger" />,
    );
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete record"),
    ) as HTMLButtonElement;
    expect(trigger.getAttribute("data-tone")).toBe("danger");
  });
});
