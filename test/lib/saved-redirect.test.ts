import { describe, expect, it } from "vitest";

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

  it("falls back on an empty or bare target", () => {
    expect(savedDestination("", FALLBACK)).toBe(`${FALLBACK}?saved=1`);
  });

  it("never sends an off-site fallback through the guard by accident", () => {
    // The fallback itself is caller-built (an editor path), so the helper appends
    // ?saved=1 to whatever fallback it is given.
    expect(savedDestination("//evil.example", "/safe/edit/1")).toBe(
      "/safe/edit/1?saved=1",
    );
  });
});
