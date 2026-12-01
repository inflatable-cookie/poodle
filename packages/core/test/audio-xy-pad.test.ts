import { describe, expect, test } from "bun:test";
import { createXYPadContext, xyPadTransition, xyPadVisualState } from "../src/audio/xy-pad";

describe("xy pad machine", () => {
  test("honors custom keyboard step, y-min bound, and serializable visual state", () => {
    let context = createXYPadContext({ x: 0.5, y: 0.5, keyboardStepX: 0.1 });
    context = xyPadTransition(context, { type: "NUDGE", axis: "x", direction: 1 }).context;
    expect(context.x).toBe(0.6);
    context = xyPadTransition(context, { type: "BOUND", axis: "y", bound: "min" }).context;
    expect(context.y).toBe(0);
    expect(JSON.parse(JSON.stringify(xyPadVisualState(context)))).toEqual(xyPadVisualState(context));
  });
});
