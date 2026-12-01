import type { IconNodeElement } from "./types";

export const ICON_GEOMETRY_SCHEMA_VERSION = 1 as const;
export const ICON_GEOMETRY_NORMALIZER_VERSION = "1.0.0" as const;
export const ICON_GEOMETRY_GRID_SIZE = 24 as const;
export const ICON_GEOMETRY_QUANTIZATION_SCALE = 10_000 as const;
export const ICON_GEOMETRY_SAMPLE_COUNT = 64 as const;
export const ICON_GEOMETRY_MAX_CONTOURS = 8 as const;
export const ICON_GEOMETRY_MAX_SAMPLES = 512 as const;

const CIRCLE_SEGMENTS = 32;
const TAU = Math.PI * 2;
const COST_EPSILON = 1e-12;

export type GeometryPoint = readonly [number, number];

export type GeometrySegment = {
  readonly kind: "line";
  readonly start: GeometryPoint;
  readonly end: GeometryPoint;
  readonly closing: boolean;
};

export type CanonicalContour = {
  readonly closed: boolean;
  readonly segments: ReadonlyArray<GeometrySegment>;
};

export type CanonicalGeometry = {
  readonly viewBox: readonly [0, 0, 24, 24];
  readonly contours: ReadonlyArray<CanonicalContour>;
};

export type SampledContour = {
  readonly closed: boolean;
  readonly points: ReadonlyArray<GeometryPoint>;
};

export type SampledGeometry = {
  readonly sampleCount: 64;
  readonly contours: ReadonlyArray<SampledContour>;
};

export type GeometryTopology = {
  readonly contourCount: number;
  readonly closed: ReadonlyArray<boolean>;
  readonly segmentCounts: ReadonlyArray<number>;
  readonly sampleCount: 64;
};

export type NormalizedIconGeometry = {
  readonly schemaVersion: 1;
  readonly normalizerVersion: "1.0.0";
  readonly canonical: CanonicalGeometry;
  readonly sampled: SampledGeometry;
  readonly topology: GeometryTopology;
  readonly elementTypes: ReadonlyArray<string>;
};

export type IconGeometryInput = {
  readonly viewBox: readonly [number, number, number, number];
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly strokeLinecap: string;
  readonly strokeLinejoin: string;
  readonly nodes: ReadonlyArray<IconNodeElement>;
};

export type GeometryErrorCode =
  | "invalid-view-box"
  | "invalid-paint"
  | "unsupported-element"
  | "unsupported-attribute"
  | "unsupported-transform"
  | "unsupported-path-command"
  | "malformed-path"
  | "invalid-number"
  | "rounded-rect"
  | "empty-contour"
  | "degenerate-contour"
  | "out-of-bounds"
  | "too-many-contours"
  | "too-many-samples"
  | "pair-contour-count"
  | "pair-closure"
  | "pair-planning";

export class IconGeometryError extends Error {
  readonly code: GeometryErrorCode;

  constructor(code: GeometryErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = "IconGeometryError";
    this.code = code;
  }
}

export type NormalizeResult =
  | { readonly ok: true; readonly value: NormalizedIconGeometry }
  | { readonly ok: false; readonly error: IconGeometryError };

export type ContourCorrespondence = {
  readonly leftIndex: number;
  readonly rightIndex: number;
  /** The right sample order is traversed in reverse when true. */
  readonly reversed: boolean;
  /** The right sample index paired with left sample zero. */
  readonly offset: number;
  readonly costMicros: number;
};

export type IconGeometryPairPlan = {
  readonly contourMappings: ReadonlyArray<ContourCorrespondence>;
  readonly costMicros: number;
};

export type PlannedIconGeometryPair = {
  readonly left: NormalizedIconGeometry;
  readonly right: NormalizedIconGeometry;
  readonly plan: IconGeometryPairPlan;
};

export type GeometryFrame = {
  readonly contours: ReadonlyArray<SampledContour>;
};

/** Mutable sampled frame reused on the hot path after plan creation. */
export type GeometryContourBuffer = {
  closed: boolean;
  points: Array<[number, number]>;
  /** Painted vertex count. `points.length` is reserved capacity and never shrinks. */
  count: number;
};

export type GeometryFrameBuffer = {
  contours: Array<GeometryContourBuffer>;
};

export function paintedContours(frame: GeometryFrameBuffer): GeometryFrame {
  return {
    contours: frame.contours.map((contour) => ({
      closed: contour.closed,
      points: contour.points.slice(0, contour.count),
    })),
  };
}

type FloatPoint = [number, number];
type RawContour = { points: Array<FloatPoint>; closed: boolean };
type PathToken = { kind: "command"; value: string } | { kind: "number"; value: number };

