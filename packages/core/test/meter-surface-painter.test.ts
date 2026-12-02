import { describe, expect, test } from "bun:test";

import type { MeterDrawPass, MeterSurfacePalette } from "../src/dom/meter-surface.ts";
import { createCanvas2dMeterSurfacePainter } from "../src/dom/meter-surface-painter.ts";

interface RecordedCall {
  op: string;
  args: Array<number>;
  fillStyle: unknown;
  alpha: number;
}

class FakeGradient {
  readonly stops: Array<[number, string]> = [];
  addColorStop(offset: number, color: string): void {
    this.stops.push([offset, color]);
  }
}

/** Records every draw call with the fill style and alpha in force at the time. */
class FakeContext {
  readonly calls: Array<RecordedCall> = [];
  readonly gradients: Array<FakeGradient> = [];
  fillStyle: unknown = "";
  strokeStyle: unknown = "";
  globalAlpha = 1;
  lineWidth = 1;

  private record(op: string, args: Array<number>): void {
    this.calls.push({ op, args, fillStyle: this.fillStyle, alpha: this.globalAlpha });
  }

  createLinearGradient(...args: Array<number>): FakeGradient {
    this.record("createLinearGradient", args);
    const gradient = new FakeGradient();
    this.gradients.push(gradient);
    return gradient;
  }
  setTransform(...args: Array<number>): void {
    this.record("setTransform", args);
  }
  clearRect(...args: Array<number>): void {
    this.record("clearRect", args);
  }
  translate(...args: Array<number>): void {
    this.record("translate", args);
  }
  scale(...args: Array<number>): void {
    this.record("scale", args);
  }
  beginPath(): void {
    this.record("beginPath", []);
  }
  roundRect(...args: Array<number>): void {
    this.record("roundRect", args);
  }
  fill(): void {
    this.record("fill", []);
  }
  stroke(): void {
    this.record("stroke", []);
  }
  clip(): void {
    this.record("clip", []);
  }
  fillRect(...args: Array<number>): void {
    this.record("fillRect", args);
  }
  save(): void {
    this.record("save", []);
  }
  restore(): void {
    this.record("restore", []);
  }

  fillRectsWith(style: unknown): Array<Array<number>> {
    return this.calls
      .filter((call) => call.op === "fillRect" && call.fillStyle === style)
      .map((call) => call.args);
  }
}

function createFakeCanvas(context: FakeContext) {
  return {
    width: 0,
    height: 0,
    getContext: (kind: string) => (kind === "2d" ? context : null),
  };
}

const palette: MeterSurfacePalette = {
  trackFill: "track",
  trackBorder: "border",
  segmentOff: "off",
  segmentOn: "on",
  segmentWarning: "warn",
  segmentClip: "clip",
  barLow: "low",
  barMid: "mid",
  barHigh: "high",
  peakFill: "peak",
  clipOff: "clip-off",
  clipOn: "clip-on",
  disabledOpacity: 0.4,
};

/** A one-channel pass; overrides replace any field. Track is 10 x 100 CSS px. */
function pass(overrides: Partial<MeterDrawPass> = {}): MeterDrawPass {
  return {
    count: 1,
    slot: new Int32Array([0]),
    trackX: new Float64Array([0]),
    trackY: new Float64Array([0]),
    trackW: new Float64Array([10]),
    trackH: new Float64Array([100]),
    clipX: new Float64Array([0]),
    clipY: new Float64Array([0]),
    clipW: new Float64Array([10]),
    clipH: new Float64Array([4]),
    style: new Uint8Array([0]),
    orientation: new Uint8Array([0]),
    segments: new Int32Array([0]),
    enabled: new Uint8Array([1]),
    clip: new Uint8Array([0]),
    value: new Float64Array([0.5]),
    peak: new Float64Array([Number.NaN]),
    borderPx: new Float64Array([0]),
    radiusPx: new Float64Array([0]),
    clipRadiusPx: new Float64Array([0]),
    segmentGapPx: new Float64Array([0]),
    peakThicknessPx: new Float64Array([2]),
    dpr: 1,
    viewportWidth: 100,
    viewportHeight: 100,
    originX: 0,
    originY: 0,
    ...overrides,
  };
}

function readyPainter(context: FakeContext) {
  const painter = createCanvas2dMeterSurfacePainter();
  const canvas = createFakeCanvas(context);
  painter.setup(canvas as unknown as HTMLCanvasElement);
  painter.setPalette(palette);
  painter.resize(10, 100, 1);
  return { painter, canvas };
}

