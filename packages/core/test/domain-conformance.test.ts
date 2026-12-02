/**
 * Cross-runtime domain-math conformance: runs the shared vectors in
 * packages/contracts/headless/vectors/domain.json against the TypeScript core.
 * The Rust mirror runs the same vectors (tests/domain_conformance.rs).
 *
 * `packages/contracts/headless/vectors/domain.json` is the authoritative
 * cross-runtime pin for these domain cases (date, color, pagination, tree,
 * duration, nav, timeInput, numberInput, fileSize). Hand tests that duplicate
 * cases in this file are not kept separately; any edit to either runtime that
 * diverges from the shared file fails here or on the Rust side.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildCalendarWeeks,
  compareIsoDate,
  dayDeltaForWeekBoundary,
  daysBetween,
  formatIsoDate,
  isIsoDateWithinRange,
  monthAnchorIso,
  normalizeDateRange,
  parseIsoDate,
  startOfWeek,
  addDays,
  addMonths,
  type CalendarWeekStart,
} from "../src/date.ts";
import {
  hexToHsv,
  hexToRgb,
  hslToRgb,
  hsvToHex,
  hsvToRgb,
  isValidHex,
  normalizeHex,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
} from "../src/color.ts";
import { buildVisiblePages, canRequestPage } from "../src/pagination.ts";
import {
  flattenVisibleTreeRows,
  findTreeNode,
  treeCheckState,
  treeKeydownIntent,
  treeRangeSelection,
  treeSiblingReorderTarget,
  treeToggleCheck,
  treeVirtualWindow,
  type TreeNodeLike,
} from "../src/tree.ts";
import {
  adjustDurationSegment,
  durationTotalSeconds,
  padDurationSegment,
  setDurationSegment,
  type DurationSegment,
  type DurationValue,
} from "../src/duration.ts";
import { findNextEnabledIndex, firstEnabledIndex } from "../src/nav.ts";
import {
  formatTime,
  parseTime,
  secondsToTime,
  stepTimeSeconds,
  timeInBounds,
  timeInputInvalid,
  timeInputTransition,
  timeSecondsVisible,
  timeStepAligned,
  timeToSeconds,
  type TimeInputContext,
  type TimeInputEvent,
  type TimeParts,
} from "../src/time-input.ts";
import {
  classifyNumberDraft,
  formatNumberCommitted,
  numberDecimalToNumber,
  numberDraftConstraintValid,
  numberInBounds,
  numberInputConfigValid,
  numberInputContext,
  numberInputInvalid,
  numberInputTransition,
  numberStepAligned,
  stepNumberValue,
  type NumberInputContext,
  type NumberInputEvent,
} from "../src/number-input.ts";
import { fileTypeAccepted, formatFileSize } from "../src/file-upload.ts";
import { clampRatingDisplayValue, trimRatingFraction } from "../src/rating.ts";
import { mergeTokens, splitTokenInput } from "../src/token.ts";
import { isCrossWindowDragReceipt } from "../src/cross-window-drag.ts";
import { isPresentableFileName, validateInboundFiles } from "../src/external-file-drag.ts";
import { defaultVisibleValueText } from "../src/slider.ts";

interface DisplayCase {
  name: string;
  value: number;
  expect: string;
}

interface DomainVectors {
  date: DateCase[];
  color: ColorCase[];
  pagination: PaginationCase[];
  tree: TreeCase[];
  treeNodes: JsonTreeNode[];
  duration: DurationCase[];
  nav: NavCase[];
  timeInput: TimeInputCase[];
  numberInput: NumberInputCase[];
  sliderDisplay: (DisplayCase & { min: number; step: number })[];
  ratingDisplay: DisplayCase[];
  fileSize: FileSizeCase[];
  ratingClamp: { name: string; value: number; max: number; expect: number }[];
  tokenMerge: { name: string; current: string[]; next: string[]; dedupe: boolean; expect: string[] }[];
  tokenSplit: {
    name: string;
    raw: string;
    separators: string[];
    expect: { committed: string[]; remainder: string } | null;
  }[];
  fileAccept: AcceptCase[];
  inboundAccept: (Omit<AcceptCase, "file"> & { file: string | null })[];
  utf16Caps: {
    name: string;
    field: "fileName" | "receiptId" | "mediaType" | "token";
    unit: string;
    repeat: number;
    expect: boolean;
  }[];
}

interface AcceptCase {
  name: string;
  accept: string;
  file: string;
  mediaType: string;
  expect: boolean;
}

interface FileSizeCase {
  name: string;
  bytes: number;
  expect: string;
}

interface DateCase {
  name?: string;
  op: string;
  iso?: string | null;
  amount?: number;
  left?: string | null;
  right?: string | null;
  start?: string | null;
  end?: string | null;
  edge?: "start" | "end";
  weekStartsOn?: string;
  visibleMonth?: string;
  expect: unknown;
}

interface ColorCase {
  op: string;
  hex?: string;
  r?: number;
  g?: number;
  b?: number;
  h?: number;
  s?: number;
  v?: number;
  l?: number;
  a?: number;
  expect: unknown;
}

interface PaginationCase {
  op: string;
  page?: number;
  count?: number;
  siblings?: number;
  next?: number;
  current?: number;
  total?: number;
  expect: unknown;
}

interface JsonTreeNode {
  value: string;
  children?: JsonTreeNode[];
  isBranch?: boolean;
  isDisabled?: boolean;
}

interface TreeCase {
  op: string;
  expanded?: string[];
  value?: string;
  checked?: string[];
  anchor?: string;
  to?: string;
  siblings?: string[];
  up?: boolean;
  key?: string;
  shift?: boolean;
  rowCount?: number;
  rowHeight?: number;
  scrollTop?: number;
  viewport?: number;
  overscan?: number;
  pinIndex?: number;
  expect: unknown;
}

interface DurationCase {
  op: string;
  name?: string;
  value?: number | { hours?: number; minutes?: number; seconds?: number };
  segment?: string;
  delta?: number;
  raw?: number;
  maxHours?: number;
  expect: unknown;
}

interface NavCase {
  op: string;
  name?: string;
  disabled?: boolean[];
  startIndex?: number;
  direction?: number;
  expect: unknown;
}

interface TimeInputCase {
  op: string;
  name?: string;
  value?: string | null;
  parts?: TimeParts;
  seconds?: boolean;
  step?: number;
  committed?: string | null;
  defaultValue?: string | null;
  min?: string | null;
  max?: string | null;
  current?: string | null;
  direction?: 1 | -1;
  context?: TimeInputContext;
  event?: TimeInputEvent;
  expect: unknown;
}

interface NumberInputCase {
  op: string;
  name?: string;
  value?: string | number | null;
  min?: number | null;
  max?: number | null;
  step?: number | null;
  precision?: number | null;
  current?: number | null;
  direction?: 1 | -1;
  context?: NumberInputContext;
  event?: NumberInputEvent;
  expect: unknown;
}

const vectors = JSON.parse(
  readFileSync(
    join(import.meta.dir, "..", "..", "contracts", "headless", "vectors", "domain.json"),
    "utf8",
  ),
) as DomainVectors;

/** JSON vectors are untyped; pin compares the typed core result to the recorded value. */
function pin(actual: unknown, expected: unknown): void {
  expect(actual).toEqual(expected);
}


