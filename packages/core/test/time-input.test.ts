import { describe, expect, test } from "bun:test";

import {
  stepTimeSeconds,
  timeConstraintValid,
  timeInputContext,
  timeInputTransition,
  timeStepAligned,
  timeToSeconds,
} from "../src/time-input.ts";

describe("bounds and step alignment", () => {
  test("anchors the grid at midnight or min, and rejects off-grid direct entry", () => {
    expect(timeStepAligned({ hour: 9, minute: 5, second: 0 }, null, 300)).toBe(true);
    expect(timeStepAligned({ hour: 9, minute: 7, second: 0 }, null, 300)).toBe(false);
    expect(timeStepAligned({ hour: 8, minute: 0, second: 0 }, "08:00", 300)).toBe(true);
    expect(timeStepAligned({ hour: 8, minute: 5, second: 0 }, "08:00", 300)).toBe(true);
    expect(timeStepAligned({ hour: 8, minute: 7, second: 0 }, "08:00", 300)).toBe(false);
    expect(timeStepAligned({ hour: 0, minute: 0, second: 0 }, "22:00", 1800)).toBe(true);
    expect(timeConstraintValid("09:07", null, null, 300)).toBe(false);
  });
});

describe("stepping", () => {
  test("never emits an off-grid bound", () => {
    expect(stepTimeSeconds(timeToSeconds({ hour: 18, minute: 0, second: 0 }), 1, "08:00", "18:02", 300)).toBe(
      18 * 3600,
    );
    expect(timeConstraintValid("18:02", "08:00", "18:02", 300)).toBe(false);
    expect(stepTimeSeconds(null, -1, "08:00", "18:02", 300)).toBe(18 * 3600);
    expect(stepTimeSeconds(6 * 3600, 1, "22:00", "06:02", 1800)).toBe(6 * 3600);
    expect(stepTimeSeconds(null, -1, "22:00", "06:02", 1800)).toBe(6 * 3600);

    const atMax = timeInputContext({ committed: "18:00", min: "08:00", max: "18:02", step: 300 });
    const stepped = timeInputTransition(atMax, { type: "STEP", direction: 1 });
    expect(stepped.effects).toEqual([]);
    expect(stepped.context.committed).toBe("18:00");
  });
});

describe("draft transitions", () => {
  test("repeated blur, Escape, and clear stay inert; disabled events stay inert", () => {
    const empty = timeInputContext();
    expect(timeInputTransition(empty, { type: "BLUR" }).effects).toEqual([]);
    expect(timeInputTransition(empty, { type: "ESCAPE" }).effects).toEqual([]);
    expect(timeInputTransition(empty, { type: "CLEAR_ALL" }).effects).toEqual([]);

    const disabled = timeInputContext({ committed: "14:30", disabled: true });
    expect(timeInputTransition(disabled, { type: "DIGIT", segment: "hour", digit: 1 }).effects).toEqual([]);
    expect(timeInputTransition(disabled, { type: "STEP", direction: 1 }).effects).toEqual([]);
    expect(timeInputTransition(disabled, { type: "CLEAR_ALL" }).effects).toEqual([]);
    expect(timeInputTransition(disabled, { type: "COMMIT_TEXT", text: "15:00" }).effects).toEqual([]);
    expect(timeInputTransition(disabled, { type: "REPLACE", value: "08:00" }).context.committed).toBe("08:00");
  });
});