const numberPattern = /[-+]?(?:(?:\d+\.\d*)|(?:\.\d+)|(?:\d+))(?:[eE][-+]?\d+)?/y;
const fullNumberPattern = /^[+-]?(?:(?:\d+\.\d*)|(?:\.\d+)|(?:\d+))(?:[eE][+-]?\d+)?$/;

function fail(code: GeometryErrorCode, message: string): never {
  throw new IconGeometryError(code, message);
}

function readNumber(attrs: Record<string, string>, key: string, fallback?: number): number {
  const raw = attrs[key];
  if (raw === undefined && fallback !== undefined) {
    return fallback;
  }
  if (raw === undefined || raw.trim() === "") {
    fail("invalid-number", `missing ${key}`);
  }
  const normalized = raw.trim();
  if (!fullNumberPattern.test(normalized)) {
    fail("invalid-number", `${key} is not a valid SVG number`);
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) {
    fail("invalid-number", `${key} is not finite`);
  }
  return value;
}

function validateAttributes(
  tag: string,
  attrs: Record<string, string>,
  allowed: ReadonlyArray<string>,
): void {
  for (const key of Object.keys(attrs)) {
    if (key === "transform") {
      fail("unsupported-transform", `${tag}.${key}`);
    }
    if (!allowed.includes(key)) {
      fail("unsupported-attribute", `${tag}.${key}`);
    }
  }
}

function tokenizePath(value: string): Array<PathToken> {
  const tokens: Array<PathToken> = [];
  let index = 0;
  while (index < value.length) {
    while (index < value.length && /[\s,]/.test(value.charAt(index))) {
      index += 1;
    }
    if (index >= value.length) {
      break;
    }

    const character = value.charAt(index);
    if (/[A-Za-z]/.test(character)) {
      if (!"MmLlHhVvZz".includes(character)) {
        fail("unsupported-path-command", character);
      }
      tokens.push({ kind: "command", value: character });
      index += 1;
      continue;
    }

    numberPattern.lastIndex = index;
    const match = numberPattern.exec(value);
    if (!match) {
      fail("malformed-path", `unexpected token at ${index}`);
    }
    const numberText = match[0];
    const number = Number(numberText);
    if (!Number.isFinite(number)) {
      fail("invalid-number", numberText);
    }
    tokens.push({ kind: "number", value: number });
    index = numberPattern.lastIndex;
  }
  return tokens;
}

function parsePath(value: string): Array<RawContour> {
  const tokens = tokenizePath(value);
  const contours: Array<RawContour> = [];
  let tokenIndex = 0;
  let command: string | null = null;
  let commandNeedsValues = false;
  let current: RawContour | null = null;
  let point: FloatPoint = [0, 0];
  let start: FloatPoint = [0, 0];

  const hasCurrent = (): RawContour => {
    if (!current) {
      fail("malformed-path", "drawing command has no moveto");
    }
    return current;
  };

  const addPoint = (next: FloatPoint): void => {
    const contour = hasCurrent();
    if (contour.closed) {
      fail("malformed-path", "drawing after closepath requires moveto");
    }
    contour.points.push(next);
    point = next;
  };

  const pushCurrent = (): void => {
    if (!current) {
      return;
    }
    if (current.points.length < 2) {
      fail("empty-contour", "a contour needs at least one segment");
    }
    contours.push(current);
    current = null;
  };

  while (tokenIndex < tokens.length) {
    const token = tokens[tokenIndex];
    if (!token) {
      fail("malformed-path", "path ended unexpectedly");
    }
    if (token.kind === "command") {
      command = token.value;
      tokenIndex += 1;
      commandNeedsValues = true;
      if (command === "Z" || command === "z") {
        const contour = hasCurrent();
        if (contour.points.length < 2) {
          fail("empty-contour", "closepath has no segment");
        }
        contour.closed = true;
        point = [...start] as FloatPoint;
        command = null;
        commandNeedsValues = false;
      }
      continue;
    }

    if (!command) {
      fail("malformed-path", "numbers require a command");
    }
    const absolute = command === command.toUpperCase();

    const takeValue = (offset: number, count: number): number => {
      const next = tokens[tokenIndex + offset];
      if (!next || next.kind !== "number") {
        fail("malformed-path", `command ${command} needs ${count} values`);
      }
      return next.value;
    };

    if (command === "M" || command === "m") {
      const x = takeValue(0, 2);
      const y = takeValue(1, 2);
      tokenIndex += 2;
      pushCurrent();
      point = absolute ? [x, y] : [point[0] + x, point[1] + y];
      start = [...point] as FloatPoint;
      current = { points: [point], closed: false };
      // SVG treats additional moveto pairs as implicit lineto pairs.
      command = absolute ? "L" : "l";
      commandNeedsValues = false;
      continue;
    }

    if (command === "L" || command === "l") {
      const x = takeValue(0, 2);
      const y = takeValue(1, 2);
      tokenIndex += 2;
      commandNeedsValues = false;
      addPoint(absolute ? [x, y] : [point[0] + x, point[1] + y]);
      continue;
    }

    if (command === "H" || command === "h") {
      const x = takeValue(0, 1);
      tokenIndex += 1;
      commandNeedsValues = false;
      addPoint(absolute ? [x, point[1]] : [point[0] + x, point[1]]);
      continue;
    }

    if (command === "V" || command === "v") {
      const y = takeValue(0, 1);
      tokenIndex += 1;
      commandNeedsValues = false;
      addPoint(absolute ? [point[0], y] : [point[0], point[1] + y]);
      continue;
    }

    fail("unsupported-path-command", command);
  }

  if (commandNeedsValues) {
    fail("malformed-path", `command ${command} has no values`);
  }
  pushCurrent();
  if (contours.length === 0) {
    fail("empty-contour", "path has no contours");
  }
  return contours;
}

