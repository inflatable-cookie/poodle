import { describe, expect, test } from "bun:test";

import { modalTransition, type ModalContext } from "../src/modal.ts";

function ctx(overrides: Partial<ModalContext> = {}): ModalContext {
  return { dismissOnEscape: true, dismissOnBackdrop: true, ...overrides };
}

describe("modalTransition", () => {
  test("user close paths emit request-close before open-change, then unlock and restore", () => {
    for (const event of [{ type: "REQUEST_CLOSE" }, { type: "ESCAPE" }, { type: "BACKDROP_CLICK" }] as const) {
      const result = modalTransition("open", ctx(), event);

      expect(result.state).toBe("closed");
      expect(result.effects).toEqual([
        { type: "emitRequestClose" },
        { type: "emitOpenChange", open: false },
        { type: "unlockBodyScroll" },
        { type: "restoreFocus" },
      ]);
    }
  });

  test("events in the wrong state are inert", () => {
    expect(modalTransition("open", ctx(), { type: "OPEN" }).effects).toEqual([]);
    expect(modalTransition("closed", ctx(), { type: "ESCAPE" }).effects).toEqual([]);
    expect(modalTransition("closed", ctx(), { type: "CLOSE" }).effects).toEqual([]);
  });
});
