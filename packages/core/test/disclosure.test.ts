import { describe, expect, test } from "bun:test";

import { disclosureTransition } from "../src/disclosure.ts";

describe("disclosureTransition", () => {
  test("toggle flips and emits; disabled inert; SET_OPEN silent", () => {
    const opened = disclosureTransition({ open: false, disabled: false }, { type: "TOGGLE" });
    expect(opened.context.open).toBe(true);
    expect(opened.effects).toEqual([{ type: "emitOpenChange", open: true }]);

    const closed = disclosureTransition(opened.context, { type: "TOGGLE" });
    expect(closed.context.open).toBe(false);
    expect(closed.effects).toEqual([{ type: "emitOpenChange", open: false }]);

    expect(disclosureTransition({ open: false, disabled: true }, { type: "TOGGLE" }).effects).toEqual([]);
    expect(disclosureTransition({ open: false, disabled: false }, { type: "SET_OPEN", open: true }).effects).toEqual([]);
  });
});
