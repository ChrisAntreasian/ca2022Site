import { describe, expect, it } from "vitest";

import { resolveImageAlt } from "#lib/editing/core/media";
import { cloudMagicianSlotCount } from "#lib/editing/resources/cloud-magician/cloud-magician";

describe("resolveImageAlt", () => {
  it("returns the first candidate that is non-empty after trimming", () => {
    expect(resolveImageAlt(["first", "second"], "fallback")).toBe("first");
    expect(resolveImageAlt([null, "  ", "third", "fourth"], "fallback")).toBe(
      "third",
    );
    expect(resolveImageAlt([undefined, "", "kept"], "fallback")).toBe("kept");
  });

  it("returns the fallback when every candidate is missing or blank", () => {
    expect(resolveImageAlt([], "fallback")).toBe("fallback");
    expect(resolveImageAlt([null, undefined, "", "   "], "fallback")).toBe(
      "fallback",
    );
  });
});

describe("cloudMagicianSlotCount", () => {
  it("keeps the kind-to-slot-count rule the render layer depends on", () => {
    expect(cloudMagicianSlotCount("single")).toBe(1);
    expect(cloudMagicianSlotCount("spread")).toBe(1);
    expect(cloudMagicianSlotCount("double")).toBe(2);
  });
});
