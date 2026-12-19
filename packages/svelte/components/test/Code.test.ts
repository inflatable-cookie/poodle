import { fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import Code from "../src/Code.svelte";

describe("Code (svelte)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const clipboardStub = () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    return writeText;
  };

  it("splits block source into numbered lines and highlights the requested ones", () => {
    const { container } = render(Code, {
      props: { source: "a\nb\nc", showLineNumbers: true, highlightLines: [2] },
    });
    const lines = container.querySelectorAll(".poodle-code__line");
    expect(lines.length).toBe(3);
    expect(container.querySelectorAll(".poodle-code__line-number").length).toBe(3);
    expect(container.querySelector(".poodle-code__line-number")?.textContent).toBe("1");
    expect(lines[1].classList.contains("poodle-code__line--highlighted")).toBe(true);
    expect(lines[0].classList.contains("poodle-code__line--highlighted")).toBe(false);
  });

  it("renders the inline mode as a <code> fragment without a block toolbar", () => {
    const { container } = render(Code, {
      props: { source: "npm install", inline: true, language: "bash" },
    });
    expect(container.querySelector("code.poodle-code--inline")?.textContent).toBe("npm install");
    expect(container.querySelector(".poodle-code__toolbar")).toBeNull();
    expect(container.querySelector(".poodle-code__pre")).toBeNull();
  });

  it("projects wrap=anywhere on inline and block, and defaults to normal", () => {
    const unset = render(Code, { props: { source: "id" } });
    expect((unset.container.querySelector(".poodle-code") as HTMLElement).dataset.wrap).toBe("normal");

    const block = render(Code, { props: { source: "very-long-identifier", wrap: "anywhere" } });
    expect((block.container.querySelector(".poodle-code--block") as HTMLElement).dataset.wrap).toBe(
      "anywhere",
    );

    const inline = render(Code, {
      props: { source: "very-long-identifier", inline: true, wrap: "anywhere" },
    });
    expect((inline.container.querySelector("code.poodle-code--inline") as HTMLElement).dataset.wrap).toBe(
      "anywhere",
    );
  });

  it("shows the language label in the block toolbar", () => {
    const { container } = render(Code, { props: { source: "x", language: "typescript" } });
    expect(container.querySelector(".poodle-code__language")?.textContent).toBe("typescript");
  });

  it("writes the source to the clipboard and swaps the copy label to feedback", async () => {
    const writeText = clipboardStub();
    const { container } = render(Code, { props: { source: "echo hi" } });
    const button = container.querySelector(".poodle-code__copy") as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).toBe("Copy to clipboard");

    await fireEvent.click(button);

    expect(writeText).toHaveBeenCalledWith("echo hi");
    expect(button.getAttribute("aria-label")).toBe("Copied");
  });

  it("does not schedule a reset timer if clipboard write settles after unmount", async () => {
    vi.useFakeTimers();
    let resolveCopy!: () => void;
    let rejectCopy!: (reason?: unknown) => void;
    const writeText = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => (resolveCopy = resolve)))
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => (rejectCopy = reject)));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });

    try {
      const first = render(Code, { props: { source: "echo hi" } });
      await fireEvent.click(first.container.querySelector(".poodle-code__copy") as HTMLButtonElement);
      first.unmount();
      resolveCopy();
      await Promise.resolve();
      await Promise.resolve();
      expect(vi.getTimerCount()).toBe(0);

      const second = render(Code, { props: { source: "echo bye" } });
      await fireEvent.click(second.container.querySelector(".poodle-code__copy") as HTMLButtonElement);
      second.unmount();
      rejectCopy(new Error("denied"));
      await Promise.resolve();
      await Promise.resolve();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
