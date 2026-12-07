import { describe, expect, it } from "vitest";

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
 * here pins the behaviour the seven byte-identical copies had before the
 * extraction - extraction must not change a single result.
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
  it("labels the epoch in UTC", () => {
    expect(formatVersionLabel(0)).toBe("1 January 1970 at 00:00");
  });

  it("zero-pads single-digit hours and minutes", () => {
    // Date.UTC(2023, 10, 25, 7, 5) = 25 November 2023, 07:05 UTC.
    expect(formatVersionLabel(Date.UTC(2023, 10, 25, 7, 5))).toBe(
      "25 November 2023 at 07:05",
    );
  });

  it("labels a real poems snapshot stamp", () => {
    // 1793775110415 = Wed 04 Nov 2026 06:51:50 UTC.
    expect(formatVersionLabel(1793775110415)).toBe("4 November 2026 at 06:51");
  });

  it("drops seconds and reads the month by name, not number", () => {
    // 1686461314503 = Sun 11 Jun 2023 05:28:34 UTC - the seconds are not shown.
    expect(formatVersionLabel(1686461314503)).toBe("11 June 2023 at 05:28");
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
