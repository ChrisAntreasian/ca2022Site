import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";

import ComicPage from "../../src/lib/Comic/ComicPage.svelte";
import PrelimsGallery from "../../src/routes/the-cloud-magician/prelims/_components/PrelimsGallery.svelte";

// FullscreenImage's import graph reaches #lib/analytics at module level; the suite renders no
// FullscreenImage instance, but the module still has to resolve.
vi.mock("#lib/analytics", () => ({
  captureBehavior: vi.fn(),
  captureDetails: vi.fn(),
  captureClickThis: vi.fn(() => () => undefined),
  initMixpanel: vi.fn(),
  initDistinctId: vi.fn(),
}));

describe("the comic page and the prelims page link to each other", () => {
  it("the comic page carries a link to the prelims at its bottom", () => {
    render(ComicPage, {
      categoryTitle: "The Cloud Magician",
      posts: [],
      editorEnabled: false,
    });

    const nav = screen.getByRole("navigation", {
      name: "Cloud Magician prelims",
    });

    expect(nav).toBeTruthy();

    const link = nav.querySelector("a");

    expect(link?.getAttribute("href")).toBe("/the-cloud-magician/prelims");
  });

  it("the prelims gallery carries a link back to the comic page", () => {
    render(PrelimsGallery, {
      prelims: [],
      categoryTitle: "Cloud Magician Prelims",
    });

    const nav = screen.getByRole("navigation", {
      name: "Back to The Cloud Magician",
    });

    expect(nav).toBeTruthy();

    const link = nav.querySelector("a");

    expect(link?.getAttribute("href")).toBe("/the-cloud-magician");
    expect(link?.textContent).toContain("Back to The Cloud Magician");
  });

  it("the prelims gallery says so when there are no prelims yet", () => {
    render(PrelimsGallery, {
      prelims: [],
      categoryTitle: "Cloud Magician Prelims",
    });

    expect(screen.getByText(/No prelims on the page yet/)).toBeTruthy();
  });
});
