import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import CodeInput from "../src/CodeInput.svelte";

describe("CodeInput grouping (svelte)", () => {
  it("marks every boundary in an explicit group pattern", () => {
    const { container } = render(CodeInput, {
      props: { length: 20, groups: [5, 5, 5, 5], separator: "-", numbersOnly: false },
    });
    const slots = [...container.querySelectorAll(".poodle-code-input__slot")];
    const ends = slots
      .map((slot, index) =>
        slot.classList.contains("poodle-code-input__slot--group-end") ? index : null,
      )
      .filter((index) => index !== null);

    expect(ends).toEqual([4, 9, 14]);
    expect(
      [...container.querySelectorAll(".poodle-code-input__separator")].map(
        (separator) => separator.textContent,
      ),
    ).toEqual(["-", "-", "-"]);
  });

  it("does not invent grouping when no pattern is supplied", () => {
    const { container } = render(CodeInput, { props: { length: 6 } });
    expect(container.querySelectorAll(".poodle-code-input__slot--group-end")).toHaveLength(0);
    expect(container.querySelectorAll(".poodle-code-input__separator")).toHaveLength(0);
  });

  it("shows the completion validator result and clears it when incomplete", async () => {
    const validate = vi.fn((value: string) => ({ valid: value === "123456" }));
    const { container } = render(CodeInput, { props: { length: 6, validate } });
    const input = container.querySelector<HTMLInputElement>(".poodle-code-input__control")!;

    await fireEvent.input(input, { target: { value: "123456" } });
    await waitFor(() => expect(container.querySelector('[aria-label="Code check passed"]')).not.toBeNull());

    await fireEvent.input(input, { target: { value: "654321" } });
    await waitFor(() => expect(container.querySelector('[aria-label="Code check failed"]')).not.toBeNull());

    await fireEvent.input(input, { target: { value: "65432" } });
    expect(container.querySelector(".poodle-code-input__validation-indicator")).toBeNull();
    expect(validate).toHaveBeenCalledTimes(2);
  });

  it("ignores a completion response after the value changes", async () => {
    let resolveValidation!: (result: { valid: boolean }) => void;
    const validate = vi.fn(
      () => new Promise<{ valid: boolean }>((resolve) => (resolveValidation = resolve)),
    );
    const { container } = render(CodeInput, { props: { length: 6, validate } });
    const input = container.querySelector<HTMLInputElement>(".poodle-code-input__control")!;

    await fireEvent.input(input, { target: { value: "123456" } });
    await fireEvent.input(input, { target: { value: "12345" } });
    resolveValidation({ valid: true });

    await Promise.resolve();
    expect(container.querySelector(".poodle-code-input__validation-indicator")).toBeNull();
  });

  it("ignores a completion response that resolves or rejects after unmount", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let resolveValidation!: (result: { valid: boolean }) => void;
    let rejectValidation!: (reason?: unknown) => void;
    const validate = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise<{ valid: boolean }>((resolve) => (resolveValidation = resolve)),
      )
      .mockImplementationOnce(
        () => new Promise<{ valid: boolean }>((_resolve, reject) => (rejectValidation = reject)),
      );

    try {
      const first = render(CodeInput, { props: { length: 6, validate } });
      await fireEvent.input(first.container.querySelector<HTMLInputElement>(".poodle-code-input__control")!, {
        target: { value: "123456" },
      });
      first.unmount();
      resolveValidation({ valid: true });
      await new Promise((resolve) => setTimeout(resolve, 0));

      const second = render(CodeInput, { props: { length: 6, validate } });
      await fireEvent.input(second.container.querySelector<HTMLInputElement>(".poodle-code-input__control")!, {
        target: { value: "654321" },
      });
      second.unmount();
      rejectValidation(new Error("failed"));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