describe("domain conformance: date", () => {
  for (const case_ of vectors.date) {
    test(case_.name ?? `${case_.op}: ${JSON.stringify(case_.iso ?? case_.left ?? case_.start)}`, () => {
      switch (case_.op) {
        case "addDays": {
          const date = parseIsoDate(case_.iso ?? null);
          pin(formatIsoDate(date ? addDays(date, case_.amount ?? 0) : null), case_.expect);
          return;
        }
        case "addMonths": {
          const date = parseIsoDate(case_.iso ?? null);
          pin(formatIsoDate(date ? addMonths(date, case_.amount ?? 0) : null), case_.expect);
          return;
        }
        case "parse": {
          pin(formatIsoDate(parseIsoDate(case_.iso ?? null)), case_.expect);
          return;
        }
        case "compare": {
          pin(compareIsoDate(case_.left ?? null, case_.right ?? null), case_.expect);
          return;
        }
        case "monthAnchor": {
          pin(monthAnchorIso(case_.iso ?? null), case_.expect);
          return;
        }
        case "normalizeRange": {
          const result = normalizeDateRange({ start: case_.start ?? null, end: case_.end ?? null });
          const expected = case_.expect as { start: string | null; end: string | null };
          expect(result.start).toBe(expected.start);
          expect(result.end).toBe(expected.end);
          return;
        }
        case "withinRange": {
          expect(
            isIsoDateWithinRange(case_.iso ?? "", { start: case_.start ?? null, end: case_.end ?? null }),
          ).toBe(case_.expect as never);
          return;
        }
        case "startOfWeek": {
          const date = parseIsoDate(case_.iso ?? null);
          expect(
            formatIsoDate(date ? startOfWeek(date, case_.weekStartsOn as CalendarWeekStart) : null),
          ).toBe(case_.expect as never);
          return;
        }
        case "weekBoundaryDelta": {
          expect(
            dayDeltaForWeekBoundary(case_.iso ?? "", case_.weekStartsOn as CalendarWeekStart, case_.edge ?? "start"),
          ).toBe(case_.expect as never);
          return;
        }
        case "daysBetween": {
          pin(daysBetween(case_.start ?? "", case_.end ?? ""), case_.expect);
          return;
        }
        case "calendarWeeks": {
          // today far outside every vector month so isToday never fires
          const weeks = buildCalendarWeeks(
            case_.visibleMonth ?? "",
            case_.weekStartsOn as CalendarWeekStart,
            "1900-01-01",
          );
          expect(
            weeks.map((week) =>
              week.map((day) => ({
                iso: day.iso,
                label: day.label,
                inMonth: day.inMonth,
                selectable: day.selectable,
              })),
            ),
          ).toEqual(case_.expect as never);
          return;
        }
        default:
          throw new Error(`unknown date op: ${case_.op}`);
      }
    });
  }
});