function parsePointList(value: string): Array<FloatPoint> {
  const values: Array<number> = [];
  let index = 0;
  while (index < value.length) {
    while (index < value.length && /[\s,]/.test(value.charAt(index))) {
      index += 1;
    }
    if (index >= value.length) {
      break;
    }
    numberPattern.lastIndex = index;
    const match = numberPattern.exec(value);
    if (!match) {
      fail("malformed-path", `invalid points at ${index}`);
    }
    const numberText = match[0];
    const number = Number(numberText);
    if (!Number.isFinite(number)) {
      fail("invalid-number", numberText);
    }
    values.push(number);
    index = numberPattern.lastIndex;
  }
  if (values.length < 4 || values.length % 2 !== 0) {
    fail("malformed-path", "points must contain coordinate pairs");
  }
  const points: Array<FloatPoint> = [];
  for (let index = 0; index < values.length; index += 2) {
    const x = values[index];
    const y = values[index + 1];
    if (x === undefined || y === undefined) {
      fail("malformed-path", "points must contain coordinate pairs");
    }
    points.push([x, y]);
  }
  return points;
}

function lowerNode([tag, attrs]: IconNodeElement): Array<RawContour> {
  switch (tag) {
    case "path":
      validateAttributes(tag, attrs, ["d"]);
      if (!attrs.d) {
        fail("malformed-path", "path has no d attribute");
      }
      return parsePath(attrs.d);
    case "line":
      validateAttributes(tag, attrs, ["x1", "x2", "y1", "y2"]);
      return [
        {
          points: [
            [readNumber(attrs, "x1"), readNumber(attrs, "y1")],
            [readNumber(attrs, "x2"), readNumber(attrs, "y2")],
          ],
          closed: false,
        },
      ];
    case "polyline":
      validateAttributes(tag, attrs, ["points"]);
      return [{ points: parsePointList(attrs.points ?? ""), closed: false }];
    case "polygon":
      validateAttributes(tag, attrs, ["points"]);
      return [{ points: parsePointList(attrs.points ?? ""), closed: true }];
    case "rect": {
      validateAttributes(tag, attrs, ["x", "y", "width", "height", "rx", "ry"]);
      const rx = readNumber(attrs, "rx", 0);
      const ry = readNumber(attrs, "ry", 0);
      if (rx !== 0 || ry !== 0) {
        fail("rounded-rect", "rounded rectangles are unsupported");
      }
      const x = readNumber(attrs, "x", 0);
      const y = readNumber(attrs, "y", 0);
      const width = readNumber(attrs, "width");
      const height = readNumber(attrs, "height");
      if (width <= 0 || height <= 0) {
        fail("degenerate-contour", "rect has no area");
      }
      return [
        {
          points: [
            [x, y],
            [x + width, y],
            [x + width, y + height],
            [x, y + height],
          ],
          closed: true,
        },
      ];
    }
    case "circle": {
      validateAttributes(tag, attrs, ["cx", "cy", "r"]);
      const cx = readNumber(attrs, "cx", 0);
      const cy = readNumber(attrs, "cy", 0);
      const radius = readNumber(attrs, "r");
      if (radius <= 0) {
        fail("degenerate-contour", "circle has no radius");
      }
      return [
        {
          points: Array.from({ length: CIRCLE_SEGMENTS }, (_, index) => {
            const angle = (index * TAU) / CIRCLE_SEGMENTS;
            return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
          }),
          closed: true,
        },
      ];
    }
    case "ellipse": {
      validateAttributes(tag, attrs, ["cx", "cy", "rx", "ry"]);
      const cx = readNumber(attrs, "cx", 0);
      const cy = readNumber(attrs, "cy", 0);
      const rx = readNumber(attrs, "rx");
      const ry = readNumber(attrs, "ry");
      if (rx <= 0 || ry <= 0) {
        fail("degenerate-contour", "ellipse has no area");
      }
      return [
        {
          points: Array.from({ length: CIRCLE_SEGMENTS }, (_, index) => {
            const angle = (index * TAU) / CIRCLE_SEGMENTS;
            return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
          }),
          closed: true,
        },
      ];
    }
    default:
      fail("unsupported-element", tag);
  }
}

