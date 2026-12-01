import { describe, expect, test } from "bun:test";
import { normalizeAudioValue } from "../src/audio/laws";
import {
  createDragNumberContext,
  createFaderContext,
  createKnobContext,
  dragNumberTransition,
  faderTransition,
  knobTransition,
  knobVisualState,
} from "../src/audio/value-controls";

describe("knob machine", () => {
  test("publishes serializable visual drag state", () => {
    const context = knobTransition(createKnobContext({ value: 0.5 }), {
      type: "DRAG_BEGIN",
      position: 100,
      fine: false,
    }).context;
    const visual = knobVisualState(context);
    expect(visual.drag).toBe("coarse");
    expect(JSON.parse(JSON.stringify(visual))).toEqual(visual);
  });

  test("nudge past minimum clamps to the lower bound", () => {
    const context = createKnobContext({ value: 0.5, keyboardStep: 0.1 });
    expect(knobTransition(context, { type: "KEY_NUDGE", direction: -1, multiplier: 10 }).context.value).toBe(0);
  });

  test("logarithmic travel stays anchored to the gesture start", () => {
    const law = { type: "logarithmic" } as const;
    let context = createKnobContext({ value: 1000, min: 20, max: 50000, law, dragSensitivity: 100 });
    context = knobTransition(context, { type: "DRAG_BEGIN", position: 100, fine: false }).context;
    const startNorm = normalizeAudioValue(1000, 20, 50000, law);
    const moved = knobTransition(context, { type: "DRAG_MOVE", position: 90, fine: false }).context;
    expect(normalizeAudioValue(moved.value, 20, 50000, law)).toBeCloseTo(startNorm + 0.1, 9);
    // Anchoring means the second sample is measured from the start, not the
    // value the first sample produced.
    const again = knobTransition(moved, { type: "DRAG_MOVE", position: 90, fine: false }).context;
    expect(again.value).toBeCloseTo(moved.value, 9);
  });
});

describe("fader and drag-number machines", () => {
  test("fader detents resolve through a non-linear law", () => {
    // 1 kHz is the normalized midpoint of a 20 Hz .. 50 kHz logarithmic range.
    const law = { type: "logarithmic" } as const;
    let context = createFaderContext({ value: 200, min: 20, max: 50000, law, detents: [1000], detentSnap: 0.02 });
    context = faderTransition(context, { type: "DRAG_BEGIN", position: 0, fine: false }).context;
    const midpoint = normalizeAudioValue(1000, 20, 50000, law);
    expect(faderTransition(context, { type: "DRAG_SET_NORM", valueNorm: midpoint + 0.01, fine: false }).context.value).toBeCloseTo(1000, 9);
    expect(faderTransition(context, { type: "DRAG_SET_NORM", valueNorm: midpoint + 0.1, fine: false }).context.value).not.toBeCloseTo(1000, 9);
  });

  test("drag-number emits live values then commits", () => {
    let context = createDragNumberContext({ value: 10, min: 0, max: 20, dragSensitivity: 0.5 });
    context = dragNumberTransition(context, { type: "DRAG_BEGIN", position: 100, fine: false }).context;
    const moved = dragNumberTransition(context, { type: "DRAG_MOVE", position: 110, fine: false });
    expect(moved.context.value).toBe(15);
    expect(moved.effects).toEqual([{ type: "emitValueChange", value: 15 }]);
    expect(dragNumberTransition(moved.context, { type: "DRAG_END" }).effects).toEqual([
      { type: "emitValueCommit", value: 15 }, { type: "endGesture" },
    ]);
  });
});
