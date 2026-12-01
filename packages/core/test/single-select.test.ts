import { describe, expect, test } from "bun:test";

import { singleSelectTransition, type SingleSelectContext } from "../src/single-select.ts";

describe("singleSelectTransition", () => {
  const ctx: SingleSelectContext = {
    value: "a",
    options: [{ value: "a" }, { value: "b", disabled: true }, { value: "c" }],
    disabled: false,
  };

  test("disabled option, disabled group, unknown value, and same value are inert", () => {
    expect(singleSelectTransition(ctx, { type: "SELECT", value: "b" }).effects).toEqual([]);
    expect(singleSelectTransition({ ...ctx, disabled: true }, { type: "SELECT", value: "c" }).effects).toEqual([]);
    expect(singleSelectTransition(ctx, { type: "SELECT", value: "zz" }).effects).toEqual([]);
    expect(singleSelectTransition(ctx, { type: "SELECT", value: "a" }).effects).toEqual([]);
  });
});