function quantize(value: number): number {
  if (!Number.isFinite(value)) {
    fail("invalid-number", `${value}`);
  }
  return Math.round(value * ICON_GEOMETRY_QUANTIZATION_SCALE);
}

function quantizePoint(point: FloatPoint): GeometryPoint {
  const quantized: GeometryPoint = [quantize(point[0]), quantize(point[1])];
  const max = ICON_GEOMETRY_GRID_SIZE * ICON_GEOMETRY_QUANTIZATION_SCALE;
  if (quantized[0] < 0 || quantized[0] > max || quantized[1] < 0 || quantized[1] > max) {
    fail("out-of-bounds", `${point[0]},${point[1]}`);
  }
  return quantized;
}

function samePoint(left: GeometryPoint, right: GeometryPoint): boolean {
  return left[0] === right[0] && left[1] === right[1];
}

function canonicalizeContour(raw: RawContour): CanonicalContour {
  const points = raw.points.map(quantizePoint);
  const first = points[0];
  const last = points.at(-1);
  if (raw.closed && first && last && samePoint(first, last)) {
    points.pop();
  }
  if (!first || points.length < 2) {
    fail("empty-contour", "a contour has fewer than two points");
  }

  const segments: Array<GeometrySegment> = [];
  let start = first;
  for (const end of points.slice(1)) {
    if (samePoint(start, end)) {
      fail("degenerate-contour", "a contour contains a zero-length segment");
    }
    segments.push({ kind: "line", start, end, closing: false });
    start = end;
  }
  if (raw.closed) {
    if (samePoint(start, first)) {
      fail("degenerate-contour", "a closed contour has no closing segment");
    }
    segments.push({ kind: "line", start, end: first, closing: true });
  }
  return { closed: raw.closed, segments };
}

function geometryItemAt<T>(items: ReadonlyArray<T>, index: number): T {
  const value = items[index];
  if (value === undefined) {
    fail("pair-planning", `missing geometry item at index ${index}`);
  }
  return value;
}

function distance(left: GeometryPoint, right: GeometryPoint): number {
  const x = left[0] - right[0];
  const y = left[1] - right[1];
  return Math.sqrt(x * x + y * y);
}

function sampleContour(contour: CanonicalContour): SampledContour {
  const edges = contour.segments;
  const lengths = edges.map((edge) => distance(edge.start, edge.end));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (total <= 0) {
    fail("degenerate-contour", "contour has no length");
  }

  const sampleCount = ICON_GEOMETRY_SAMPLE_COUNT;
  const samples: Array<GeometryPoint> = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const target = contour.closed
      ? (index / sampleCount) * total
      : (index / (sampleCount - 1)) * total;
    let cursor = 0;
    let edgeIndex = edges.length - 1;
    for (const [candidate, length] of lengths.entries()) {
      if (target <= cursor + length || candidate === edges.length - 1) {
        edgeIndex = candidate;
        break;
      }
      cursor += length;
    }
    const edge = geometryItemAt(edges, edgeIndex);
    const length = geometryItemAt(lengths, edgeIndex);
    const ratio = length === 0 ? 0 : (target - cursor) / length;
    samples.push([
      Math.round(edge.start[0] + (edge.end[0] - edge.start[0]) * ratio),
      Math.round(edge.start[1] + (edge.end[1] - edge.start[1]) * ratio),
    ]);
  }
  return { closed: contour.closed, points: samples };
}

function validateInput(input: IconGeometryInput): void {
  const [x, y, width, height] = input.viewBox;
  if (x !== 0 || y !== 0 || width !== 24 || height !== 24) {
    fail("invalid-view-box", "expected 0 0 24 24");
  }
  if (
    input.fill !== "none" ||
    input.stroke !== "currentColor" ||
    input.strokeWidth !== 2 ||
    input.strokeLinecap !== "round" ||
    input.strokeLinejoin !== "round"
  ) {
    fail("invalid-paint", "expected the canonical Lucide stroke paint");
  }
}

