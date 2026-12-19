import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import Select from "../src/Select.svelte";
import type { SelectItems, SelectLoadContext } from "../src/types";

const options: SelectItems = [
  { value: "alpha", label: "Alpha" },
  { value: "beta", label: "Beta" },
];

describe("Select (svelte) dismissOnOutsideInteract", () => {
  const triggerOf = (container: HTMLElement) =>
    container.querySelector(".poodle-select__trigger") as HTMLButtonElement;

  // The listbox is portalled to the theme root, so `aria-controls` is the link
  // back, matching the other anchored overlay tests.
  const listboxOf = (container: HTMLElement) =>
    document.getElementById(triggerOf(container).getAttribute("aria-controls") ?? "") as HTMLElement;

  it("dismisses the listbox on outside mousedown by default", async () => {
    const { container } = render(Select, { props: { options, native: false } });
    await fireEvent.click(triggerOf(container));
    expect(listboxOf(container)).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    expect(listboxOf(container)).toBeNull();
  });

  it("keeps the listbox open on outside mousedown when dismissOnOutsideInteract=false", async () => {
    const { container } = render(Select, {
      props: { options, native: false, dismissOnOutsideInteract: false },
    });
    await fireEvent.click(triggerOf(container));
    expect(listboxOf(container)).not.toBeNull();

    await fireEvent.mouseDown(document.body);
    expect(listboxOf(container)).not.toBeNull();
  });
});

describe("Select (svelte) ghost variant", () => {
  it("keeps the chevron indicator on the non-searchable trigger", () => {
    const { container } = render(Select, {
      props: { options, native: false, variant: "ghost" },
    });

    // b031: ghost drops the border and the fill, not the dropdown signal.
    expect(container.querySelector(".poodle-select__indicator-button")).not.toBeNull();
  });

  it("stamps data-variant on the native root", () => {
    const { container } = render(Select, {
      props: { options, variant: "ghost" },
    });

    const root = container.querySelector(".poodle-select");
    expect(root?.classList.contains("poodle-select--custom")).toBe(false);
    expect(root?.getAttribute("data-variant")).toBe("ghost");
  });
});

/**
 * g14.007 retained regression. An option identified only by
 * `${listboxId}-option-${index}` cannot be addressed stably by anything — a
 * consumer's test, an automation script, or a parity harness. `Tabs` already
 * exposed `data-value`; `Select` and `Menu` now match it.
 */
describe("Select (svelte) option identity", () => {
  it("addresses every option by its value", async () => {
    const { container } = render(Select, { props: { options, native: false } });
    await fireEvent.click(container.querySelector(".poodle-select__trigger") as HTMLElement);

    const values = [...document.querySelectorAll('[role="option"]')].map((el) =>
      el.getAttribute("data-value"),
    );
    expect(values).toEqual(["alpha", "beta"]);
  });
});

describe("Select (svelte) searchable committed values", () => {
  const inputOf = (container: HTMLElement) =>
    container.querySelector(".poodle-select__input") as HTMLInputElement;
  const indicatorOf = (container: HTMLElement) =>
    container.querySelector(".poodle-select__indicator-button") as HTMLButtonElement;

  it("opens unfiltered and lets a different option be selected by click", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: { options, defaultValue: "alpha", searchable: true, native: false, onValueChange },
    });

    await fireEvent.click(indicatorOf(container));

    expect(inputOf(container).value).toBe("");
    expect([...document.querySelectorAll('[role="option"]')].map((option) => option.getAttribute("data-value"))).toEqual([
      "alpha",
      "beta",
    ]);

    const beta = document.querySelector('[role="option"][data-value="beta"]') as HTMLElement;
    await fireEvent.mouseDown(beta);
    await fireEvent.click(beta);

    expect(onValueChange).toHaveBeenCalledWith("beta");
    expect(inputOf(container).value).toBe("Beta");
  });

  it("lets typing replace the committed label and choose another option", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: { options, defaultValue: "alpha", searchable: true, native: false, onValueChange },
    });

    await fireEvent.click(indicatorOf(container));
    await fireEvent.input(inputOf(container), { target: { value: "Be" } });
    expect([...document.querySelectorAll('[role="option"]')].map((option) => option.getAttribute("data-value"))).toEqual([
      "beta",
    ]);
    await fireEvent.keyDown(inputOf(container), { key: "Enter" });

    expect(onValueChange).toHaveBeenCalledWith("beta");
    expect(inputOf(container).value).toBe("Beta");
  });
});

