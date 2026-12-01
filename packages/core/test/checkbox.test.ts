import { describe, expect, test } from "bun:test";

import { checkboxParts, checkboxState, type CheckboxContext } from "../src/checkbox.ts";

function ctx(overrides: Partial<CheckboxContext> = {}): CheckboxContext {
  return { checked: false, mixed: false, disabled: false, readOnly: false, ...overrides };
}

describe("checkboxState / checkboxParts", () => {
  test("data-state reflects mixed > checked > unchecked", () => {
    expect(checkboxState(ctx({ mixed: true, checked: true }))).toBe("mixed");
    expect(checkboxState(ctx({ checked: true }))).toBe("checked");
    expect(checkboxState(ctx())).toBe("unchecked");
  });

  test("aria-label only applies without a visible label", () => {
    const props = { ariaLabel: "Accept", describedBy: null, hasVisibleLabel: false };
    expect(checkboxParts(ctx(), props).control["aria-label"]).toBe("Accept");
    expect(checkboxParts(ctx(), { ...props, hasVisibleLabel: true }).control["aria-label"]).toBeUndefined();
  });

  test("aria-readonly set only when readOnly", () => {
    const props = { hasVisibleLabel: true };
    expect(checkboxParts(ctx({ readOnly: true }), props).control["aria-readonly"]).toBe("true");
    expect(checkboxParts(ctx(), props).control["aria-readonly"]).toBeUndefined();
  });
});
