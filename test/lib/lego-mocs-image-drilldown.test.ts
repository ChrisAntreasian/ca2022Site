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

const mainImageSrc = () =>
  document
    .querySelector("figure.moc-figure .moc-media img")
    ?.getAttribute("src");

const captionLines = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      "figure.moc-figure figcaption > div",
    ),
  ).map((line) => ({
    isDate: line.classList.contains("moc-date"),
    text: line.textContent?.trim(),
  }));

const shotButtons = () =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      "figure.moc-figure ~ .shots .shot",
    ),
  );

const shotImageSrc = (index: number) =>
  shotButtons()[index].querySelector("img")?.getAttribute("src");

describe("Lego Mocs: posts-only sidebar and in-place image swap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("lists every post title in the sidebar, with no image rows and no Back row", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(navRows().map((row) => row.textContent?.trim())).toEqual([
      "the first build",
      "the second build",
    ]);
    expect(document.querySelectorAll(".bnav .sidebar-button")).toHaveLength(0);

    const active = document.querySelectorAll(".bnav li.active");

    expect(active).toHaveLength(1);
    expect(active[0].textContent?.trim()).toBe("the first build");
  });

  it("swaps the main image in place on a thumbnail click, with no navigation", async () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(mainImageSrc()).toBe("/uploads/one.png");
    expect(captionLines()).toEqual([
      { isDate: true, text: "date -11" },
      { isDate: false, text: "desc -11" },
    ]);

    await fireEvent.click(shotButtons()[1]);

    expect(mainImageSrc()).toBe("/uploads/two.png");
    expect(captionLines()).toEqual([
      { isDate: true, text: "date -12" },
      { isDate: false, text: "desc -12" },
    ]);
    expect(goto).not.toHaveBeenCalled();
  });

  it("renders the date and the description on separate block-level caption lines", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    const caption = document.querySelector("figure.moc-figure figcaption")!;
    const date = caption.querySelector(".moc-date")!;
    const description = caption.querySelector(".moc-description")!;

    expect(date.parentElement).toBe(caption);
    expect(description.parentElement).toBe(caption);
    expect(date.textContent).toBe("date -11");
    expect(description.textContent).toBe("desc -11");
    expect(date.contains(description)).toBe(false);
  });

  it("renders every image of the selected post as a thumbnail of its own url", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(document.querySelector("section.lego-mocs h4")?.textContent).toBe(
      "Screenshots",
    );
    expect(shotImageSrc(0)).toBe("/uploads/one.png");
    expect(shotImageSrc(1)).toBe("/uploads/two.png");
    expect(shotImageSrc(2)).toBe("/uploads/three.png");
  });

  it("puts the fullscreen trigger inside the wrapper that hugs the main image", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    const trigger = document.querySelector<HTMLButtonElement>(
      "figure.moc-figure .moc-media > button.btn.open",
    );

    expect(trigger).not.toBeNull();
    expect(trigger?.parentElement?.querySelector("img")?.tagName).toBe("IMG");
  });

  it("renders the first image on load before any click", () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(mainImageSrc()).toBe("/uploads/one.png");
    expect(
      document.querySelector("figure.moc-figure figcaption .moc-date")
        ?.textContent,
    ).toBe("date -11");
  });

  it("navigates to another post from the sidebar, and the remounted view shows that post's strip and first image", async () => {
    const second = legoCreation(2, "the second build", [
      legoImage(-21, "/uploads/four.png"),
      legoImage(-22, "/uploads/five.png"),
    ]);
    const { rerender } = render(LegoMocsPage, {
      props: { data: legoPageData() },
    });

    await fireEvent.click(shotButtons()[2]);
    expect(mainImageSrc()).toBe("/uploads/three.png");

    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a.sidebar-link"),
    );

    await fireEvent.click(links[1]);

    expect(goto).toHaveBeenCalledWith("/lego-mocs/2/the-second-build", {});

    await rerender({ data: legoPageData({ creation: second }) });

    expect(mainImageSrc()).toBe("/uploads/four.png");
    expect(shotImageSrc(1)).toBe("/uploads/five.png");
    expect(navRows().map((row) => row.textContent?.trim())).toEqual([
      "the first build",
      "the second build",
    ]);
  });

  it("renders the header action link and the post title in one header block when the editor is enabled", () => {
    render(LegoMocsPage, {
      props: { data: legoPageData({ editorEnabled: true }) },
    });

    const wrap = document.querySelector("section.lego-mocs .wrap")!;
    const actionLink = wrap.querySelector<HTMLAnchorElement>(
      ".article-actions a.post-action-link",
    );
    const title = wrap.querySelector("h3");

    expect(actionLink?.getAttribute("href")).toBe("/lego-mocs/edit/1");
    expect(actionLink?.textContent).toBe("Edit mocs");
    expect(title?.textContent).toBe("the first build");
  });

  it("keeps the empty-images message and the posts sidebar for a post with no images", () => {
    const empty = legoCreation(1, "the first build", []);

    render(LegoMocsPage, {
      props: { data: legoPageData({ creation: empty }) },
    });

    expect(document.querySelector("p.empty-images")?.textContent).toBe(
      "This moc has no images yet.",
    );
    expect(document.querySelector("figure.moc-figure")).toBeNull();
    expect(shotButtons()).toHaveLength(0);
    expect(navRows().map((row) => row.textContent?.trim())).toEqual([
      "the first build",
      "the second build",
    ]);
  });
});

describe("Lego Mocs: fullscreen overlay pagination over the selected post", () => {
  const openOverlay = async () => {
    await fireEvent.click(
      document.querySelector<HTMLButtonElement>(
        "figure.moc-figure .moc-media > button.btn.open",
      )!,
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