export function normalizeIconGeometry(input: IconGeometryInput): NormalizedIconGeometry {
  validateInput(input);
  const rawContours: Array<RawContour> = [];
  const elementTypes: Array<string> = [];
  for (const node of input.nodes) {
    elementTypes.push(node[0]);
    rawContours.push(...lowerNode(node));
  }
  if (rawContours.length === 0) {
    fail("empty-contour", "icon has no geometry");
  }
  if (rawContours.length > ICON_GEOMETRY_MAX_CONTOURS) {
    fail("too-many-contours", `${rawContours.length} contours`);
  }

  const contours = rawContours.map(canonicalizeContour);
  const sampledContours = contours.map(sampleContour);
  const sampleTotal = sampledContours.reduce((sum, contour) => sum + contour.points.length, 0);
  if (sampleTotal > ICON_GEOMETRY_MAX_SAMPLES) {
    fail("too-many-samples", `${sampleTotal} samples`);
  }

  return {
    schemaVersion: ICON_GEOMETRY_SCHEMA_VERSION,
    normalizerVersion: ICON_GEOMETRY_NORMALIZER_VERSION,
    canonical: {
      viewBox: [0, 0, 24, 24],
      contours,
    },
    sampled: {
      sampleCount: ICON_GEOMETRY_SAMPLE_COUNT,
      contours: sampledContours,
    },
    topology: {
      contourCount: contours.length,
      closed: contours.map((contour) => contour.closed),
      segmentCounts: contours.map((contour) => contour.segments.length),
      sampleCount: ICON_GEOMETRY_SAMPLE_COUNT,
    },
    elementTypes,
  };
}

export function tryNormalizeIconGeometry(input: IconGeometryInput): NormalizeResult {
  try {
    return { ok: true, value: normalizeIconGeometry(input) };
  } catch (error) {
    if (error instanceof IconGeometryError) {
      return { ok: false, error };
    }
    throw error;
  }
}

type ContourMetrics = {
  length: number;
  centroid: GeometryPoint;
  bounds: readonly [number, number, number, number];
};

function contourMetrics(contour: SampledContour): ContourMetrics {
  const points = contour.points;
  let length = 0;
  let x = 0;
  let y = 0;
  const [firstX, firstY] = geometryItemAt(points, 0);
  let minX = firstX;
  let minY = firstY;
  let maxX = firstX;
  let maxY = firstY;
  for (const [index, point] of points.entries()) {
    x += point[0];
    y += point[1];
    minX = Math.min(minX, point[0]);
    minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxY = Math.max(maxY, point[1]);
    if (index < points.length - 1 || contour.closed) {
      length += distance(point, geometryItemAt(points, (index + 1) % points.length));
    }
  }
  return {
    length,
    centroid: [x / points.length, y / points.length],
    bounds: [minX, minY, maxX, maxY],
  };
}

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function orientedIndex(index: number, count: number, reversed: boolean, offset: number): number {
  return reversed ? mod(offset - index, count) : mod(offset + index, count);
}

function orientedPoints(
  contour: SampledContour,
  reversed: boolean,
  offset: number,
): Array<GeometryPoint> {
  return contour.points.map((_, index) =>
    geometryItemAt(contour.points, orientedIndex(index, contour.points.length, reversed, offset)),
  );
}

function contourCost(
  left: SampledContour,
  right: SampledContour,
  rightPoints: ReadonlyArray<GeometryPoint>,
): number {
  const leftMetrics = contourMetrics(left);
  const rightMetrics = contourMetrics({ closed: right.closed, points: rightPoints });
  const grid = ICON_GEOMETRY_GRID_SIZE * ICON_GEOMETRY_QUANTIZATION_SCALE;
  const lengthCost = Math.abs(leftMetrics.length - rightMetrics.length) / grid;
  const centroidCost = distance(leftMetrics.centroid, rightMetrics.centroid) / grid;
  const boundsCost =
    (Math.abs(leftMetrics.bounds[0] - rightMetrics.bounds[0]) +
      Math.abs(leftMetrics.bounds[1] - rightMetrics.bounds[1]) +
      Math.abs(leftMetrics.bounds[2] - rightMetrics.bounds[2]) +
      Math.abs(leftMetrics.bounds[3] - rightMetrics.bounds[3])) /
    (grid * 4);
  let shapeCost = 0;
  for (let index = 0; index < left.points.length; index += 1) {
    shapeCost +=
      distance(geometryItemAt(left.points, index), geometryItemAt(rightPoints, index)) ** 2;
  }
  shapeCost /= left.points.length * grid * grid;
  return lengthCost + centroidCost + boundsCost + shapeCost;
}

