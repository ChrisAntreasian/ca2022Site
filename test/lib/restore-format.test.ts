import { afterEach, describe, expect, it } from "vitest";

import {
  formatVersionLabel,
  MAX_RESTORE_VERSIONS,
  parsePositiveInteger,
  parseRestoreScope,
  RESTORE_NAME_NOTE,
  RESTORE_READ_NOTE,
  TIER_LABELS,
  tierLabel,
} from "#lib/editing/core/restoreFormat";

/**
 * Regression cover for the helpers ticket 009 lifted out of the seven editor
 * route files into `src/lib/editing/core/restoreFormat.ts`. Every expectation
 * here pinned the behaviour the seven byte-identical copies had before the
 * extraction. Ticket 018 changed one of them on purpose: `formatVersionLabel`
 * now renders the viewer's local wall-clock time instead of pure UTC, so its
 * expectations are timezone-pinned (fixed zone, fixed strings) or derived from
 * local getters, never hard-coded against a UTC clock.
 */

describe("parsePositiveInteger", () => {
  it("refuses null, empty and non-numeric input", () => {
    expect(parsePositiveInteger(null)).toBe(null);
    expect(parsePositiveInteger("")).toBe(null);
    expect(parsePositiveInteger("abc")).toBe(null);
    expect(parsePositiveInteger("12abc")).toBe(null);
    expect(parsePositiveInteger("1.5")).toBe(null);
  });

  it("refuses zero, negatives and leading zeros", () => {
    expect(parsePositiveInteger("0")).toBe(null);
    expect(parsePositiveInteger("007")).toBe(null);
    expect(parsePositiveInteger("-5")).toBe(null);
    expect(parsePositiveInteger("+5")).toBe(null);
    expect(parsePositiveInteger(" 5")).toBe(null);
  });

  it("accepts a whole number of milliseconds", () => {
    expect(parsePositiveInteger("1")).toBe(1);
    expect(parsePositiveInteger("42")).toBe(42);
    expect(parsePositiveInteger("1793775110415")).toBe(1793775110415);
  });

  it("refuses anything past the safe-integer boundary", () => {
    expect(parsePositiveInteger(String(Number.MAX_SAFE_INTEGER))).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(parsePositiveInteger("9007199254740992")).toBe(null);
    expect(parsePositiveInteger("99999999999999999999")).toBe(null);
  });
});

describe("parseRestoreScope", () => {
  it("passes the three scope words through", () => {
    expect(parseRestoreScope("draft")).toBe("draft");
    expect(parseRestoreScope("live")).toBe("live");
    expect(parseRestoreScope("legacy")).toBe("legacy");
  });

  it("refuses junk, wrong case and null", () => {
    expect(parseRestoreScope(null)).toBe(null);
    expect(parseRestoreScope("")).toBe(null);
    expect(parseRestoreScope("Draft")).toBe(null);
    expect(parseRestoreScope("LIVE")).toBe(null);
    expect(parseRestoreScope("all")).toBe(null);
    expect(parseRestoreScope("draft live")).toBe(null);
  });
});

describe("formatVersionLabel", () => {
  /** The same "D Month YYYY at HH:MM" shape the module renders, derived from the stamp's LOCAL getters. */
  const LOCAL_MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ] as const;

  const expectedLocalLabel = (timestamp: number): string => {
    const d = new Date(timestamp);
    return `${d.getDate()} ${LOCAL_MONTHS[d.getMonth()]} ${d.getFullYear()} at ${String(
      d.getHours(),
    ).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const ORIGINAL_TZ = process.env.TZ;

  afterEach(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  });

  it("matches the stamp's local wall-clock time in whatever zone the machine is in", () => {
    // Derived from the local getters inside the test, so this expectation is
    // true on a UTC CI runner and on this UTC-5 laptop alike - and it fails
    // under the old all-UTC implementation on any machine that is not UTC.
    for (const ts of [
      0,
      1793775110415,
      1686461314503,
      Date.UTC(2023, 10, 25, 7, 5),
    ]) {
      expect(formatVersionLabel(ts)).toBe(expectedLocalLabel(ts));
    }
  });

  it("would have FAILED under the old UTC implementation: 12:05 UTC in New York is 07:05 local", () => {
    // Pinned zone, fixed expectation: the old all-UTC code renders "12:05"
    // here (the ticket-018 bug), and the local-getter code renders "07:05".
    process.env.TZ = "America/New_York";
    // Sat 25 Nov 2023 12:05 UTC = 07:05 EST (EST is in effect on this date).
    expect(formatVersionLabel(Date.UTC(2023, 10, 25, 12, 5))).toBe(
      "25 November 2023 at 07:05",
    );
  });

  it("zero-pads a single-digit local hour and minute", () => {
    process.env.TZ = "America/New_York";
    // 10:05 UTC = 05:05 EST - single-digit hour, zero-padded.
    expect(formatVersionLabel(Date.UTC(2023, 10, 25, 10, 5))).toBe(
      "25 November 2023 at 05:05",
    );
  });

  it("rolls the local date, not just the clock, across a midnight boundary", () => {
    process.env.TZ = "America/New_York";
    // 02:05 UTC on 25 Nov is 21:05 on 24 Nov in New York - the label's day
    // is the local day. Under UTC this read "25 November".
    expect(formatVersionLabel(Date.UTC(2023, 10, 25, 2, 5))).toBe(
      "24 November 2023 at 21:05",
    );
  });

  it("drops seconds and reads the month by name, not number", () => {
    process.env.TZ = "America/New_York";
    // 1686461314503 = Sun 11 Jun 2023 05:28:34 UTC = 01:28:34 EDT - the
    // seconds are not shown and "June" appears by name.
    expect(formatVersionLabel(1686461314503)).toBe("11 June 2023 at 01:28");
  });

  it("renders the epoch under a pinned zone deterministically", () => {
    process.env.TZ = "America/New_York";
    // 0 ms UTC = 19:00 on 31 Dec 1969 in New York.
    expect(formatVersionLabel(0)).toBe("31 December 1969 at 19:00");
  });
});

describe("TIER_LABELS and tierLabel", () => {
  it("names all three scopes", () => {
    expect(TIER_LABELS).toEqual({
      draft: "(draft)",
      live: "(published version)",
      legacy: "(pre-S3 copy)",
    });
  });

  it("reads each scope's label back", () => {
    expect(tierLabel("draft")).toBe("(draft)");
    expect(tierLabel("live")).toBe("(published version)");
    expect(tierLabel("legacy")).toBe("(pre-S3 copy)");
  });
});

describe("MAX_RESTORE_VERSIONS and the shared notes", () => {
  it("offers the five newest versions", () => {
    expect(MAX_RESTORE_VERSIONS).toBe(5);
  });

  it("pins the two generic restore-panel notes the seven files shared", () => {
    expect(RESTORE_READ_NOTE).toBe(
      "That version could not be read. Pick a version from the list below - nothing has been written to your draft.",
    );
    expect(RESTORE_NAME_NOTE).toBe(
      "A version to restore must be named by a timestamp and one of draft, live or legacy. Pick a version from the list below.",
    );
  });
});
