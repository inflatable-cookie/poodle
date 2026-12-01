import { describe, expect, test } from "bun:test";

import { findNextEnabledIndex } from "../src/nav.ts";

const items = [{ disabled: false }, { disabled: true }, { disabled: false }, { disabled: false }];

describe("findNextEnabledIndex", () => {
  test("wraps in both directions", () => {
    expect(findNextEnabledIndex(items, 3, 1)).toBe(0);
    expect(findNextEnabledIndex(items, 0, -1)).toBe(3);
  });

  test("returns startIndex when nothing else is enabled", () => {
    expect(findNextEnabledIndex([{ disabled: false }, { disabled: true }], 0, 1)).toBe(0);
  });

  test("honors isDisabled alias", () => {
    expect(findNextEnabledIndex([{ isDisabled: false }, { isDisabled: true }, {}], 0, 1)).toBe(2);
  });
});
