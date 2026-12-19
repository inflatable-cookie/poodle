import { createEvent, fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import ConfirmAction from "../src/ConfirmAction.svelte";
import ConfirmActionKeyboardHarness from "./ConfirmActionKeyboardHarness.svelte";
import ConfirmActionTriggerHarness from "./ConfirmActionTriggerHarness.svelte";

// The AlertDialog inside ConfirmAction portals to the theme root, so its
// surface is not reachable from the render container — same pattern as the
// AlertDialog suites.
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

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

describe("ConfirmAction (svelte)", () => {
  it.each(keyboardCases)("activates a $kind trigger once with $key", async ({ kind, key, nativeActivation }) => {
    const onTrigger = vi.fn((event: MouseEvent) => {
      if (event.currentTarget instanceof HTMLAnchorElement) event.preventDefault();
    });
    const { container } = render(ConfirmActionKeyboardHarness, {
      props: { kind, onTrigger },
    });
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;
    const keydown = createEvent.keyDown(trigger, { key });
    await fireEvent(trigger, keydown);

    if (nativeActivation) {
      expect(keydown.defaultPrevented).toBe(false);
      await fireEvent.keyUp(trigger, { key });
      // jsdom does not synthesize the click that native controls produce in a browser.
      await fireEvent.click(trigger);
    } else {
      expect(keydown.defaultPrevented).toBe(true);
      await fireEvent.keyUp(trigger, { key });
    }

    await flush();
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(".poodle-dialog__surface")).toHaveLength(1);
  });

  it("ignores a held Enter key after a focusable trigger opens the dialog", async () => {
    const onTrigger = vi.fn();
    const { container } = render(ConfirmActionKeyboardHarness, {
      props: { kind: "focusable", onTrigger },
    });
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;

    await fireEvent.keyDown(trigger, { key: "Enter" });
    const repeatedKeydown = createEvent.keyDown(trigger, { key: "Enter", repeat: true });
    await fireEvent(trigger, repeatedKeydown);
    await fireEvent.keyUp(trigger, { key: "Enter" });
    await flush();

    expect(repeatedKeydown.defaultPrevented).toBe(true);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(".poodle-dialog__surface")).toHaveLength(1);
  });

  it("waits for the same key to be released before activating a focusable trigger", async () => {
    const onTrigger = vi.fn();
    const { container } = render(ConfirmActionKeyboardHarness, {
      props: { kind: "focusable", onTrigger },
    });
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;

    await fireEvent.keyDown(trigger, { key: "Enter" });
    await fireEvent.keyUp(trigger, { key: " " });
    expect(onTrigger).not.toHaveBeenCalled();
    expect(document.querySelector(".poodle-dialog__surface")).toBeNull();

    await fireEvent.keyUp(trigger, { key: "Enter" });
    await flush();
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(".poodle-dialog__surface")).toHaveLength(1);
  });

  it("does not open for a disabled native trigger", async () => {
    const onTrigger = vi.fn();
    const { container } = render(ConfirmActionKeyboardHarness, {
      props: { kind: "poodle-button", disabled: true, onTrigger },
    });
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;

    await fireEvent.keyDown(trigger, { key: "Enter" });
    await fireEvent.keyUp(trigger, { key: "Enter" });
    await flush();

    expect(onTrigger).not.toHaveBeenCalled();
    expect(document.querySelector(".poodle-dialog__surface")).toBeNull();
  });

  it("returns focus to the trigger after cancellation", async () => {
    const { container } = render(ConfirmActionKeyboardHarness);
    const trigger = container.querySelector(".poodle-confirm-action__trigger > *") as HTMLElement;
    trigger.focus();
    await fireEvent.click(trigger);
    await flush();

    const cancel = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Cancel"),
    ) as HTMLButtonElement;
    await fireEvent.click(cancel);
    await flush();

    expect(document.activeElement).toBe(trigger);
  });

  it("can be unmounted during confirmation", async () => {
    const warning = vi.spyOn(console, "warn");
    let unmount: () => void;
    const { container, unmount: remove } = render(ConfirmAction, {
      props: {
        title: "Delete?",
        onConfirm: async () => {
          unmount();
        },
      },
    });
    unmount = remove;
    await fireEvent.click(container.querySelector("button")!);
    await flush();
    await fireEvent.click(
      [...document.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Confirm"),
      )!,
    );
    await flush();
    expect(warning).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it("keeps the dialog open when confirmation rejects", async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error("failed"));
    const { container } = render(ConfirmAction, { props: { title: "Delete?", onConfirm } });
    await fireEvent.click(container.querySelector("button")!);
    await flush();
    await fireEvent.click(
      [...document.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Confirm"),
      )!,
    );
    await flush();
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull();
  });

  it("renders the default trigger button with the trigger label", () => {
    const { container } = render(ConfirmAction, {
      props: { title: "Delete record?", triggerLabel: "Delete record" },
    });
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete record"),
    ) as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(container.querySelector(".poodle-confirm-action__trigger")).toBeNull();
  });

  it("opens the alert dialog from the default trigger and confirms", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const { container } = render(ConfirmAction, {
      props: { title: "Delete record?", description: "Permanent.", onConfirm },
    });
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete"),
    ) as HTMLButtonElement;
    await fireEvent.click(trigger);
    await flush();

    const surface = document.querySelector(".poodle-dialog__surface") as HTMLElement;
    expect(surface.getAttribute("role")).toBe("alertdialog");
    expect(surface.textContent).toContain("Delete record?");

    const confirm = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Confirm"),
    ) as HTMLButtonElement;
    await fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("runs onCancel when the dialog is dismissed through the cancel action", async () => {
    const onCancel = vi.fn();
    const { container } = render(ConfirmAction, {
      props: { title: "Delete record?", onCancel },
    });
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete"),
    ) as HTMLButtonElement;
    await fireEvent.click(trigger);
    await flush();

    const cancel = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Cancel"),
    ) as HTMLButtonElement;
    await fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("renders a custom trigger when the snippet is provided", async () => {
    const { container } = render(ConfirmActionTriggerHarness, { props: { title: "Clear all?" } });
    const wrapper = container.querySelector(".poodle-confirm-action__trigger") as HTMLElement;
    expect(wrapper.getAttribute("role")).toBe("presentation");
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Clear filters"),
    ) as HTMLButtonElement;
    await fireEvent.click(trigger);
    await flush();
    expect(document.querySelector(".poodle-dialog__surface")).not.toBeNull();
  });

  it("derives a danger tone for the default trigger", () => {
    const { container } = render(ConfirmAction, {
      props: { title: "Delete record?", triggerLabel: "Delete record", tone: "danger" },
    });
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Delete record"),
    ) as HTMLButtonElement;
    expect(trigger.getAttribute("data-tone")).toBe("danger");
  });
});
