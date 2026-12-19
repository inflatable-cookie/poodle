import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import TextInput from "../src/TextInput.svelte";

// Focus parity with the React implementation (see TextInput.test.tsx): the
// `autofocus` prop is a web-native attribute forwarded to both the input and
// the textarea branches (falsy -> attribute absent), and the exported `focus()`
// moves focus to the underlying control. Svelte renders the attribute and the
// browser focuses; React's `autoFocus` focuses on mount instead — same
// browser-visible result, asserted per mechanism in each suite.
describe("TextInput (svelte)", () => {
  it("renders autofocus on the input when true", () => {
    const { container } = render(TextInput, { props: { id: "t1", autofocus: true } });
    expect(container.querySelector("input")!.hasAttribute("autofocus")).toBe(true);
  });

  it("omits autofocus on the input when false", () => {
    const { container } = render(TextInput, { props: { id: "t1", autofocus: false } });
    expect(container.querySelector("input")!.hasAttribute("autofocus")).toBe(false);
  });

  it("renders autofocus on the textarea in multiline mode when true", () => {
    const { container } = render(TextInput, { props: { id: "t1", type: "multiline", autofocus: true } });
    expect(container.querySelector("textarea")!.hasAttribute("autofocus")).toBe(true);
  });

  it("omits autofocus on the textarea in multiline mode when false", () => {
    const { container } = render(TextInput, { props: { id: "t1", type: "multiline", autofocus: false } });
    expect(container.querySelector("textarea")!.hasAttribute("autofocus")).toBe(false);
  });

  it("focus() moves focus to the underlying control", () => {
    const { component, container } = render(TextInput, { props: { id: "t1" } });
    const input = container.querySelector("input")!;
    (component as unknown as { focus: () => void }).focus();
    expect(document.activeElement).toBe(input);
  });

  it("passes required, inputMode, and enterKeyHint through to the textarea in multiline mode", () => {
    const { container } = render(TextInput, {
      props: {
        id: "t1",
        type: "multiline",
        required: true,
        enterKeyHint: "send",
        inputMode: "text",
      },
    });
    const textarea = container.querySelector("textarea")!;
    expect(textarea.hasAttribute("required")).toBe(true);
    expect(textarea.getAttribute("enterkeyhint")).toBe("send");
    expect(textarea.getAttribute("inputmode")).toBe("text");
  });
});

/**
 * g14.006 retained regression: clearing a search field is two portable
 * signals in one order — the value change first, then the clear command. A
 * host that reads only `clear` and a host that reads only `valueChange` both
 * have to see the field empty.
 */
describe("TextInput (svelte) search clear", () => {
  it("emits valueChange with the empty value before clear", async () => {
    const order: string[] = [];
    const { container } = render(TextInput, {
      props: {
        id: "search",
        type: "search",
        value: "kick",
        onValueChange: (value: string) => order.push(`valueChange:${value}`),
        onClear: () => order.push("clear"),
      },
    });

    await fireEvent.click(container.querySelector(".poodle-text-input__clear") as HTMLElement);

    expect(order).toEqual(["valueChange:", "clear"]);
  });
});

/**
 * g16.007: the portable command and suppression rules, asserted beside the
 * native mounted proof so the two cannot drift. Enter submits the current
 * value and Escape cancels — neither is allowed to edit the field on its own,
 * because a controlled host owns the value and only `valueChange` may move it.
 */
describe("TextInput (svelte) submit and cancel", () => {
  it("submits the current value on Enter without changing it", async () => {
    const submitted: string[] = [];
    const changed: string[] = [];
    const { container } = render(TextInput, {
      props: {
        id: "command",
        value: "kick",
        onSubmit: (value: string) => submitted.push(value),
        onValueChange: (value: string) => changed.push(value),
      },
    });

    await fireEvent.keyDown(container.querySelector("input")!, { key: "Enter" });

    expect(submitted).toEqual(["kick"]);
    expect(changed).toEqual([]);
    expect(container.querySelector("input")!.value).toBe("kick");
  });

  it("cancels on Escape without changing the value", async () => {
    const cancelled: string[] = [];
    const changed: string[] = [];
    const { container } = render(TextInput, {
      props: {
        id: "command",
        value: "kick",
        onCancel: () => cancelled.push("cancel"),
        onValueChange: (value: string) => changed.push(value),
      },
    });

    await fireEvent.keyDown(container.querySelector("input")!, { key: "Escape" });

    expect(cancelled).toEqual(["cancel"]);
    expect(changed).toEqual([]);
    expect(container.querySelector("input")!.value).toBe("kick");
  });
});

/**
 * g16.007: disabled is inert; read-only stays a real field that can be read
 * from and commanded but never edited. The clear control is the one part of a
 * search field a pointer can reach, so its absence is what "cannot mutate"
 * looks like from outside.
 */
