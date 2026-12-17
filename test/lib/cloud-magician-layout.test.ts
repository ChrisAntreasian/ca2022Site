import { describe, expect, it } from "vitest";

import { resolveImageAlt } from "#lib/editing/core/media";
import { cloudMagicianSlotCount } from "#lib/editing/resources/cloud-magician/cloud-magician";
import {
  comicPlacement,
  comicPlacementClass,
} from "../../src/routes/the-cloud-magician/_components/placement";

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

describe("comicPlacement", () => {
  it("places a single post left or right per its side, defaulting a missing side to right", () => {
    expect(comicPlacement("single", "left")).toBe("single-left");
    expect(comicPlacement("single", "right")).toBe("single-right");
  });

  it("renders a spread full width and a double as one pair regardless of side", () => {
    expect(comicPlacement("spread", "left")).toBe("spread");
    expect(comicPlacement("spread", "right")).toBe("spread");
    expect(comicPlacement("double", "left")).toBe("double");
    expect(comicPlacement("double", "right")).toBe("double");
  });

  it("maps the placement to the post's class modifier", () => {
    expect(comicPlacementClass("single", "left")).toBe(
      "comic-post--single-left",
    );
    expect(comicPlacementClass("single", "right")).toBe(
      "comic-post--single-right",
    );
    expect(comicPlacementClass("spread", "right")).toBe("comic-post--spread");
    expect(comicPlacementClass("double", "left")).toBe("comic-post--double");
  });
});

describe("cloudMagicianSlotCount", () => {
  it("keeps the kind-to-slot-count rule the render layer depends on", () => {
    expect(cloudMagicianSlotCount("single")).toBe(1);
    expect(cloudMagicianSlotCount("spread")).toBe(1);
    expect(cloudMagicianSlotCount("double")).toBe(2);
  });
});
