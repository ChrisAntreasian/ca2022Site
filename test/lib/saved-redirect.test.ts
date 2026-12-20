import { describe, expect, it } from "vitest";

import { isSafeRedirectTarget } from "#lib/editing/core/redirectTarget";
import { savedDestination } from "#lib/editing/core/savedRedirect";

const FALLBACK = "/the-souljuicer/edit/7";

describe("savedDestination", () => {
  it("keeps a plain same-origin relative path and joins with ?", () => {
    expect(savedDestination("/the-souljuicer/edit/3", FALLBACK)).toBe(
      "/the-souljuicer/edit/3?saved=1",
    );
  });

  it("joins a query-carrying target with & instead of a second ?", () => {
    expect(
      savedDestination("/the-souljuicer/edit/3?tab=images", FALLBACK),
    ).toBe("/the-souljuicer/edit/3?tab=images&saved=1");
  });

  it("refuses a protocol-relative target and falls back", () => {
    expect(savedDestination("//evil.example/the-souljuicer", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
  });

  it("refuses a backslash-prefixed target and falls back", () => {
    expect(savedDestination("/\\evil.example/the-souljuicer", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
  });

  it("refuses an absolute URL target and falls back", () => {
    expect(
      savedDestination("https://evil.example/the-souljuicer", FALLBACK),
    ).toBe(`${FALLBACK}?saved=1`);
  });

  it("refuses an embedded double slash anywhere and falls back", () => {
    expect(savedDestination("/the-souljuicer//edit/3", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
    expect(savedDestination("/the-souljuicer/edit/3?next=//x", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
  });

  it("refuses an embedded backslash anywhere and falls back", () => {
    expect(savedDestination("/the-souljuicer/\\edit/3", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
  });

  it("refuses a control character anywhere and falls back", () => {
    expect(savedDestination("/the-souljuicer/edit/3\u0000", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
    expect(savedDestination("/the\nsouljuicer/edit/3", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
    expect(
      savedDestination("/the-souljuicer/edit/3\u001b]0;x\u0007", FALLBACK),
    ).toBe(`${FALLBACK}?saved=1`);
  });

  it("refuses whitespace anywhere and falls back", () => {
    expect(savedDestination("/the souljuicer/edit/3", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
    expect(savedDestination("/the-souljuicer/edit/3\t", FALLBACK)).toBe(
      `${FALLBACK}?saved=1`,
    );
  });

  it("falls back on an empty or bare target", () => {
    expect(savedDestination("", FALLBACK)).toBe(`${FALLBACK}?saved=1`);
  });

  it("never sends an off-site fallback through the guard by accident", () => {
    expect(savedDestination("//evil.example", "/safe/edit/1")).toBe(
      "/safe/edit/1?saved=1",
    );
  });
});

const ACCEPTED = [
  "/",
  "/poems",
  "/the-souljuicer/edit/3",
  "/poems/edit/4/new-poem?tab=images",
  "/poems/edit/4/new-poem?next=%2Fpoems",
];

const REFUSED = [
  "",
  "poems/edit/3",
  "https://evil.example/the-souljuicer",
  "//evil.example/the-souljuicer",
  "/\\evil.example/the-souljuicer",
  "/the-souljuicer/\\edit/3",
  "/the-souljuicer//edit/3",
  "/the-souljuicer/edit/3?next=//x",
  "/the souljuicer/edit/3",
  "/the-souljuicer/edit/3\t",
  "/the-souljuicer/edit/3\u0000",
  "/the\nsouljuicer/edit/3",
  "/caf\u00e9",
];

describe("isSafeRedirectTarget, the one predicate both redirect guards call", () => {
  it("accepts printable slash-rooted paths without double slashes or backslashes", () => {
    ACCEPTED.forEach((target) => {
      expect(isSafeRedirectTarget(target), target).toBe(true);
    });
  });

  it("refuses every protocol-relative, backslash, control, whitespace or non-ASCII shape", () => {
    REFUSED.forEach((target) => {
      expect(isSafeRedirectTarget(target), JSON.stringify(target)).toBe(false);
    });
  });

  it("refuses values that are not strings at all", () => {
    expect(isSafeRedirectTarget(null)).toBe(false);
    expect(isSafeRedirectTarget(undefined)).toBe(false);
    expect(isSafeRedirectTarget(42)).toBe(false);
  });

  it("keeps savedDestination's accept/refuse in step with the shared predicate", () => {
    ACCEPTED.forEach((target) => {
      const destination = savedDestination(target, FALLBACK);

      expect(destination.startsWith(target), target).toBe(true);
    });

    REFUSED.forEach((target) => {
      expect(savedDestination(target, FALLBACK), target).toBe(
        `${FALLBACK}?saved=1`,
      );
    });
  });
});
