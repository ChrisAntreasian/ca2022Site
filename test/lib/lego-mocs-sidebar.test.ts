import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { goto } from "$app/navigation";

import LegoMocsPage from "../../src/routes/lego-mocs/[...id]/+page.svelte";
import ArticleHarness from "./ArticleHarness.svelte";
import { fakeCookies } from "../routes/fakeCookies";
import { loadResult } from "../routes/loadResult";
import type { Item as ArticleItem } from "../../src/lib/Article/types";

vi.mock("svelte/transition", () => ({
  fade: () => ({ duration: 0 }),
  scale: () => ({ duration: 0 }),
}));

const legoImage = (key: number, url: string) => ({
  key,
  url,
  alt: `alt ${key}`,
  dateLabel: "05/01/2026",
  description: `desc ${key}`,
});

const legoCreation = (id: number, title: string) => ({
  id,
  title,
  images: [legoImage(-id, `/uploads/${id}.png`)],
});

const legoPageData = (
  overrides: Partial<{
    creations: ReturnType<typeof legoCreation>[];
    creation: ReturnType<typeof legoCreation> | null;
    editorEnabled: boolean;
  }> = {},
) => ({
  creations: [
    legoCreation(1, "the first build"),
    legoCreation(2, "the second build"),
  ],
  creation: legoCreation(1, "the first build"),
  editorEnabled: false,
  ...overrides,
});

describe("Lego Mocs page: Article chrome sidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("composes Shell, Nav and Item: the sidebar drills into the selected creation and Back lists every creation, with main rendering only the selected one", async () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    expect(document.querySelector(".w-sidebar")).not.toBeNull();
    expect(document.querySelector(".bnav")).not.toBeNull();
    expect(document.querySelectorAll("a.sidebar-link")).toHaveLength(0);

    const backRow = document.querySelector<HTMLButtonElement>(
      ".bnav li button.sidebar-button",
    );
    expect(backRow?.textContent).toBe("Back");

    await fireEvent.click(backRow!);

    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a.sidebar-link"),
    );

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/lego-mocs/1/the-first-build",
      "/lego-mocs/2/the-second-build",
    ]);

    const headings = Array.from(
      document.querySelectorAll("article.creation h2"),
    ).map((heading) => heading.textContent);

    expect(headings).toEqual(["the first build"]);
    expect(document.querySelectorAll("figure.moc-figure")).toHaveLength(1);
  });

  it("marks the selected creation's sidebar item active", async () => {
    const second = legoCreation(2, "the second build");

    render(LegoMocsPage, {
      props: { data: legoPageData({ creation: second }) },
    });

    const backRow = document.querySelector<HTMLButtonElement>(
      ".bnav li button.sidebar-button",
    );
    await fireEvent.click(backRow!);

    const active = document.querySelector("li.active");

    expect(active).not.toBeNull();
    expect(
      active?.querySelector<HTMLAnchorElement>("a.sidebar-link")?.textContent,
    ).toBe("the second build");
  });

  it("keeps the editor action link per selected post only when the editor is enabled", () => {
    const { unmount } = render(LegoMocsPage, {
      props: { data: legoPageData() },
    });

    expect(document.querySelector("a.post-action-link")).toBeNull();

    unmount();

    render(LegoMocsPage, {
      props: { data: legoPageData({ editorEnabled: true }) },
    });

    const actionLink =
      document.querySelector<HTMLAnchorElement>("a.post-action-link");

    expect(actionLink?.getAttribute("href")).toBe("/lego-mocs/edit/1");
    expect(actionLink?.textContent).toBe("Edit mocs");
  });

  it("keeps one figure with the FullScreen open control for the selected creation", () => {
    render(LegoMocsPage, {
      props: {
        data: legoPageData({
          creations: [
            {
              id: 1,
              title: "the first build",
              images: [
                legoImage(-1, "/uploads/one.png"),
                legoImage(-2, "/uploads/two.png"),
              ],
            },
          ],
          creation: {
            id: 1,
            title: "the first build",
            images: [
              legoImage(-1, "/uploads/one.png"),
              legoImage(-2, "/uploads/two.png"),
            ],
          },
        }),
      },
    });

    const figures = Array.from(document.querySelectorAll("figure.moc-figure"));

    expect(figures).toHaveLength(1);

    expect(
      figures[0].querySelector(":scope > .moc-media > img"),
    ).not.toBeNull();
    expect(figures[0].querySelector(".btn.open")).not.toBeNull();
  });

  it("clientNavigates in place to the slug-shaped URL when a sidebar post is clicked", async () => {
    render(LegoMocsPage, { props: { data: legoPageData() } });

    const backRow = document.querySelector<HTMLButtonElement>(
      ".bnav li button.sidebar-button",
    );
    await fireEvent.click(backRow!);

    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a.sidebar-link"),
    );

    await fireEvent.click(links[1]);

    expect(goto).toHaveBeenCalledWith("/lego-mocs/2/the-second-build", {});
  });

  it("renders the empty-state paragraph when there are no creations", () => {
    render(LegoMocsPage, {
      props: { data: legoPageData({ creations: [], creation: null }) },
    });

    expect(
      screen.getByText("No mocs on the page yet. Check back soon."),
    ).toBeInTheDocument();
    expect(document.querySelector(".bnav")).toBeNull();
  });
});