describe("domain conformance: color", () => {
  for (const case_ of vectors.color) {
    test(`${case_.op}: ${case_.hex ?? [case_.r, case_.g, case_.b].join(",")}`, () => {
      switch (case_.op) {
        case "normalizeHex": {
          pin(normalizeHex(case_.hex ?? ""), case_.expect);
          return;
        }
        case "isValidHex": {
          pin(isValidHex(case_.hex ?? ""), case_.expect);
          return;
        }
        case "hexToRgb": {
          const rgb = hexToRgb(case_.hex ?? "");
          const expected = case_.expect as { r: number; g: number; b: number; a?: number };

          expect({ r: rgb.r, g: rgb.g, b: rgb.b }).toEqual({
            r: expected.r,
            g: expected.g,
            b: expected.b,
          });
          if (expected.a !== undefined) {
            expect(Math.abs((rgb.a ?? 0) - expected.a)).toBeLessThan(1e-9);
          }
          return;
        }
        case "rgbToHex": {
          pin(rgbToHex(case_.r ?? 0, case_.g ?? 0, case_.b ?? 0), case_.expect);
          return;
        }
        case "rgbToHexAlpha": {
          pin(rgbToHex(case_.r ?? 0, case_.g ?? 0, case_.b ?? 0, case_.a), case_.expect);
          return;
        }
        case "rgbToHsv": {
          pin(rgbToHsv(case_.r ?? 0, case_.g ?? 0, case_.b ?? 0), case_.expect);
          return;
        }
        case "rgbToHsl": {
          pin(rgbToHsl(case_.r ?? 0, case_.g ?? 0, case_.b ?? 0), case_.expect);
          return;
        }
        case "hsvToRgb": {
          pin(hsvToRgb(case_.h ?? 0, case_.s ?? 0, case_.v ?? 0), case_.expect);
          return;
        }
        case "hsvToHex": {
          pin(hsvToHex(case_.h ?? 0, case_.s ?? 0, case_.v ?? 0), case_.expect);
          return;
        }
        case "hslToRgb": {
          pin(hslToRgb(case_.h ?? 0, case_.s ?? 0, case_.l ?? 0), case_.expect);
          return;
        }
        case "hexToHsv": {
          pin(hexToHsv(case_.hex ?? ""), case_.expect);
          return;
        }
        default:
          throw new Error(`unknown color op: ${case_.op}`);
      }
    });
  }
});

describe("domain conformance: pagination", () => {
  for (const case_ of vectors.pagination) {
    test(`${case_.op}`, () => {
      switch (case_.op) {
        case "visiblePages": {
          expect(buildVisiblePages(case_.page ?? 0, case_.count ?? 0, case_.siblings ?? 0)).toEqual(
            case_.expect as never,
          );
          return;
        }
        case "canRequestPage": {
          expect(canRequestPage(case_.next ?? 0, case_.current ?? 0, case_.total ?? 0)).toBe(
            case_.expect as never,
          );
          return;
        }
        default:
          throw new Error(`unknown pagination op: ${case_.op}`);
      }
    });
  }
});

