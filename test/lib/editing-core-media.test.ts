import { describe, it, expect } from "vitest";

import { findImagePatchTarget, strapiEntryId } from "#lib/editing/core/media";

const filledSlot = (id: number, url: string) => ({
  image: { data: { id, attributes: { url } } },
});

const emptySlot = () => ({ image: { data: null } });

const slots = [
  filledSlot(10, "https://cdn/a.png"),
  filledSlot(20, "https://cdn/b.png"),
  emptySlot(),
  filledSlot(30, "https://cdn/c.png"),
  emptySlot(),
];

describe("findImagePatchTarget", () => {
  it("matches the marker imageId first", () => {
    expect(findImagePatchTarget(slots, { imageId: 20, url: null })).toBe(1);
  });

  it("prefers the imageId match even when a url match sits earlier", () => {
    expect(
      findImagePatchTarget(slots, { imageId: 30, url: "https://cdn/a.png" }),
    ).toBe(3);
  });

  it("falls back to the url match when no imageId hits", () => {
    expect(
      findImagePatchTarget(slots, { imageId: 99, url: "https://cdn/b.png" }),
    ).toBe(1);
  });

  it("falls back to the first empty slot when neither id nor url hits", () => {
    expect(findImagePatchTarget(slots, { imageId: null, url: null })).toBe(2);
    expect(
      findImagePatchTarget(slots, { imageId: 99, url: "https://cdn/none" }),
    ).toBe(2);
  });

  it("treats a null imageId with an empty string url as no hits", () => {
    expect(findImagePatchTarget(slots, { imageId: null, url: "" })).toBe(2);
  });

  it("returns -1 when every slot is filled and nothing matches", () => {
    expect(
      findImagePatchTarget([filledSlot(1, "https://cdn/a.png")], {
        imageId: null,
        url: "https://cdn/none.png",
      }),
    ).toBe(-1);
  });

  it("answers -1 for an empty slot list", () => {
    expect(findImagePatchTarget([], { imageId: 1, url: "x" })).toBe(-1);
    expect(findImagePatchTarget([], { imageId: null, url: null })).toBe(-1);
  });
});

describe("strapiEntryId", () => {
  it("keeps positive integers", () => {
    expect(strapiEntryId(1)).toBe(1);
    expect(strapiEntryId(42)).toBe(42);
  });

  it("refuses zero", () => {
    expect(strapiEntryId(0)).toBe(0);
  });

  it("refuses negatives", () => {
    expect(strapiEntryId(-7)).toBe(0);
  });

  it("refuses non-integers", () => {
    expect(strapiEntryId(1.5)).toBe(0);
    expect(strapiEntryId(NaN)).toBe(0);
    expect(strapiEntryId(Infinity)).toBe(0);
  });

  it("refuses strings and other non-numbers", () => {
    expect(strapiEntryId("3")).toBe(0);
    expect(strapiEntryId("")).toBe(0);
    expect(strapiEntryId(null)).toBe(0);
    expect(strapiEntryId(undefined)).toBe(0);
  });
});