describe("Lego Mocs per-post selection from params.id", () => {
  const imageSlot = (id: number, url: string, name: string) => ({
    image: {
      data: {
        id,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          alternativeText: name,
          caption: name,
          provider: "local",
          provider_metadata: null,
          previewUrl: null,
          url,
          formats: null,
        },
      },
    },
    date: "2026-05-01",
  });

  const populatedPayload = {
    name: "lego-mocs",
    timestamp: 1,
    data: {
      data: [
        {
          id: 1,
          attributes: {
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-05-01T00:00:00.000Z",
            publishedAt: "2026-05-01T00:00:00.000Z",
            title: "the first build",
            order: 1,
            images: [imageSlot(10, "/uploads/clone.png", "clone.png")],
          },
        },
        {
          id: 2,
          attributes: {
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-05-01T00:00:00.000Z",
            publishedAt: "2026-05-01T00:00:00.000Z",
            title: "the second build",
            order: 2,
            images: [imageSlot(20, "/uploads/falcon.png", "falcon.png")],
          },
        },
      ],
      meta: {
        pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
      },
    },
  };

  const mockLegoMocsPayload = (payload: unknown) => {
    vi.doMock("#lib/editing/resources/lego-mocs/lego-mocs.server", () => ({
      readPublicLegoMocsFile: async () => payload,
    }));
  };

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(cleanup);

  it("selects the requested creation by id even when the param carries a slug", async () => {
    mockLegoMocsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/lego-mocs/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "2/the-second-build" },
      } as never),
    );

    expect(result.creation.id).toBe(2);
    expect(result.creation.title).toBe("the second build");
    expect(result.creations.map((moc: { id: number }) => moc.id)).toEqual([
      1, 2,
    ]);
  });

  it("selects the first creation when the param is empty", async () => {
    mockLegoMocsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/lego-mocs/[...id]/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.creation.id).toBe(1);
  });

  it("404s an id that names no creation", async () => {
    mockLegoMocsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/lego-mocs/[...id]/+page.server");

    await expect(
      load({
        cookies: fakeCookies(),
        params: { id: "99/the-gone-build" },
      } as never),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("Article index.svelte default body render stays unchanged for poems and web-experience", () => {
  const poemItems: ArticleItem[] = [
    {
      id: 1,
      title: "First Poem",
      body: "The body of the first poem",
      images: [{ small: "/s.png", large: "/l.png", id: 101 }],
    },
    {
      id: 2,
      title: "Second Poem",
      body: "The body of the second poem",
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("renders the default Article branch with sidebar items when no main snippet is given", () => {
    render(ArticleHarness, {
      props: {
        item: poemItems[0],
        items: poemItems,
        analyticsKey: "poem",
        parentRoute: "poems",
        defaultHeadline: "poetry",
        wrapBasis: 70,
      },
    });

    expect(document.querySelector(".w-sidebar")).not.toBeNull();
    expect(document.querySelector(".bnav")).not.toBeNull();

    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a.sidebar-link"),
    );

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/poems/1/first-poem",
      "/poems/2/second-poem",
    ]);

    expect(screen.getByText("The body of the first poem")).toBeInTheDocument();
    expect(screen.getByText("Screenshots")).toBeInTheDocument();
    expect(document.querySelector('[data-testid="main-override"]')).toBeNull();
  });

  it("renders the main snippet instead of the default body when one is given, keeping the sidebar", () => {
    render(ArticleHarness, {
      props: {
        item: poemItems[0],
        items: poemItems,
        withMain: true,
      },
    });

    expect(screen.getByTestId("main-override")).toBeInTheDocument();
    expect(screen.queryByText("The body of the first poem")).toBeNull();
    expect(document.querySelector(".w-sidebar")).not.toBeNull();

    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a.sidebar-link"),
    );

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/articles/1/first-poem",
      "/articles/2/second-poem",
    ]);
  });
});
