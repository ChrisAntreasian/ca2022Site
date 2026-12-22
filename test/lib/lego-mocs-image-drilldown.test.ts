import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { goto } from "$app/navigation";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import LegoMocsPage from "../../src/routes/lego-mocs/[...id]/+page.svelte";
import FullscreenImage from "../../src/lib/Fullscreen/FullscreenImage.svelte";

vi.mock("svelte/transition", () => ({
  fade: () => ({ duration: 0 }),
  scale: () => ({ duration: 0 }),
}));

const legoImage = (
  key: number,
  url: string,
  overrides: Partial<{
    dateLabel: string;
    description: string;
    alt: string;
  }> = {},
) => ({
  key,
  url,
  alt: `alt ${key}`,
  dateLabel: `date ${key}`,
  description: `desc ${key}`,
  ...overrides,
});

const legoCreation = (
  id: number,
  title: string,
  images: ReturnType<typeof legoImage>[],
) => ({ id, title, images });

const legoPageData = (
  overrides: Partial<{
    creations: ReturnType<typeof legoCreation>[];
    creation: ReturnType<typeof legoCreation> | null;
    editorEnabled: boolean;
  }> = {},
) => {
  const first = legoCreation(1, "the first build", [
    legoImage(-11, "/uploads/one.png"),
    legoImage(-12, "/uploads/two.png"),
    legoImage(-13, "/uploads/three.png"),
  ]);
  const second = legoCreation(2, "the second build", [
    legoImage(-21, "/uploads/four.png"),
  ]);

  return {
    creations: [first, second],
    creation: first,
    editorEnabled: false,
    ...overrides,
  };
};

const navRows = () =>
  Array.from(document.querySelectorAll<HTMLElement>(".bnav ul > li"));

const navRowButton = (index: number) =>
  navRows()[index].querySelector<HTMLButtonElement>("button")!;

const mainImageSrc = () =>
  document
    .querySelector("figure.moc-figure .moc-media img")
    ?.getAttribute("src");

describe("Lego Mocs: sidebar image drill-down", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("drills into the selected post on load: a back row on top and one text row per image, with the shown image's row active", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(navRows().map((row) => row.textContent?.trim())).toEqual([
      "Back",
      "date -11",
      "date -12",
      "date -13",
    ]);

    const active = document.querySelectorAll(".bnav li.active");

    expect(active).toHaveLength(1);
    expect(active[0].textContent?.trim()).toBe("date -11");
  });

  it("falls back to the file name when an image has no date label", () => {
    const creation = legoCreation(1, "the first build", [
      legoImage(-11, "/uploads/ship.png?w=800", { dateLabel: "" }),
    ]);

    render(LegoMocsPage, {
      props: { data: legoPageData({ creation }) },
    });

    expect(navRows().map((row) => row.textContent?.trim())).toEqual([
      "Back",
      "ship.png",
    ]);
  });

  it("swaps the main image in place on a sidebar image click, with no navigation", async () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(mainImageSrc()).toBe("/uploads/one.png");
    expect(
      document.querySelector("figure.moc-figure figcaption")?.textContent,
    ).toContain("date -11");

    await fireEvent.click(navRowButton(2));

    expect(mainImageSrc()).toBe("/uploads/two.png");
    expect(
      document.querySelector("figure.moc-figure figcaption")?.textContent,
    ).toContain("desc -12");

    const active = document.querySelectorAll(".bnav li.active");

    expect(active).toHaveLength(1);
    expect(active[0].textContent?.trim()).toBe("date -12");
    expect(goto).not.toHaveBeenCalled();
  });

  it("renders the first image on load before any click", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(mainImageSrc()).toBe("/uploads/one.png");
    expect(
      document.querySelector("figure.moc-figure figcaption .moc-date")
        ?.textContent,
    ).toBe("date -11");
  });

  it("returns to the posts list on the back row, and post clicks navigate from there", async () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    await fireEvent.click(navRowButton(0));

    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a.sidebar-link"),
    );

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/lego-mocs/1/the-first-build",
      "/lego-mocs/2/the-second-build",
    ]);
    expect(document.querySelectorAll(".bnav .sidebar-button")).toHaveLength(0);
    expect(mainImageSrc()).toBe("/uploads/one.png");

    await fireEvent.click(links[1]);

    expect(goto).toHaveBeenCalledWith("/lego-mocs/2/the-second-build", {});
  });

  it("switching posts remounts the view: the drill-down returns with the new post's rows and first image", async () => {
    const second = legoCreation(2, "the second build", [
      legoImage(-21, "/uploads/four.png"),
      legoImage(-22, "/uploads/five.png"),
    ]);
    const { rerender } = render(LegoMocsPage, {
      props: { data: legoPageData() },
    });

    await fireEvent.click(navRowButton(3));
    expect(mainImageSrc()).toBe("/uploads/three.png");

    await fireEvent.click(navRowButton(0));
    expect(document.querySelectorAll(".bnav .sidebar-link")).toHaveLength(2);

    await rerender({ data: legoPageData({ creation: second }) });

    expect(navRows().map((row) => row.textContent?.trim())).toEqual([
      "Back",
      "date -21",
      "date -22",
    ]);
    expect(mainImageSrc()).toBe("/uploads/four.png");
  });

  it("keeps the empty-images message with only the back row for a post with no images", () => {
    const empty = legoCreation(1, "the first build", []);

    render(LegoMocsPage, {
      props: { data: legoPageData({ creation: empty }) },
    });

    expect(document.querySelector("p.empty-images")?.textContent).toBe(
      "This moc has no images yet.",
    );
    expect(document.querySelector("figure.moc-figure")).toBeNull();
    expect(navRows().map((row) => row.textContent?.trim())).toEqual(["Back"]);
  });
});

