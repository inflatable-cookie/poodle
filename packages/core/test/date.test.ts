import { describe, expect, test } from "bun:test";

import {
  addMonthsPreservingDay,
  compareDateTimeValue,
  formatDisplayTimeDate,
  formatIsoDate,
  isTimeValue,
  isValidTimeZone,
  normalizeDateTimeRangeValue,
  parseIsoDate,
} from "../src/date.ts";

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
