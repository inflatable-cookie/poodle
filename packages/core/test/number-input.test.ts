import { describe, expect, test } from "bun:test";

import {
  formatShortestDecimal,
  NUMBER_INPUT_MAX_PRECISION,
  numberInBounds,
  numberInputConfigValid,
  numberStepAligned,
  stepNumberValue,
} from "../src/number-input.ts";

describe("shortest decimal formatting", () => {
  test("expands scientific notation to portable base-10 text", () => {
    expect(formatShortestDecimal(1e21)).toBe("1000000000000000000000");
    expect(formatShortestDecimal(1e-17)).toBe("0.00000000000000001");
    expect(formatShortestDecimal(1e21)).not.toMatch(/e/i);
    expect(formatShortestDecimal(1e-17)).not.toMatch(/e/i);
  });
});

describe("config, bounds, and step", () => {
  test("rejects invalid authored configuration", () => {
    expect(numberInputConfigValid({ step: 0 })).toBe(false);
    expect(numberInputConfigValid({ step: -1 })).toBe(false);
    expect(numberInputConfigValid({ precision: 1.5 })).toBe(false);
    expect(numberInputConfigValid({ precision: -1 })).toBe(false);
    expect(numberInputConfigValid({ precision: NUMBER_INPUT_MAX_PRECISION })).toBe(true);
    expect(numberInputConfigValid({ precision: NUMBER_INPUT_MAX_PRECISION + 1 })).toBe(false);
    expect(numberInputConfigValid({ precision: Number.MAX_SAFE_INTEGER })).toBe(false);
    expect(numberInputConfigValid({ min: 5, max: 1 })).toBe(false);
    expect(numberInputConfigValid({ min: Number.NaN })).toBe(false);
    expect(numberInputConfigValid({ step: null, precision: 2 })).toBe(true);
  });

  test("anchors step alignment at min or zero", () => {
    expect(numberStepAligned(1, null, 1)).toBe(true);
    expect(numberStepAligned(0.3, null, 0.1)).toBe(true);
    expect(numberStepAligned(0.3, null, 0.2)).toBe(false);
    expect(numberStepAligned(1.2, 1, 0.1)).toBe(true);
    expect(numberStepAligned(1.25, 1, 0.1)).toBe(false);
    expect(numberInBounds(5, 0, 10)).toBe(true);
    expect(numberInBounds(11, 0, 10)).toBe(false);
  });
});

describe("stepping", () => {
  test("starts from empty at min or zero and stops before invalid results", () => {
    expect(stepNumberValue(null, 1, null, null, null, null)).toBe(0);
    expect(stepNumberValue(null, 1, 5, 10, 1, null)).toBe(5);
    expect(stepNumberValue(10, 1, 0, 10, 1, null)).toBeNull();
    expect(stepNumberValue(0, -1, 0, 10, 1, null)).toBeNull();
    expect(stepNumberValue(1.2, 1, null, null, 0.1, 1)).toBe(1.3);
  });
});
