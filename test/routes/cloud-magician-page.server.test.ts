import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";

let editorUnlocked = false;

const mockCloudMagicianPayload = (payload: unknown) => {
  vi.doMock(
    "#lib/editing/resources/cloud-magician/cloud-magician.server",
    () => ({
      readPublicCloudMagicianFile: async () => payload,
    }),
  );
  vi.doMock("#lib/editing/core/session.server", () => ({
    isEditorUnlockedForRequest: () => editorUnlocked,
  }));
};

const imageSlot = (id: number, url: string, name: string | null) => ({
  image: {
    data:
      name === null
        ? null
        : {
            id,
            attributes: {
              createdAt: "2026-05-01T00:00:00.000Z",
              updatedAt: "2026-05-01T00:00:00.000Z",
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
});

const populatedPayload = {
  name: "the-cloud-magician",
  timestamp: 1,
  data: {
    data: [
      {
        id: 2,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "the second post",
          kind: "double",
          order: 2,
          copy: "two pages, one seam",
          images: [
            imageSlot(20, "/uploads/final-a.png", "final-a.png"),
            imageSlot(21, "/uploads/final-b.png", "final-b.png"),
          ],
        },
      },
      {
        id: 1,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          kind: "single",
          side: "left",
          order: 1,
          images: [imageSlot(10, "/uploads/first.png", "first.png")],
        },
      },
      {
        id: 3,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "   ",
          kind: "spread",
          order: 3,
          images: [imageSlot(30, "/uploads/wide.png", null)],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 3 },
    },
  },
};

describe("The Cloud Magician page server load", () => {
  beforeEach(() => {
    vi.resetModules();
    editorUnlocked = false;
  });

  it("renders posts in order with display-only page numbers, kind data and inline copy", async () => {
    mockCloudMagicianPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/the-cloud-magician/[...pid]/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.categoryTitle).toBe("The Cloud Magician");
    expect(result.posts.map((post: { id: number }) => post.id)).toEqual([
      1, 2, 3,
    ]);

    const [first, second, third] = result.posts;

    expect(first.pageNumber).toBe(1);
    expect(second.pageNumber).toBe(2);
    expect(third.pageNumber).toBe(3);

    expect(first.kind).toBe("single");
    expect(first.side).toBe("left");
    expect(second.kind).toBe("double");
    expect(second.side).toBe("right");
    expect(second.copy).toBe("two pages, one seam");
    expect(second.images.map((image: { url: string }) => image.url)).toEqual([
      "/uploads/final-a.png",
      "/uploads/final-b.png",
    ]);
    expect(third.kind).toBe("spread");
    expect(third.copy).toBe("");
  });

  it("resolves alt through the shared chain: title first, then the stored image name, else the default", async () => {
    mockCloudMagicianPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/the-cloud-magician/[...pid]/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.posts[0].images[0].alt).toBe("first.png");
    expect(result.posts[1].images[0].alt).toBe("the second post");
    expect(result.posts[2].images[0].alt).toBe("untitled post");
  });

  it("passes the editor-enabled flag through and stays quiet without a session", async () => {
    mockCloudMagicianPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/the-cloud-magician/[...pid]/+page.server");

    const locked = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );
    expect(locked.editorEnabled).toBe(false);

    editorUnlocked = true;
    vi.resetModules();
    mockCloudMagicianPayload(populatedPayload);

    const unlocked = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );
    expect(unlocked.editorEnabled).toBe(true);
  });

  it("renders the empty bundled payload as an empty page, never a 500", async () => {
    mockCloudMagicianPayload({
      name: "the-cloud-magician",
      timestamp: 1796774400000,
      data: {
        data: [],
        meta: {
          pagination: { page: 1, pageSize: 25, pageCount: 0, total: 0 },
        },
      },
    });

    const { load } =
      await import("../../src/routes/the-cloud-magician/[...pid]/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.posts).toEqual([]);
  });
});
