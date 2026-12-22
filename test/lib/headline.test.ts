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

  it("renders the lego mocs headline on the section root and sub-routes", () => {
    expect(headlineForPathname("/lego-mocs")).toBe(": Lego Mocs");
    expect(headlineForPathname("/lego-mocs/1")).toBe(": Lego Mocs");
  });

  it("renders the cloud magician headline on the section root and sub-routes", () => {
    expect(headlineForPathname("/the-cloud-magician")).toBe(
      ": The Cloud Magician",
    );
    expect(headlineForPathname("/the-cloud-magician/prelims")).toBe(
      ": The Cloud Magician",
    );
  });

  it("renders no headline for unmapped top-level routes", () => {
    expect(headlineForPathname("/terms-of-service")).toBe("");
    expect(headlineForPathname("/layout/edit")).toBe("");
    expect(headlineForPathname("/about")).toBe("");
  });
});