describe("createCanvas2dMeterSurfacePainter", () => {
  test("resize sizes the backing store in device pixels, never below one pixel", () => {
    const context = new FakeContext();
    const canvas = createFakeCanvas(context);
    const painter = createCanvas2dMeterSurfacePainter();
    painter.setup(canvas as unknown as HTMLCanvasElement);
    painter.resize(10.4, 0.2, 2);
    expect(canvas.width).toBe(21);
    expect(canvas.height).toBe(1);
  });

  test("resize before setup and paint before a palette are both inert", () => {
    const context = new FakeContext();
    const canvas = createFakeCanvas(context);
    const painter = createCanvas2dMeterSurfacePainter();
    painter.resize(10, 10, 1);
    expect(canvas.width).toBe(0);

    painter.setup(canvas as unknown as HTMLCanvasElement);
    painter.resize(10, 10, 1);
    painter.paint(pass());
    expect(context.calls).toEqual([]);
  });

  test("bar style fills from the bottom and uses the vertical gradient in unit space", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);
    painter.paint(pass({ value: new Float64Array([0.5]) }));

    const [vertical, horizontal] = context.gradients;
    expect(vertical?.stops).toEqual([
      [0, "low"],
      [0.7, "low"],
      [0.85, "mid"],
      [1, "high"],
    ]);
    expect(horizontal?.stops).toEqual(vertical?.stops);
    expect(context.fillRectsWith(vertical)).toEqual([[0, 0.5, 10, 0.5]]);
  });

  test("horizontal bars fill from the left against the horizontal gradient", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);
    painter.paint(pass({ orientation: new Uint8Array([1]), value: new Float64Array([0.25]) }));

    const horizontal = context.gradients[1];
    expect(context.fillRectsWith(horizontal)).toEqual([[0, 0, 0.25, 100]]);
  });

  test("segments colour lit cells by position: on, warning at 75%, clip at 95%", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);
    painter.paint(
      pass({
        style: new Uint8Array([1]),
        segments: new Int32Array([20]),
        value: new Float64Array([1]),
      }),
    );

    const colours = context.calls
      .filter((call) => call.op === "fillRect")
      .map((call) => call.fillStyle);
    expect(colours).toHaveLength(20);
    expect(colours[14]).toBe("on");
    expect(colours[15]).toBe("warn");
    expect(colours[19]).toBe("clip");
  });

  test("unlit segments use the off colour", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);
    painter.paint(
      pass({
        style: new Uint8Array([1]),
        segments: new Int32Array([4]),
        value: new Float64Array([0.5]),
      }),
    );

    const colours = context.calls
      .filter((call) => call.op === "fillRect")
      .map((call) => call.fillStyle);
    expect(colours).toEqual(["on", "on", "off", "off"]);
  });

  test("the clip lamp reflects its flag and is the last shape drawn for a channel", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);

    painter.paint(pass({ clip: new Uint8Array([1]) }));
    const lit = context.calls.filter((call) => call.op === "fill").at(-1);
    expect(lit?.fillStyle).toBe("clip-on");

    context.calls.length = 0;
    painter.paint(pass({ clip: new Uint8Array([0]) }));
    const dim = context.calls.filter((call) => call.op === "fill").at(-1);
    expect(dim?.fillStyle).toBe("clip-off");
  });

  test("disabled channels draw at the disabled opacity and the alpha is restored", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);
    painter.paint(pass({ enabled: new Uint8Array([0]) }));

    const fills = context.calls.filter((call) => call.op === "fill");
    expect(fills.length).toBeGreaterThan(0);
    for (const call of fills) {
      expect(call.alpha).toBe(0.4);
    }
    expect(context.globalAlpha).toBe(1);
  });

  test("peak hold draws a marker only when a peak is present", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);

    painter.paint(pass({ peak: new Float64Array([0.5]) }));
    expect(context.fillRectsWith("peak")).toEqual([[0, 48, 10, 2]]);

    context.calls.length = 0;
    painter.paint(pass({ peak: new Float64Array([Number.NaN]) }));
    expect(context.fillRectsWith("peak")).toEqual([]);
  });

  test("destroy clears the canvas and stops further painting", () => {
    const context = new FakeContext();
    const { painter } = readyPainter(context);
    painter.destroy();

    const clear = context.calls.find((call) => call.op === "clearRect");
    expect(clear?.args).toEqual([0, 0, 10, 100]);

    context.calls.length = 0;
    painter.paint(pass());
    expect(context.calls).toEqual([]);
  });
});