describe("Lego Mocs: fullscreen overlay pagination over the selected post", () => {
  const openOverlay = async () => {
    await fireEvent.click(
      document.querySelector<HTMLButtonElement>("figure.moc-figure .btn.open")!,
    );
  };

  const overlayImgSrc = () =>
    document.querySelector(".wrap img.fs")?.getAttribute("src");

  const lastButton = () =>
    document.querySelector<HTMLButtonElement>(".pagination-link.last");

  const nextButton = () =>
    document.querySelector<HTMLButtonElement>(".pagination-link.next");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("opens with arrows that step only within the selected post's images", async () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    await openOverlay();

    expect(document.querySelector(".page-control")).not.toBeNull();
    expect(overlayImgSrc()).toBe("/uploads/one.png");
    expect(lastButton()?.classList.contains("disabled")).toBe(true);
    expect(nextButton()?.classList.contains("disabled")).toBe(false);

    await fireEvent.click(nextButton()!);

    expect(mainImageSrc()).toBe("/uploads/two.png");
    expect(overlayImgSrc()).toBe("/uploads/two.png");
    expect(lastButton()?.classList.contains("disabled")).toBe(false);

    await fireEvent.click(nextButton()!);

    expect(overlayImgSrc()).toBe("/uploads/three.png");
    expect(nextButton()?.classList.contains("disabled")).toBe(true);

    await fireEvent.click(lastButton()!);

    expect(overlayImgSrc()).toBe("/uploads/two.png");
    expect(goto).not.toHaveBeenCalled();
  });

  it("opens a one-image post's overlay with no arrows, because pagination stays inside that post", async () => {
    const single = legoCreation(2, "the second build", [
      legoImage(-21, "/uploads/four.png"),
    ]);

    render(LegoMocsPage, {
      props: { data: legoPageData({ creation: single }) },
    });

    await openOverlay();

    expect(overlayImgSrc()).toBe("/uploads/four.png");
    expect(document.querySelector(".page-control")).toBeNull();
  });
});

describe("FullscreenImage consumers stay byte-identical", () => {
  afterEach(cleanup);

  it("FullscreenImage.svelte carries no pagination forwarding", () => {
    const source = readFileSync(
      resolve("src/lib/Fullscreen/FullscreenImage.svelte"),
      "utf8",
    );

    expect(source).not.toContain("paginateItem");
    expect(source).not.toContain("paginationDetails");
  });

  it("the prelims and comics consumers neither import pagination nor pass it", () => {
    for (const consumer of [
      "src/routes/the-cloud-magician/prelims/_components/PrelimsGallery.svelte",
      "src/lib/Comic/ComicPost.svelte",
    ]) {
      const source = readFileSync(resolve(consumer), "utf8");

      expect(source).toContain("FullscreenImage");
      expect(source).not.toContain("paginateItem");
      expect(source).not.toContain("paginationDetails");
      expect(source).not.toContain("Fullscreen/index.svelte");
    }
  });

  it("a FullscreenImage overlay opens without pagination arrows", async () => {
    render(FullscreenImage, {
      props: {
        id: -1,
        title: "some piece",
        img: "/uploads/plain.png",
        alt: "plain",
        analyticsKey: "Test",
      },
    });

    await fireEvent.click(
      document.querySelector<HTMLButtonElement>("button.btn.open")!,
    );

    expect(document.querySelector(".wrap img.fs")?.getAttribute("src")).toBe(
      "/uploads/plain.png",
    );
    expect(document.querySelector(".page-control")).toBeNull();
  });
});
