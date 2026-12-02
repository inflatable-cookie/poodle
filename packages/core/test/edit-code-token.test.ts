import { describe, expect, test } from "bun:test";

import { listReorderKeyIntent } from "../src/edit.ts";
import {
  clampCodePosition,
  codeGroupEndIndices,
  codeInsertReplacement,
  codeSelectionRange,
  codeSlotSelection,
  sanitizeCodeValue,
} from "../src/code-input.ts";
import { mergeTokens, splitTokenInput, tokenBackspaceRemoves } from "../src/token.ts";

describe("listReorderKeyIntent", () => {
  test("space grabs and drops; escape cancels only during a grab", () => {
    expect(listReorderKeyIntent(" ", 2, null, 5)).toEqual({ type: "grab" });
    expect(listReorderKeyIntent("Enter", 2, 2, 5)).toEqual({ type: "drop" });
    expect(listReorderKeyIntent("Escape", 2, 2, 5)).toEqual({ type: "cancelGrab" });
    expect(listReorderKeyIntent("Escape", 2, null, 5)).toBeNull();
  });

  test("arrows move the grabbed item when active, else the focused one; boundaries report", () => {
    expect(listReorderKeyIntent("ArrowDown", 1, null, 5)).toEqual({ type: "move", from: 1, to: 2 });
    expect(listReorderKeyIntent("ArrowUp", 1, 3, 5)).toEqual({ type: "move", from: 3, to: 2 });
    expect(listReorderKeyIntent("ArrowUp", 0, null, 5)).toEqual({ type: "boundary" });
    expect(listReorderKeyIntent("ArrowDown", 4, null, 5)).toEqual({ type: "boundary" });
    expect(listReorderKeyIntent("a", 1, null, 5)).toBeNull();
  });
});

describe("code-input math", () => {
  test("group ends derive from a complete positive partition", () => {
    expect(codeGroupEndIndices(20, [5, 5, 5, 5])).toEqual([4, 9, 14]);
    expect(codeGroupEndIndices(6, [3, 3])).toEqual([2]);
    expect(codeGroupEndIndices(6, [6])).toEqual([]);
  });

  test("invalid and partial group patterns do not alter presentation", () => {
    expect(codeGroupEndIndices(6, [3, 2])).toEqual([]);
    expect(codeGroupEndIndices(6, [3, 0, 3])).toEqual([]);
    expect(codeGroupEndIndices(6, [3, 1.5, 1.5])).toEqual([]);
    expect(codeGroupEndIndices(6, null)).toEqual([]);
  });

  test("sanitize strips non-digits when numbersOnly and caps length", () => {
    expect(sanitizeCodeValue("1a2b3c4d5e6f7", 6, true)).toBe("123456");
    expect(sanitizeCodeValue("abc123", 4, false)).toBe("abc1");
  });

  test("position clamps into the filled prefix", () => {
    expect(clampCodePosition(9, 3, 6)).toBe(3);
    expect(clampCodePosition(-1, 3, 6)).toBe(0);
    expect(clampCodePosition(5, 6, 6)).toBe(5);
  });

  test("selection ranges select the filled digit when asked", () => {
    expect(codeSelectionRange(2, 4, true)).toEqual({ start: 2, end: 3 });
    expect(codeSelectionRange(4, 4, true)).toEqual({ start: 4, end: 4 });
    expect(codeSlotSelection(1, 4)).toEqual({ start: 1, end: 2 });
    expect(codeSlotSelection(5, 3)).toEqual({ start: 3, end: 3 });
  });

  test("insert replacement overwrites and advances the caret", () => {
    expect(codeInsertReplacement("123456", "9", 2, 2, 6, true)).toEqual({ value: "129456", caret: 3 });
    expect(codeInsertReplacement("123", "78", 3, 3, 6, true)).toEqual({ value: "12378", caret: 5 });
    expect(codeInsertReplacement("123", "x", 1, 1, 6, true)).toBeNull();
  });
});

describe("token machinery", () => {
  test("merge dedupes when asked", () => {
    expect(mergeTokens(["a"], ["b", "a"], true)).toEqual(["a", "b"]);
    expect(mergeTokens(["a"], ["b", "a"], false)).toEqual(["a", "b", "a"]);
  });

  test("split commits completed parts and keeps the remainder", () => {
    expect(splitTokenInput("one,two;thr", [",", ";"])).toEqual({ committed: ["one", "two"], remainder: "thr" });
    expect(splitTokenInput("one,", [",", ";"])).toEqual({ committed: ["one", ""], remainder: "" });
    expect(splitTokenInput("a.b[c", [".", "["])).toEqual({ committed: ["a", "b"], remainder: "c" });
    expect(splitTokenInput("plain", [",", ";"])).toBeNull();
    expect(splitTokenInput("plain", [])).toBeNull();
    expect(splitTokenInput("plain", [""])).toBeNull();
  });

  test("separators are literal in the character class, including '-', ']', '\\\\' and '^'", () => {
    expect(splitTokenInput("a-b!c", ["!", "-", "z"])).toEqual({ committed: ["a", "b"], remainder: "c" });
    expect(splitTokenInput("abc", ["!", "-", "z"])).toBeNull();
    expect(splitTokenInput("a]b\\c^d", ["]", "\\", "^"])).toEqual({
      committed: ["a", "b", "c"],
      remainder: "d",
    });
  });

  test("astral separators match whole code points, not surrogate halves", () => {
    expect(splitTokenInput("a😀b😀c", ["😀"])).toEqual({ committed: ["a", "b"], remainder: "c" });
    expect(splitTokenInput("a😁b", ["😀"])).toBeNull();
  });

  test("backspace removes the last chip only on empty input", () => {
    expect(tokenBackspaceRemoves("", 3)).toBe(true);
    expect(tokenBackspaceRemoves("x", 3)).toBe(false);
    expect(tokenBackspaceRemoves("", 0)).toBe(false);
  });
});