function jsonNodeToTreeNode(node: JsonTreeNode): TreeNodeLike {
  return {
    value: node.value,
    children: node.children?.map(jsonNodeToTreeNode),
    isBranch: node.isBranch,
    isDisabled: node.isDisabled,
  };
}

const treeNodes: TreeNodeLike[] = vectors.treeNodes.map(jsonNodeToTreeNode);

describe("domain conformance: tree", () => {
  for (const case_ of vectors.tree) {
    test(`${case_.op}`, () => {
      const expanded: string[] = (case_.expanded ?? []).map(String);

      switch (case_.op) {
        case "flatten": {
          const rows = flattenVisibleTreeRows(treeNodes, expanded);
          expect(
            rows.map((row) => ({
              value: row.node.value,
              depth: row.depth,
              parent: row.parent,
              disabled: row.node.isDisabled === true,
            })),
          ).toEqual(case_.expect as never);
          return;
        }
        case "checkState": {
          const node = findTreeNode(treeNodes, case_.value ?? "");
          expect(node ? treeCheckState(node, (case_.checked ?? []).map(String)) : null).toBe(
            case_.expect as never,
          );
          return;
        }
        case "toggleCheck": {
          const node = findTreeNode(treeNodes, case_.value ?? "");
          const next = node ? treeToggleCheck(node, (case_.checked ?? []).map(String)) : [];
          expect([...next].sort()).toEqual([...(case_.expect as string[])].sort());
          return;
        }
        case "range": {
          const rows = flattenVisibleTreeRows(treeNodes, expanded);
          expect(treeRangeSelection(rows, case_.anchor ?? case_.to ?? null, case_.to ?? "")).toEqual(
            case_.expect as never,
          );
          return;
        }
        case "siblingTarget": {
          const siblings = (case_.siblings ?? []).map((value: string) => ({ value }));
          expect(treeSiblingReorderTarget(siblings, case_.value ?? "", case_.up ? -1 : 1)).toEqual(
            case_.expect as never,
          );
          return;
        }
        case "keydown": {
          const rows = flattenVisibleTreeRows(treeNodes, expanded);
          const intent = treeKeydownIntent(
            rows,
            case_.value ?? "",
            case_.key ?? "",
            { altKey: false, shiftKey: case_.shift === true },
            { reorderable: false, expandedValues: expanded },
          );
          pin(intent, case_.expect);
          return;
        }
        case "virtualWindow": {
          expect(
            treeVirtualWindow(
              case_.rowCount ?? 0,
              case_.rowHeight ?? 0,
              case_.scrollTop ?? 0,
              case_.viewport ?? 0,
              case_.overscan ?? 0,
              case_.pinIndex,
            ),
          ).toEqual(case_.expect as never);
          return;
        }
        default:
          throw new Error(`unknown tree op: ${case_.op}`);
      }
    });
  }
});

function durationValueFrom(case_: DurationCase): DurationValue {
  const value = case_.value;
  return {
    hours: typeof value === "number" ? 0 : (value?.hours ?? 0),
    minutes: typeof value === "number" ? 0 : (value?.minutes ?? 0),
    seconds: typeof value === "number" ? 0 : (value?.seconds ?? 0),
  };
}

describe("domain conformance: duration", () => {
  for (const case_ of vectors.duration) {
    test(`${case_.op}: ${case_.name ?? ""}`, () => {
      switch (case_.op) {
        case "totalSeconds": {
          pin(durationTotalSeconds(durationValueFrom(case_)), case_.expect);
          return;
        }
        case "adjust": {
          expect(
            adjustDurationSegment(
              durationValueFrom(case_),
              case_.segment as DurationSegment,
              case_.delta ?? 0,
              case_.maxHours ?? 0,
            ),
          ).toEqual(case_.expect as never);
          return;
        }
        case "set": {
          expect(
            setDurationSegment(
              durationValueFrom(case_),
              case_.segment as DurationSegment,
              case_.raw ?? 0,
              case_.maxHours ?? 0,
            ),
          ).toEqual(case_.expect as never);
          return;
        }
        case "pad": {
          pin(padDurationSegment(Number(case_.value)), case_.expect);
          return;
        }
        default:
          throw new Error(`unknown duration op: ${case_.op}`);
      }
    });
  }
});