function betterOption(
  candidate: ContourCorrespondence,
  candidateCost: number,
  current: { correspondence: ContourCorrespondence; cost: number } | null,
): boolean {
  if (!current) {
    return true;
  }
  if (candidateCost < current.cost - COST_EPSILON) {
    return true;
  }
  if (Math.abs(candidateCost - current.cost) > COST_EPSILON) {
    return false;
  }
  if (candidate.reversed !== current.correspondence.reversed) {
    return !candidate.reversed;
  }
  return candidate.offset < current.correspondence.offset;
}

function bestCorrespondence(
  left: SampledContour,
  right: SampledContour,
  leftIndex: number,
  rightIndex: number,
): { correspondence: ContourCorrespondence; cost: number } {
  let best: { correspondence: ContourCorrespondence; cost: number } | null = null;
  const offsets = right.closed
    ? Array.from({ length: right.points.length }, (_, index) => index)
    : [0];
  for (const reversed of [false, true]) {
    for (const offset of offsets) {
      const actualOffset = reversed && !right.closed ? right.points.length - 1 : offset;
      const points = orientedPoints(right, reversed, actualOffset);
      const cost = contourCost(left, right, points);
      const correspondence: ContourCorrespondence = {
        leftIndex,
        rightIndex,
        reversed,
        offset: actualOffset,
        costMicros: Math.round(cost * 1_000_000),
      };
      if (betterOption(correspondence, cost, best)) {
        best = { correspondence, cost };
      }
    }
  }
  if (!best) {
    fail("pair-planning", "no contour correspondence");
  }
  return best;
}

function lexicographicallyBefore(
  left: ReadonlyArray<number>,
  right: ReadonlyArray<number>,
): boolean {
  for (const [index, leftIndex] of left.entries()) {
    const rightIndex = geometryItemAt(right, index);
    if (leftIndex !== rightIndex) {
      return leftIndex < rightIndex;
    }
  }
  return false;
}

export function planIconGeometryPair(
  left: NormalizedIconGeometry,
  right: NormalizedIconGeometry,
): IconGeometryPairPlan {
  if (left.sampled.contours.length !== right.sampled.contours.length) {
    fail("pair-contour-count", "endpoints have different contour counts");
  }
  const leftClosedCount = left.sampled.contours.filter((contour) => contour.closed).length;
  const rightClosedCount = right.sampled.contours.filter((contour) => contour.closed).length;
  if (leftClosedCount !== rightClosedCount) {
    fail("pair-closure", "endpoints have different closure signatures");
  }

  const count = left.sampled.contours.length;
  const options = left.sampled.contours.map((leftContour, leftIndex) =>
    right.sampled.contours.map((rightContour, rightIndex) =>
      leftContour.closed === rightContour.closed
        ? bestCorrespondence(leftContour, rightContour, leftIndex, rightIndex)
        : null,
    ),
  );
  let best: {
    assignment: Array<number>;
    cost: number;
    mappings: Array<ContourCorrespondence>;
  } | null = null;

  const visit = (assignment: Array<number>, used: Set<number>, cost: number): void => {
    const leftIndex = assignment.length;
    if (leftIndex === count) {
      const mappings = assignment.map((rightIndex, index) => {
        const option = options[index]?.[rightIndex];
        if (!option) {
          fail("pair-planning", `missing option for contour ${index}`);
        }
        return option.correspondence;
      });
      if (
        !best ||
        cost < best.cost - COST_EPSILON ||
        (Math.abs(cost - best.cost) <= COST_EPSILON &&
          lexicographicallyBefore(assignment, best.assignment))
      ) {
        best = { assignment: [...assignment], cost, mappings };
      }
      return;
    }
    for (let rightIndex = 0; rightIndex < count; rightIndex += 1) {
      const option = options[leftIndex]?.[rightIndex];
      if (used.has(rightIndex) || !option) {
        continue;
      }
      used.add(rightIndex);
      assignment.push(rightIndex);
      visit(assignment, used, cost + option.cost);
      assignment.pop();
      used.delete(rightIndex);
    }
  };
  visit([], new Set(), 0);
  if (!best) {
    fail("pair-planning", "no contour assignment");
  }
  const selected = best as {
    assignment: Array<number>;
    cost: number;
    mappings: Array<ContourCorrespondence>;
  };
  return {
    contourMappings: selected.mappings,
    costMicros: Math.round(selected.cost * 1_000_000),
  };
}

export function planIconGeometryPairWithEndpoints(
  left: NormalizedIconGeometry,
  right: NormalizedIconGeometry,
): PlannedIconGeometryPair {
  return { left, right, plan: planIconGeometryPair(left, right) };
}