describe("TextInput (svelte) disabled and read-only", () => {
  it("disables the control and renders no clear button", () => {
    const { container } = render(TextInput, {
      props: { id: "search", type: "search", value: "kick", disabled: true },
    });
    expect(container.querySelector("input")!.disabled).toBe(true);
    expect(container.querySelector(".poodle-text-input__clear")).toBeNull();
  });

  it("marks a read-only control readonly and renders no clear button", () => {
    const { container } = render(TextInput, {
      props: { id: "search", type: "search", value: "kick", readOnly: true },
    });
    const input = container.querySelector("input")!;
    expect(input.readOnly).toBe(true);
    expect(input.disabled).toBe(false);
    expect(container.querySelector(".poodle-text-input__clear")).toBeNull();
  });

  it("still submits from a read-only control", async () => {
    const submitted: string[] = [];
    const { container } = render(TextInput, {
      props: {
        id: "search",
        value: "kick",
        readOnly: true,
        onSubmit: (value: string) => submitted.push(value),
      },
    });

    await fireEvent.keyDown(container.querySelector("input")!, { key: "Enter" });

    expect(submitted).toEqual(["kick"]);
  });

  it("forwards maxLength to the native limit", () => {
    const { container } = render(TextInput, { props: { id: "t1", maxLength: 4 } });
    expect(container.querySelector("input")!.getAttribute("maxlength")).toBe("4");
  });
});

describe("TextInput (svelte) leading and trailing icons", () => {
  it("renders a leading icon affordance and data-has-leading attribute", () => {
    const { container } = render(TextInput, {
      props: {
        id: "leading-field",
        leadingIcon: "search",
        placeholder: "Search components…",
      },
    });
    const root = container.querySelector(".poodle-text-input") as HTMLElement;
    expect(root.getAttribute("data-has-leading")).toBe("true");
    expect(
      root.querySelector(".poodle-text-input__affordance--leading")?.getAttribute("data-icon"),
    ).toBe("search");
  });

  it("renders a trailing icon affordance and data-has-trailing attribute", () => {
    const { container } = render(TextInput, {
      props: {
        id: "trailing-field",
        trailingIcon: "x-circle",
        value: "Some text",
      },
    });
    const root = container.querySelector(".poodle-text-input") as HTMLElement;
    expect(root.getAttribute("data-has-trailing")).toBe("true");
    expect(
      root.querySelector(".poodle-text-input__affordance--trailing")?.getAttribute("data-icon"),
    ).toBe("x-circle");
  });
});

describe("TextInput (svelte) async validation lifecycle", () => {
  it("ignores validation results that resolve or reject after unmount", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onValidationChange = vi.fn();
    let resolveValidation!: (result: { valid: boolean; message?: string }) => void;
    let rejectValidation!: (reason?: unknown) => void;
    const validate = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<{ valid: boolean; message?: string }>((resolve) => {
            resolveValidation = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<{ valid: boolean; message?: string }>((_resolve, reject) => {
            rejectValidation = reject;
          }),
      );

    try {
      const first = render(TextInput, {
        props: { id: "t-resolve", value: "alpha", validationDebounce: 0, validate, onValidationChange },
      });
      await waitFor(() => expect(validate).toHaveBeenCalledTimes(1));
      onValidationChange.mockClear();
      first.unmount();
      resolveValidation({ valid: false, message: "late" });
      await new Promise((resolve) => setTimeout(resolve, 0));

      const second = render(TextInput, {
        props: {
          id: "t-reject",
          type: "slug",
          value: "beta",
          validationDebounce: 0,
          validate,
          onValidationChange,
        },
      });
      await waitFor(() => expect(validate).toHaveBeenCalledTimes(2));
      onValidationChange.mockClear();
      second.unmount();
      rejectValidation(new Error("failed"));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(onValidationChange).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("ignores a superseded validation response with the same value and context", async () => {
    const releases: Array<(result: { valid: boolean; message?: string }) => void> = [];
    const validate = vi.fn(
      () =>
        new Promise<{ valid: boolean; message?: string }>((resolve) => {
          releases.push(resolve);
        }),
    );
    const onValidationChange = vi.fn();
    const { container } = render(TextInput, {
      props: { id: "t-overlap", value: "alpha", validationDebounce: 0, validate, onValidationChange },
    });
    const input = container.querySelector("input")!;

    await waitFor(() => expect(releases).toHaveLength(1));
    await fireEvent.blur(input);
    await waitFor(() => expect(releases).toHaveLength(2));

    releases[0]!({ valid: false, message: "stale" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onValidationChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: "invalid", message: "stale" }),
    );

    releases[1]!({ valid: true, message: "" });
    await waitFor(() =>
      expect(onValidationChange).toHaveBeenCalledWith(
        expect.objectContaining({ status: "valid", valid: true }),
      ),
    );
  });
});