describe("domain conformance: nav", () => {
  for (const case_ of vectors.nav) {
    test(`${case_.op}: ${case_.name ?? ""}`, () => {
      const items = (case_.disabled ?? []).map((disabled: boolean) => ({ disabled }));

      switch (case_.op) {
        case "findNext": {
          const result = findNextEnabledIndex(
            items,
            case_.startIndex ?? 0,
            case_.direction === -1 ? -1 : 1,
          );
          pin(result < 0 ? null : result, case_.expect);
          return;
        }
        case "firstEnabled": {
          const result = firstEnabledIndex(items);
          pin(result < 0 ? null : result, case_.expect);
          return;
        }
        default:
          throw new Error(`unknown nav op: ${case_.op}`);
      }
    });
  }
});

describe("domain conformance: timeInput", () => {
  for (const case_ of vectors.timeInput) {
    test(`${case_.op}: ${case_.name ?? ""}`, () => {
      switch (case_.op) {
        case "parse": {
          pin(parseTime(case_.value ?? null), case_.expect);
          return;
        }
        case "format": {
          expect(formatTime(case_.parts ?? { hour: 0, minute: 0, second: 0 }, case_.seconds === true)).toBe(
            case_.expect as never,
          );
          return;
        }
        case "secondsVisible": {
          expect(
            timeSecondsVisible({
              step: case_.step ?? 60,
              committed: case_.committed ?? null,
              defaultValue: case_.defaultValue ?? null,
              min: case_.min ?? null,
              max: case_.max ?? null,
            }),
          ).toBe(case_.expect as never);
          return;
        }
        case "inBounds": {
          expect(timeInBounds(case_.parts ?? { hour: 0, minute: 0, second: 0 }, case_.min ?? null, case_.max ?? null)).toBe(
            case_.expect as never,
          );
          return;
        }
        case "stepAligned": {
          expect(timeStepAligned(case_.parts ?? { hour: 0, minute: 0, second: 0 }, case_.min ?? null, case_.step ?? 60)).toBe(
            case_.expect as never,
          );
          return;
        }
        case "step": {
          const currentParts = case_.current === null || case_.current === undefined ? null : parseTime(case_.current);
          const next = stepTimeSeconds(
            currentParts === null ? null : timeToSeconds(currentParts),
            case_.direction ?? 1,
            case_.min ?? null,
            case_.max ?? null,
            case_.step ?? 60,
          );
          const formatted =
            next === null
              ? null
              : formatTime(
                  secondsToTime(next),
                  timeSecondsVisible({
                    committed: case_.current ?? null,
                    min: case_.min ?? null,
                    max: case_.max ?? null,
                    step: case_.step ?? 60,
                  }),
                );
          pin(formatted, case_.expect);
          return;
        }
        case "transition": {
          const result = timeInputTransition(case_.context as TimeInputContext, case_.event as TimeInputEvent);
          expect({
            context: result.context,
            effects: result.effects,
            invalid: timeInputInvalid(result.context),
          }).toEqual(case_.expect as never);
          return;
        }
        default:
          throw new Error(`unknown timeInput op: ${case_.op}`);
      }
    });
  }
});

describe("domain conformance: numberInput", () => {
  for (const case_ of vectors.numberInput) {
    test(`${case_.op}: ${case_.name ?? ""}`, () => {
      switch (case_.op) {
        case "classify": {
          const classified = classifyNumberDraft(String(case_.value ?? ""));
          const actual: {
            kind: string;
            fractionalDigits: number | null;
            value?: number | null;
          } = {
            kind: classified.kind,
            fractionalDigits: classified.fractionalDigits,
            value: classified.decimal === null ? null : numberDecimalToNumber(classified.decimal),
          };
          // Oversized coefficients lose f64 exactness; vectors may omit
          // `value` and assert draft kind / scale only.
          if (!Object.prototype.hasOwnProperty.call(case_.expect as object, "value")) {
            delete actual.value;
          }
          pin(actual, case_.expect);
          return;
        }
        case "configValid": {
          expect(
            numberInputConfigValid({
              step: case_.step ?? null,
              precision: case_.precision ?? null,
              min: case_.min ?? null,
              max: case_.max ?? null,
            }),
          ).toBe(case_.expect as never);
          return;
        }
        case "inBounds": {
          pin(numberInBounds(Number(case_.value), case_.min ?? null, case_.max ?? null), case_.expect);
          return;
        }
        case "stepAligned": {
          pin(numberStepAligned(Number(case_.value), case_.min ?? null, case_.step ?? null), case_.expect);
          return;
        }
        case "draftValid": {
          expect(
            numberDraftConstraintValid(
              String(case_.value ?? ""),
              case_.min ?? null,
              case_.max ?? null,
              case_.step ?? null,
              case_.precision ?? null,
            ),
          ).toBe(case_.expect as never);
          return;
        }
        case "format": {
          const value = case_.value === undefined ? null : (case_.value as number | null);
          pin(formatNumberCommitted(value, case_.precision ?? null), case_.expect);
          return;
        }
        case "step": {
          expect(
            stepNumberValue(
              case_.current ?? null,
              case_.direction ?? 1,
              case_.min ?? null,
              case_.max ?? null,
              case_.step ?? null,
              case_.precision ?? null,
            ),
          ).toBe(case_.expect as never);
          return;
        }
        case "transition": {
          const result = numberInputTransition(
            numberInputContext(case_.context as NumberInputContext),
            case_.event as NumberInputEvent,
          );
          expect({
            context: result.context,
            effects: result.effects,
            invalid: numberInputInvalid(result.context),
          }).toEqual(case_.expect as never);
          return;
        }
        default:
          throw new Error(`unknown numberInput op: ${case_.op}`);
      }
    });
  }
});