export function frameAt(pair: PlannedIconGeometryPair, progress: number): GeometryFrame {
  const buffer: GeometryFrameBuffer = { contours: [] };
  writeFrameAt(pair, progress, buffer);
  return paintedContours(buffer);
}

/** Write a sampled or canonical frame into `out` without allocating new contour rows. */
export function writeFrameAt(
  pair: PlannedIconGeometryPair,
  progress: number,
  out: GeometryFrameBuffer,
): void {
  if (!Number.isFinite(progress)) {
    fail("pair-planning", "progress is not finite");
  }
  if (progress <= 0) {
    writeCanonicalFrame(pair.left, out);
    return;
  }
  if (progress >= 1) {
    writeCanonicalFrame(pair.right, out);
    return;
  }

  const contourCount = pair.left.sampled.contours.length;
  ensureContourRows(out, contourCount);
  for (let leftIndex = 0; leftIndex < contourCount; leftIndex += 1) {
    const leftContour = geometryItemAt(pair.left.sampled.contours, leftIndex);
    const mapping = mappingForLeft(pair.plan.contourMappings, leftIndex);
    const rightContour = geometryItemAt(pair.right.sampled.contours, mapping.rightIndex);
    const dest = geometryItemAt(out.contours, leftIndex);
    dest.closed = leftContour.closed;
    ensurePointRows(dest.points, leftContour.points.length);
    dest.count = leftContour.points.length;
    for (let index = 0; index < leftContour.points.length; index += 1) {
      const leftPoint = geometryItemAt(leftContour.points, index);
      const rightPoint = geometryItemAt(
        rightContour.points,
        orientedIndex(index, rightContour.points.length, mapping.reversed, mapping.offset),
      );
      const point = geometryItemAt(dest.points, index);
      point[0] = Math.round(leftPoint[0] + (rightPoint[0] - leftPoint[0]) * progress);
      point[1] = Math.round(leftPoint[1] + (rightPoint[1] - leftPoint[1]) * progress);
    }
  }
}

export function reserveFrameForPlan(pair: PlannedIconGeometryPair, out: GeometryFrameBuffer): void {
  const contourCount = pair.left.sampled.contours.length;
  ensureContourRows(out, contourCount);
  for (let index = 0; index < contourCount; index += 1) {
    const sampled = geometryItemAt(pair.left.sampled.contours, index).points.length;
    const leftCanonical = canonicalVertexCount(geometryItemAt(pair.left.canonical.contours, index));
    const rightCanonical = canonicalVertexCount(
      geometryItemAt(pair.right.canonical.contours, index),
    );
    ensurePointRows(
      geometryItemAt(out.contours, index).points,
      Math.max(sampled, leftCanonical, rightCanonical),
    );
  }
}

function mappingForLeft(
  mappings: ReadonlyArray<ContourCorrespondence>,
  leftIndex: number,
): ContourCorrespondence {
  const direct = mappings[leftIndex];
  if (direct && direct.leftIndex === leftIndex) {
    return direct;
  }
  for (const mapping of mappings) {
    if (mapping.leftIndex === leftIndex) {
      return mapping;
    }
  }
  fail("pair-planning", `missing mapping for contour ${leftIndex}`);
}

function canonicalVertexCount(contour: CanonicalContour): number {
  let count = 1;
  for (const segment of contour.segments) {
    if (!segment.closing) {
      count += 1;
    }
  }
  return count;
}

function writeCanonicalFrame(geometry: NormalizedIconGeometry, out: GeometryFrameBuffer): void {
  ensureContourRows(out, geometry.canonical.contours.length);
  for (let index = 0; index < geometry.canonical.contours.length; index += 1) {
    const contour = geometryItemAt(geometry.canonical.contours, index);
    const dest = geometryItemAt(out.contours, index);
    dest.closed = contour.closed;
    const count = canonicalVertexCount(contour);
    ensurePointRows(dest.points, count);
    const first = contour.segments[0];
    if (!first) {
      fail("empty-contour", "contour has no segments");
    }
    const firstPoint = geometryItemAt(dest.points, 0);
    firstPoint[0] = first.start[0];
    firstPoint[1] = first.start[1];
    let written = 1;
    for (const segment of contour.segments) {
      if (segment.closing) {
        continue;
      }
      const point = geometryItemAt(dest.points, written);
      point[0] = segment.end[0];
      point[1] = segment.end[1];
      written += 1;
    }
    dest.count = written;
  }
}

