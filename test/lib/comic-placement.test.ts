import { describe, expect, it } from "vitest";

import { comicPlacement, comicPlacementClass } from "#lib/Comic/placement";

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
