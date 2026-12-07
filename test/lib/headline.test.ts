import { describe, it, expect } from "vitest";
import { headlineForPathname } from "../../src/lib/headline";

describe("headlineForPathname", () => {
  it("renders no headline on the home route", () => {
    expect(headlineForPathname("/")).toBe("");
  });

  it("renders the poems headline on the poems root", () => {
    expect(headlineForPathname("/poems")).toBe(": Poetry");
  });

  it("renders the poems headline on poems sub-routes", () => {
    expect(headlineForPathname("/poems/8/what-we-don-t-know")).toBe(": Poetry");
  });

  it("renders the quintuplapus headline on the section root and sub-routes", () => {
    expect(headlineForPathname("/the-quintuplapus")).toBe(": The Quintuplapus");
    expect(headlineForPathname("/the-quintuplapus/some-poem")).toBe(
      ": The Quintuplapus",
    );
  });

  it("renders the web headline on the section root and sub-routes", () => {
    expect(headlineForPathname("/web-experience")).toBe(": Web");
    expect(headlineForPathname("/web-experience/anything/deeper")).toBe(
      ": Web",
    );
  });

  it("renders no headline for unmapped top-level routes", () => {
    expect(headlineForPathname("/terms-of-service")).toBe("");
    expect(headlineForPathname("/layout/edit")).toBe("");
    expect(headlineForPathname("/about")).toBe("");
  });
});