function ensureContourRows(out: GeometryFrameBuffer, count: number): void {
  while (out.contours.length < count) {
    out.contours.push({ closed: false, points: [], count: 0 });
  }
  if (out.contours.length > count) {
    out.contours.length = count;
  }
}

function ensurePointRows(points: Array<[number, number]>, count: number): void {
  while (points.length < count) {
    points.push([0, 0]);
  }
}

export function reversePairPlan(plan: IconGeometryPairPlan): IconGeometryPairPlan {
  return {
    contourMappings: [...plan.contourMappings]
      .sort((left, right) => left.rightIndex - right.rightIndex)
      .map((mapping) => ({
        leftIndex: mapping.rightIndex,
        rightIndex: mapping.leftIndex,
        reversed: mapping.reversed,
        offset: mapping.reversed
          ? mapping.offset
          : mod(ICON_GEOMETRY_SAMPLE_COUNT - mapping.offset, ICON_GEOMETRY_SAMPLE_COUNT),
        costMicros: mapping.costMicros,
      })),
    costMicros: plan.costMicros,
  };
}

export function geometryToWire(geometry: NormalizedIconGeometry): object {
  // oxlint-disable-next-line quality/no-known-value-widening -- This opaque wire object is consumed by serializers rather than the in-memory geometry API.
  return {
    schemaVersion: geometry.schemaVersion,
    normalizerVersion: geometry.normalizerVersion,
    canonical: {
      contours: geometry.canonical.contours.map((contour) => ({
        closed: contour.closed,
        segments: contour.segments.map((segment) => [
          segment.start[0],
          segment.start[1],
          segment.end[0],
          segment.end[1],
          segment.closing,
        ]),
      })),
    },
    sampled: {
      contours: geometry.sampled.contours.map((contour) => ({
        closed: contour.closed,
        points: contour.points,
      })),
    },
    topology: geometry.topology,
    elementTypes: geometry.elementTypes,
  };
}

export function pairPlanToWire(plan: IconGeometryPairPlan): IconGeometryPairPlan {
  return {
    contourMappings: plan.contourMappings,
    costMicros: plan.costMicros,
  };
}

const FNV_OFFSET_BASIS_64 = 0xcb_f2_9c_e4_84_22_23_25n;
const FNV_PRIME_64 = 0x1_00_00_00_01_b3n;
const FNV_MASK_64 = 0xff_ff_ff_ff_ff_ff_ff_ffn;

function fnv1a64(value: string): string {
  let hash = FNV_OFFSET_BASIS_64;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = (hash * FNV_PRIME_64) & FNV_MASK_64;
  }
  return hash.toString(16).padStart(16, "0");
}

function wireBoolean(value: boolean): number {
  return value ? 1 : 0;
}

function geometryWireText(geometry: NormalizedIconGeometry): string {
  const fields = [
    "icon-geometry-wire-v1",
    `schema=${geometry.schemaVersion}`,
    `normalizer=${geometry.normalizerVersion}`,
    `elements=${geometry.elementTypes.join(",")}`,
    `contours=${geometry.canonical.contours.length}`,
    `sample-count=${geometry.sampled.sampleCount}`,
  ];
  geometry.canonical.contours.forEach((contour, index) => {
    const sampled = geometryItemAt(geometry.sampled.contours, index);
    fields.push(
      `contour-${index}-closed=${wireBoolean(contour.closed)}`,
      `contour-${index}-segments=${contour.segments
        .map((segment) =>
          [
            segment.start[0],
            segment.start[1],
            segment.end[0],
            segment.end[1],
            wireBoolean(segment.closing),
          ].join(","),
        )
        .join(";")}`,
      `contour-${index}-samples=${sampled.points.map((point) => point.join(",")).join(";")}`,
    );
  });
  fields.push(
    `topology-closed=${geometry.topology.closed.map(wireBoolean).join(",")}`,
    `topology-segments=${geometry.topology.segmentCounts.join(",")}`,
  );
  return fields.join("|");
}

export function geometryWireDigest(geometry: NormalizedIconGeometry): string {
  return fnv1a64(geometryWireText(geometry));
}

export function pairWireDigest(
  left: NormalizedIconGeometry,
  right: NormalizedIconGeometry,
  plan: IconGeometryPairPlan,
): string {
  const mappings = plan.contourMappings
    .map((mapping) =>
      [
        mapping.leftIndex,
        mapping.rightIndex,
        wireBoolean(mapping.reversed),
        mapping.offset,
        mapping.costMicros,
      ].join(","),
    )
    .join(";");
  return fnv1a64(
    `icon-geometry-pair-wire-v1|left=${geometryWireText(left)}|right=${geometryWireText(right)}|mappings=${mappings}|cost=${plan.costMicros}`,
  );
}
