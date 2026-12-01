import { describe, expect, test } from "bun:test";

import { buildVisiblePages, canRequestPage } from "../src/pagination.ts";

describe("buildVisiblePages", () => {
  test("windows around the current page with boundary pages and ellipses", () => {
    expect(buildVisiblePages(5, 10, 1)).toEqual([1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
    expect(buildVisiblePages(1, 3, 1)).toEqual([1, 2, 3]);
    expect(buildVisiblePages(1, 1, 1)).toEqual([1]);
  });
});

describe("canRequestPage", () => {
  test("bounds, integrality, and no-op navigation", () => {
    expect(canRequestPage(2, 1, 5)).toBe(true);
    expect(canRequestPage(0, 1, 5)).toBe(false);
    expect(canRequestPage(6, 1, 5)).toBe(false);
    expect(canRequestPage(1, 1, 5)).toBe(false);
    expect(canRequestPage(2.5, 1, 5)).toBe(false);
  });
});