describe("domain conformance: sliderDisplay", () => {
  for (const { name, value, min, step, expect: expected } of vectors.sliderDisplay) {
    test(name, () => {
      expect(defaultVisibleValueText(value, min, step)).toBe(expected);
    });
  }
});

describe("domain conformance: ratingDisplay", () => {
  for (const { name, value, expect: expected } of vectors.ratingDisplay) {
    test(name, () => {
      expect(trimRatingFraction(value)).toBe(expected);
    });
  }
});

describe("domain conformance: fileSize", () => {
  for (const case_ of vectors.fileSize) {
    test(case_.name, () => {
      expect(formatFileSize(case_.bytes)).toBe(case_.expect);
    });
  }
});

describe("domain conformance: ratingClamp", () => {
  for (const { name, value, max, expect: expected } of vectors.ratingClamp) {
    test(name, () => {
      expect(clampRatingDisplayValue(value, max)).toBe(expected);
    });
  }
});

describe("domain conformance: tokenMerge", () => {
  for (const { name, current, next, dedupe, expect: expected } of vectors.tokenMerge) {
    test(name, () => {
      expect(mergeTokens(current, next, dedupe)).toEqual(expected);
    });
  }
});

describe("domain conformance: tokenSplit", () => {
  for (const { name, raw, separators, expect: expected } of vectors.tokenSplit) {
    test(name, () => {
      expect(splitTokenInput(raw, separators)).toEqual(expected);
    });
  }
});

describe("domain conformance: fileAccept", () => {
  for (const { name, accept, file, mediaType, expect: expected } of vectors.fileAccept) {
    test(name, () => {
      expect(fileTypeAccepted(accept, file, mediaType)).toBe(expected);
    });
  }
});

function inboundAccepted(file: {
  receiptId?: string;
  name: string | null;
  mediaType: string;
  accept?: string;
}): boolean {
  return validateInboundFiles(
    {
      protocolVersion: 1,
      batchId: "batch",
      transport: "host",
      files: [
        {
          receiptId: file.receiptId ?? "receipt",
          name: file.name,
          mediaType: file.mediaType,
          size: null,
        },
      ],
    },
    { accept: file.accept },
    { files: true, multipleFiles: false, transport: "host", customDataTypes: [] },
  ).accepted;
}

describe("domain conformance: inboundAccept", () => {
  for (const { name, accept, file, mediaType, expect: expected } of vectors.inboundAccept) {
    test(name, () => {
      expect(inboundAccepted({ accept, name: file, mediaType })).toBe(expected);
    });
  }
});

describe("domain conformance: utf16Caps", () => {
  for (const { name, field, unit, repeat, expect: expected } of vectors.utf16Caps) {
    test(name, () => {
      const value = unit.repeat(repeat);
      const accepted = {
        fileName: () => isPresentableFileName(value),
        receiptId: () => inboundAccepted({ receiptId: value, name: null, mediaType: "" }),
        mediaType: () => inboundAccepted({ name: null, mediaType: value }),
        token: () => isCrossWindowDragReceipt({ protocolVersion: 1, token: value }),
      }[field]();

      expect(accepted).toBe(expected);
    });
  }
});