describe("Select (svelte) semantic machine", () => {
  const triggerOf = (container: HTMLElement) =>
    container.querySelector(".poodle-select__trigger") as HTMLButtonElement;
  const inputOf = (container: HTMLElement) =>
    container.querySelector(".poodle-select__input") as HTMLInputElement;
  const listboxOf = (container: HTMLElement) =>
    document.querySelector('[role="listbox"]') as HTMLElement | null;

  it("reports query edits without committing a value", async () => {
    const onValueChange = vi.fn();
    const onQueryChange = vi.fn();
    const onOpenChange = vi.fn();
    const { container } = render(Select, {
      props: {
        options,
        searchable: true,
        freeform: true,
        native: false,
        onValueChange,
        onQueryChange,
        onOpenChange,
      },
    });

    await fireEvent.input(inputOf(container), { target: { value: "al" } });

    expect(onQueryChange.mock.calls.map((call) => call[0])).toEqual(["al"]);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onOpenChange.mock.calls.map((call) => call[0])).toEqual([true]);
  });

  it("commits a highlighted option on Enter and reports value after query", async () => {
    const onValueChange = vi.fn();
    const onQueryChange = vi.fn();
    const onOpenChange = vi.fn();
    const { container } = render(Select, {
      props: {
        options,
        searchable: true,
        freeform: true,
        native: false,
        onValueChange,
        onQueryChange,
        onOpenChange,
      },
    });

    await fireEvent.input(inputOf(container), { target: { value: "be" } });
    await fireEvent.keyDown(inputOf(container), { key: "Enter" });

    expect(onQueryChange.mock.calls.map((call) => call[0])).toEqual(["be", "Beta"]);
    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual(["beta"]);
    expect(onOpenChange.mock.calls.map((call) => call[0])).toEqual([true, false]);
  });

  it("commits freeform text on Enter when no option is highlighted", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: { options, searchable: true, freeform: true, native: false, onValueChange },
    });

    await fireEvent.input(inputOf(container), { target: { value: "kiwi" } });
    await fireEvent.keyDown(inputOf(container), { key: "Enter" });

    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual(["kiwi"]);
  });

  it("does not commit freeform text on Tab or Escape", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: { options, searchable: true, freeform: true, native: false, onValueChange },
    });

    await fireEvent.input(inputOf(container), { target: { value: "kiwi" } });
    await fireEvent.keyDown(inputOf(container), { key: "Escape" });
    expect(onValueChange).not.toHaveBeenCalled();
    expect(listboxOf(container)).toBeNull();

    await fireEvent.input(inputOf(container), { target: { value: "kiwi" } });
    await fireEvent.keyDown(inputOf(container), { key: "Tab" });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("commits freeform text on control blur when no option is highlighted", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: { options, searchable: true, freeform: true, native: false, onValueChange },
    });

    await fireEvent.input(inputOf(container), { target: { value: "kiwi" } });
    await fireEvent.focusOut(container.querySelector(".poodle-select") as HTMLElement, {
      relatedTarget: document.body,
    });

    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual(["kiwi"]);
  });

  it("does not commit a draft query before an option click", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: { options, searchable: true, freeform: true, native: false, onValueChange },
    });

    await fireEvent.input(inputOf(container), { target: { value: "al" } });
    const option = document.querySelector('[data-value="alpha"]') as HTMLElement;
    await fireEvent.mouseDown(option);
    await fireEvent.click(option);

    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual(["alpha"]);
  });

  it("clamps arrow movement and skips a disabled option", async () => {
    const { container } = render(Select, {
      props: {
        options: [
          { value: "alpha", label: "Alpha" },
          { value: "skip", label: "Skip", disabled: true },
          { value: "beta", label: "Beta" },
        ],
        native: false,
      },
    });

    await fireEvent.click(triggerOf(container));
    const trigger = triggerOf(container);
    await fireEvent.keyDown(trigger, { key: "ArrowDown" });
    await fireEvent.keyDown(trigger, { key: "ArrowDown" });

    const highlighted = [...document.querySelectorAll('[role="option"]')].map((el) =>
      el.getAttribute("data-highlighted"),
    );
    expect(highlighted).toEqual(["false", "false", "true"]);
  });

  it("highlights the first enabled query match even when the selected option also matches later", async () => {
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: {
        options: [
          { value: "apple", label: "Apple" },
          { value: "apricot", label: "Apricot" },
        ],
        value: "apricot",
        searchable: true,
        native: false,
        onValueChange,
      },
    });

    await fireEvent.input(inputOf(container), { target: { value: "ap" } });
    const highlighted = [...document.querySelectorAll('[role="option"]')].map((el) =>
      el.getAttribute("data-highlighted"),
    );
    expect(highlighted).toEqual(["true", "false"]);

    await fireEvent.keyDown(inputOf(container), { key: "Enter" });
    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual(["apple"]);
  });

  it("reconciles lazy option results without a duplicate query callback", async () => {
    const onQueryChange = vi.fn();
    const onValueChange = vi.fn();
    const loadOptions = vi.fn(async (context?: SelectLoadContext) => {
      const query = context?.query;
      await Promise.resolve();
      if (query === "ap") {
        return [
          { value: "apple", label: "Apple" },
          { value: "apricot", label: "Apricot" },
        ];
      }
      return [
        { value: "apricot", label: "Apricot" },
        { value: "banana", label: "Banana" },
      ];
    });
    const { container } = render(Select, {
      props: {
        loadOptions,
        value: "apricot",
        searchable: true,
        native: false,
        onQueryChange,
        onValueChange,
      },
    });

    await fireEvent.input(inputOf(container), { target: { value: "ap" } });
    expect(onQueryChange.mock.calls.map((call) => call[0])).toEqual(["ap"]);

    await waitFor(() => {
      expect([...document.querySelectorAll('[role="option"]')].map((el) => el.getAttribute("data-value"))).toEqual([
        "apple",
        "apricot",
      ]);
    });

    const highlighted = [...document.querySelectorAll('[role="option"]')].map((el) =>
      el.getAttribute("data-highlighted"),
    );
    expect(highlighted).toEqual(["true", "false"]);

    await fireEvent.keyDown(inputOf(container), { key: "Enter" });
    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual(["apple"]);
    expect(onQueryChange.mock.calls.map((call) => call[0])).toEqual(["ap", "Apple"]);
  });

  it("does not emit a second toggle from clear", async () => {
    const onOpenChange = vi.fn();
    const onValueChange = vi.fn();
    const { container } = render(Select, {
      props: {
        options,
        native: false,
        clearable: true,
        value: "alpha",
        onOpenChange,
        onValueChange,
      },
    });

    await fireEvent.click(triggerOf(container));
    onOpenChange.mockClear();
    await fireEvent.click(container.querySelector(".poodle-select__clear") as HTMLElement);

    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual([""]);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(listboxOf(container)).not.toBeNull();
  });

  it("ignores lazy option results that resolve or reject after unmount", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let resolveLoad!: (items: SelectItems) => void;
    let rejectLoad!: (reason?: unknown) => void;
    const loadOptions = vi
      .fn()
      .mockImplementationOnce(() => new Promise<SelectItems>((resolve) => (resolveLoad = resolve)))
      .mockImplementationOnce(() => new Promise<SelectItems>((_resolve, reject) => (rejectLoad = reject)));

    try {
      const first = render(Select, { props: { loadOptions, native: false } });
      await fireEvent.click(triggerOf(first.container));
      await waitFor(() => expect(loadOptions).toHaveBeenCalledTimes(1));
      first.unmount();
      resolveLoad([{ value: "late", label: "Late" }]);
      await new Promise((resolve) => setTimeout(resolve, 0));

      const second = render(Select, { props: { loadOptions, native: false } });
      await waitFor(() => expect(loadOptions).toHaveBeenCalledTimes(2));
      second.unmount();
      rejectLoad(new Error("failed"));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
