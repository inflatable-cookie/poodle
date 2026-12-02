import { describe, expect, test } from "vitest";
import vectors from "../../contracts/headless/vectors/integration.json";
import { restrictMotionPolicy, type MotionPolicy } from "../src/motion-policy";
import {
  modelConnectionSetupTransition,
  type ModelConnectionSetupEvent,
  type ModelConnectionSetupStage,
} from "../src/model-connection";
import { audioMeterTransition, createAudioMeterContext } from "../src/audio/meter";
import {
  createKeyboardContext,
  keyboardTransition,
  type KeyboardEvent,
} from "../src/audio/keyboard";
import {
  createWaveformContext,
  waveformTransition,
  type WaveformEvent,
} from "../src/audio/waveform";

describe("shared integration vectors", () => {
  test("motionPolicy restriction", () => {
    for (const row of vectors.motionPolicy) {
      expect(
        restrictMotionPolicy(
          row.ancestor as MotionPolicy | null,
          row.requested as MotionPolicy | null,
        ),
      ).toBe(row.expect);
    }
  });
  test("modelConnection setup guards", () => {
    for (const row of vectors.modelConnection) {
      const result = modelConnectionSetupTransition(
        {
          stage: row.stage as ModelConnectionSetupStage,
          value: row.value,
          query: "",
          options: [
            {
              id: "route",
              providerLabel: "Provider",
              routeLabel: null,
              description: null,
              group: "group",
              keywords: [],
              availability: "available",
              availabilityLabel: "Available",
              isDisabled: false,
              requiresConfiguration: false,
            },
          ],
          canSubmit: true,
          isPending: row.pending,
        },
        { type: row.event } as ModelConnectionSetupEvent,
      );
      expect(result.context.stage).toBe(row.expectStage);
      expect(result.effects).toEqual(row.effects);
    }
  });
  test("meter frame sequence", () => {
    let context = createAudioMeterContext();
    for (const row of vectors.meter) {
      context = audioMeterTransition(context, { type: "PUSH_FRAME", frame: row }).context;
      expect(context.ballisticDb).toBeCloseTo(row.ballisticDb);
      expect(context.clip).toBe(row.clip);
    }
  });
  test("keyboard shared note ownership", () => {
    let context = createKeyboardContext();
    for (const row of vectors.keyboard) {
      const result = keyboardTransition(context, { ...row, type: row.event } as KeyboardEvent);
      expect(result.effects).toEqual(row.effects);
      context = result.context;
    }
  });
  test("waveform selection", () => {
    let context = createWaveformContext({ pyramid: { sampleCount: 10, levels: [] } });
    for (const row of vectors.waveform) {
      context = waveformTransition(context, {
        type: row.event,
        sample: row.sample,
      } as WaveformEvent).context;
      expect(context.cursorSample).toBe(row.cursor);
      expect(context.selection).toEqual(row.selection);
    }
  });
});
