import { describe, expect, test } from "bun:test";

import { isValidHex, normalizeHex } from "../src/color.ts";
import { setDurationSegment } from "../src/duration.ts";

describe("color conversions", () => {
  test("hex validation and normalization", () => {
    expect(isValidHex("#ff0000")).toBe(true);
    expect(isValidHex("#f00")).toBe(true);
    expect(isValidHex("red")).toBe(false);
    expect(normalizeHex("#F00")).toBe("#ff0000");
  });
});

describe("duration segments", () => {
  const base = { hours: 1, minutes: 59, seconds: 59 };

  test("direct entry clamps into segment range", () => {
    expect(setDurationSegment(base, "minutes", 75, 99).minutes).toBe(59);
    expect(setDurationSegment(base, "hours", 200, 99).hours).toBe(99);
    expect(setDurationSegment(base, "seconds", -5, 99).seconds).toBe(0);
  });
});
