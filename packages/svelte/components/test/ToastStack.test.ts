import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Callout from "../src/Callout.svelte";
import ToastStack from "../src/ToastStack.svelte";
import type { ToastItem } from "../src/types";

const items: ToastItem[] = [
  { id: "t1", title: "Changes saved", message: "Your settings were updated.", tone: "success" },
  { id: "t2", title: "New version", actionLabel: "Update", tone: "info" },
];

describe("ToastStack (svelte)", () => {
  it("renders a polite live-region list with per-toast tones", () => {
    const { container } = render(ToastStack, { props: { items, ariaLabel: "Alerts" } });
    const stack = container.querySelector(".poodle-toast-stack") as HTMLElement;
    expect(stack.tagName).toBe("UL");
    expect(stack.getAttribute("aria-label")).toBe("Alerts");
    expect(stack.getAttribute("aria-live")).toBe("polite");

    const toasts = [...container.querySelectorAll(".poodle-toast")] as HTMLElement[];
    expect(toasts.length).toBe(2);
    expect(toasts[0].dataset.tone).toBe("success");
    expect(toasts[0].textContent).toContain("Changes saved");
    expect(toasts[0].textContent).toContain("Your settings were updated.");
  });

  it.each(["info", "success", "warning", "danger"] as const)(
    "renders a decorative %s icon, the one Callout uses for that tone",
    (tone) => {
      const { container } = render(ToastStack, {
        props: { items: [{ id: "t", title: "Heads up", tone }] },
      });
      const icon = container.querySelector(".poodle-toast__icon") as HTMLElement;
      expect(icon.getAttribute("aria-hidden")).toBe("true");
      const glyph = icon.querySelector("svg") as SVGElement;
      expect(glyph.innerHTML).not.toBe("");

      const callout = render(Callout, { props: { tone, title: "Heads up" } });
      const calloutGlyph = callout.container.querySelector(".poodle-callout__icon svg") as SVGElement;
      expect(glyph.innerHTML).toBe(calloutGlyph.innerHTML);
    },
  );

  it("shows the info icon when a toast has no tone", () => {
    const { container } = render(ToastStack, { props: { items: [{ id: "t", title: "Plain" }] } });
    expect(container.querySelector(".poodle-toast__icon svg")).not.toBeNull();
  });

  it("escalates danger toasts to assertive announcements", () => {
    const { container } = render(ToastStack, {
      props: { items: [{ id: "t3", title: "Deploy failed", tone: "danger" }] },
    });
    const toast = container.querySelector(".poodle-toast") as HTMLElement;
    expect(toast.dataset.tone).toBe("danger");
    expect(toast.getAttribute("aria-live")).toBe("assertive");
  });

  it("reports dismissal with the toast id", async () => {
    const onDismiss = vi.fn();
    const { container } = render(ToastStack, { props: { items, onDismiss } });
    const dismiss = container.querySelector(
      'button[aria-label="Dismiss Changes saved"]',
    ) as HTMLButtonElement;
    await fireEvent.click(dismiss);
    expect(onDismiss).toHaveBeenCalledWith("t1");
  });

  it("keeps a controlled toast live when dismiss has no removal callback", async () => {
    const { container } = render(ToastStack, { props: { items } });
    const dismiss = container.querySelector(
      'button[aria-label="Dismiss Changes saved"]',
    ) as HTMLButtonElement;
    const nextDismiss = container.querySelector(
      'button[aria-label="Dismiss New version"]',
    ) as HTMLButtonElement;
    dismiss.focus();

    await fireEvent.click(dismiss);

    const toast = container.querySelector(".poodle-toast") as HTMLElement;
    expect(document.activeElement).toBe(nextDismiss);
    expect(toast.dataset.motion).toBe("settled");
    expect(toast.getAttribute("aria-live")).toBe("polite");
    expect(toast.hasAttribute("aria-hidden")).toBe(false);
    expect(toast.hasAttribute("inert")).toBe(false);
    expect(dismiss.getAttribute("tabindex")).not.toBe("-1");
  });

  it("keeps a controlled toast live when onDismiss does not remove it", async () => {
    const onDismiss = vi.fn();
    const { container } = render(ToastStack, { props: { items, onDismiss } });
    const dismiss = container.querySelector(
      'button[aria-label="Dismiss Changes saved"]',
    ) as HTMLButtonElement;
    dismiss.focus();

    await fireEvent.click(dismiss);

    const toast = container.querySelector(".poodle-toast") as HTMLElement;
    expect(onDismiss).toHaveBeenCalledWith("t1");
    expect(toast.dataset.motion).toBe("settled");
    expect(toast.getAttribute("aria-live")).toBe("polite");
    expect(toast.hasAttribute("aria-hidden")).toBe(false);
    expect(toast.hasAttribute("inert")).toBe(false);
    expect(dismiss.getAttribute("tabindex")).not.toBe("-1");
  });

  it("reports the action with the toast id", async () => {
    const onAction = vi.fn();
    const { container } = render(ToastStack, { props: { items, onAction } });
    const action = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Update"),
    ) as HTMLButtonElement;
    await fireEvent.click(action);
    expect(onAction).toHaveBeenCalledWith("t2");
  });

  it("renders nothing for an empty items list", () => {
    const { container } = render(ToastStack, { props: { items: [] } });
    expect(container.querySelectorAll(".poodle-toast").length).toBe(0);
  });

  it("omitted items settle without a default-array render loop", () => {
    const { container } = render(ToastStack);
    expect(container.querySelector(".poodle-toast-stack")).not.toBeNull();
    expect(container.querySelectorAll(".poodle-toast").length).toBe(0);
  }, 2000);

  it("same-id copy and tone settle in place with one live announcement", async () => {
    const { container, rerender } = render(ToastStack, {
      props: { items: [{ id: "job", title: "Publishing", tone: "info" }] },
    });
    const toast = container.querySelector(".poodle-toast") as HTMLElement;
    expect(toast.dataset.motion).toBe("settled");
    expect(toast.getAttribute("aria-live")).toBe("polite");

    await rerender({ items: [{ id: "job", title: "Published", tone: "success" }] });

    expect(container.querySelectorAll(".poodle-toast").length).toBe(1);
    expect(toast.dataset.motion).toBe("settled");
    expect(toast.dataset.tone).toBe("success");
    expect(toast.getAttribute("aria-live")).toBe("polite");
    expect(toast.textContent).toContain("Published");

    await rerender({ items: [{ id: "job", title: "Published", tone: "success" }] });
    expect(toast.dataset.motion).toBe("settled");
    expect(container.querySelectorAll(".poodle-toast").length).toBe(1);
  });

  it("keeps action focus on a label swap and restores dismiss when the action disappears", async () => {
    const { container, rerender } = render(ToastStack, {
      props: {
        items: [
          { id: "job", title: "Publish", actionLabel: "Retry", tone: "info" },
          { id: "next", title: "Later" },
        ],
      },
    });
    const action = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Retry"),
    ) as HTMLButtonElement;
    action.focus();
    expect(document.activeElement).toBe(action);

    await rerender({
      items: [
        { id: "job", title: "Publish", actionLabel: "View", tone: "info" },
        { id: "next", title: "Later" },
      ],
    });
    const swapped = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("View"),
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(swapped);

    await rerender({
      items: [
        { id: "job", title: "Publish", tone: "info" },
        { id: "next", title: "Later" },
      ],
    });
    const dismiss = container.querySelector('button[aria-label="Dismiss Publish"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(dismiss);
  });

  it("does not steal focus when an action is removed after focus has left the stack", async () => {
    const { container, rerender } = render(ToastStack, {
      props: {
        items: [
          { id: "job", title: "Publish", actionLabel: "Retry", tone: "info" },
          { id: "next", title: "Later" },
        ],
      },
    });
    const outside = document.createElement("button");
    outside.type = "button";
    outside.textContent = "Outside";
    document.body.append(outside);
    try {
      const action = [...container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Retry"),
      ) as HTMLButtonElement;
      action.focus();
      expect(document.activeElement).toBe(action);
      outside.focus();
      expect(document.activeElement).toBe(outside);

      await rerender({
        items: [
          { id: "job", title: "Publish", tone: "info" },
          { id: "next", title: "Later" },
        ],
      });
      expect(document.activeElement).toBe(outside);
    } finally {
      outside.remove();
    }
  });

  it("does not put numeric progress in toast copy during a same-id settle", async () => {
    const { container, rerender } = render(ToastStack, {
      props: { items: [{ id: "job", title: "Publishing", message: "Still working.", tone: "info" }] },
    });
    await rerender({
      items: [{ id: "job", title: "Published", message: "Your article is live.", tone: "success" }],
    });
    const copy = container.querySelector(".poodle-toast__copy")?.textContent ?? "";
    expect(copy).not.toMatch(/\d+%/);
  });
});
