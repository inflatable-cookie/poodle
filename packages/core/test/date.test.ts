import { describe, expect, test } from "bun:test";

import {
  addDays,
  addMonths,
  addMonthsPreservingDay,
  buildCalendarWeeks,
  compareDateTimeValue,
  formatDisplayTimeDate,
  formatIsoDate,
  isTimeValue,
  isValidTimeZone,
  monthAnchorIso,
  normalizeDateTimeRangeValue,
  parseIsoDate,
  startOfMonth,
  utcDate,
} from "../src/date.ts";

describe("early years (0000-0099) keep their century through calendar math", () => {
  test("arithmetic results do not remap years to 1900-1999", () => {
    expect(formatIsoDate(addDays(parseIsoDate("0050-01-01")!, 1))).toBe("0050-01-02");
    expect(formatIsoDate(addDays(parseIsoDate("0050-01-01")!, -1))).toBe("0049-12-31");
    expect(formatIsoDate(addMonths(parseIsoDate("0050-01-15")!, -1))).toBe("0049-12-01");
    expect(formatIsoDate(addMonths(parseIsoDate("0050-01-15")!, 1))).toBe("0050-02-01");
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("0050-01-31")!, 1))).toBe("0050-02-28");
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("0000-01-31")!, 1))).toBe("0000-02-29");
    expect(formatIsoDate(startOfMonth(parseIsoDate("0099-12-20")!))).toBe("0099-12-01");
  });

  test("month navigation anchors and the calendar grid stay in the early year", () => {
    expect(monthAnchorIso("0050-01-01")).toBe("0050-01-01");
    expect(monthAnchorIso("0050-06-15")).toBe("0050-06-01");

    const weeks = buildCalendarWeeks("0050-01-01", "sunday", "0050-01-01");
    const days = weeks.flat();
    expect(days.every((day) => day.iso.startsWith("00"))).toBe(true);

    const inMonth = days.filter((day) => day.inMonth).map((day) => day.iso);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0]).toBe("0050-01-01");
    expect(inMonth.at(-1)).toBe("0050-01-31");
    expect(days.find((day) => day.iso === "0050-01-01")?.isToday).toBe(true);
  });
});

describe("supported boundary 0000-01-01 .. 9999-12-31", () => {
  test("utcDate builds early years without remapping them to 1900-1999", () => {
    expect(utcDate(50, 0, 1).getUTCFullYear()).toBe(50);
    expect(formatIsoDate(utcDate(50, 5, 1))).toBe("0050-06-01");
    expect(formatIsoDate(utcDate(0, 0, 1))).toBe("0000-01-01");
  });

  test("formatIsoDate has no ISO form outside the range", () => {
    const first = parseIsoDate("0000-01-01")!;
    const last = parseIsoDate("9999-12-31")!;
    expect(formatIsoDate(first)).toBe("0000-01-01");
    expect(formatIsoDate(last)).toBe("9999-12-31");
    expect(formatIsoDate(addDays(first, -1))).toBeNull();
    expect(formatIsoDate(addMonths(first, -1))).toBeNull();
    expect(formatIsoDate(addDays(last, 1))).toBeNull();
    expect(formatIsoDate(addMonths(last, 1))).toBeNull();
    expect(formatIsoDate(new Date(Number.NaN))).toBeNull();
  });

  test("the January 0000 grid emits empty iso for out-of-range cells and valid ISO everywhere else", () => {
    const cells = buildCalendarWeeks("0000-01-01", "sunday", "0000-01-01").flat();
    expect(cells).toHaveLength(42);

    const outOfRange = cells.filter((cell) => cell.iso === "");
    expect(outOfRange.length).toBeGreaterThan(0);
    for (const cell of outOfRange) {
      expect(cell.selectable).toBe(false);
      expect(cell.label).toBe("");
      expect(cell.inMonth).toBe(false);
      expect(cell.isToday).toBe(false);
    }
    for (const cell of cells.filter((cell) => cell.iso !== "")) {
      expect(cell.selectable).toBe(true);
      expect(cell.label).not.toBe("");
      expect(parseIsoDate(cell.iso)).not.toBeNull();
    }

    expect(cells.filter((cell) => cell.isToday).map((cell) => cell.iso)).toEqual(["0000-01-01"]);
    const inMonth = cells.filter((cell) => cell.inMonth).map((cell) => cell.iso);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0]).toBe("0000-01-01");
    expect(inMonth.at(-1)).toBe("0000-01-31");
  });

  test("the grid at 9999-12 keeps every non-empty cell a valid date", () => {
    const cells = buildCalendarWeeks("9999-12-01", "monday", "9999-12-01").flat();
    for (const cell of cells.filter((cell) => cell.iso !== "")) {
      expect(parseIsoDate(cell.iso)).not.toBeNull();
    }
    expect(cells.filter((cell) => cell.inMonth).map((cell) => cell.iso).at(-1)).toBe("9999-12-31");
  });

  test("month navigation stops at the edges rather than producing malformed months", () => {
    expect(formatIsoDate(addMonths(parseIsoDate("0000-01-15")!, -1))).toBeNull();
    expect(formatIsoDate(addMonths(parseIsoDate("9999-12-15")!, 1))).toBeNull();
    expect(formatIsoDate(addMonths(parseIsoDate("0000-02-15")!, -1))).toBe("0000-01-01");
    expect(formatIsoDate(startOfMonth(parseIsoDate("0000-01-20")!))).toBe("0000-01-01");
  });
});

describe("iso parse/format/arithmetic", () => {
  test("round trip and invalid handling", () => {
    expect(formatIsoDate(parseIsoDate("2026-07-10"))).toBe("2026-07-10");
    expect(parseIsoDate("2026-13-40")).toBeNull();
    expect(parseIsoDate("not-a-date")).toBeNull();
    expect(parseIsoDate(null)).toBeNull();
  });

  test("years 0000-0099 parse as literal years, matching the Rust parser", () => {
    expect(parseIsoDate("0050-01-01")?.getUTCFullYear()).toBe(50);
    expect(formatIsoDate(parseIsoDate("0001-01-01"))).toBe("0001-01-01");
    expect(formatIsoDate(parseIsoDate("0099-12-31"))).toBe("0099-12-31");
    expect(formatIsoDate(parseIsoDate("0000-02-29"))).toBe("0000-02-29");
    expect(parseIsoDate("0050-02-30")).toBeNull();
  });

  test("addMonthsPreservingDay keeps the day when paging months", () => {
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2026-03-14")!, 1))).toBe("2026-04-14");
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2026-03-14")!, -1))).toBe("2026-02-14");
  });

  test("addMonthsPreservingDay clamps to the target month's last day", () => {
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2026-01-31")!, 1))).toBe("2026-02-28");
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2026-03-31")!, -1))).toBe("2026-02-28");
  });

  test("addMonthsPreservingDay handles leap years", () => {
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2024-02-29")!, 1))).toBe("2024-03-29");
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2024-01-31")!, 1))).toBe("2024-02-29");
  });

  test("addMonthsPreservingDay rolls over years in both directions", () => {
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2026-12-15")!, 1))).toBe("2027-01-15");
    expect(formatIsoDate(addMonthsPreservingDay(parseIsoDate("2026-01-15")!, -1))).toBe("2025-12-15");
  });
});

describe("date-time values", () => {
  test("compact display puts local time before the local date", () => {
    const value = new Date(2026, 5, 25, 12, 45);
    expect(formatDisplayTimeDate(value, "en-GB")).toBe("12:45 25/06/2026");
    expect(formatDisplayTimeDate("not-a-date", "en-GB")).toBe("");
  });

  test("compare and range normalization", () => {
    expect(
      compareDateTimeValue({ date: "2026-01-01", time: "09:00" }, { date: "2026-01-01", time: "10:00" }),
    ).toBeLessThan(0);

    const normalized = normalizeDateTimeRangeValue({
      start: { date: "2026-01-02", time: "09:00" },
      end: { date: "2026-01-01", time: "09:00" },
    });
    expect(normalized.start.date).toBe("2026-01-01");
  });

  test("time and timezone validation", () => {
    expect(isTimeValue("23:59")).toBe(true);
    expect(isTimeValue("24:00")).toBe(false);
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
  });
});
