import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";

const mockLegoMocsPayload = (payload: unknown) => {
  vi.doMock("#lib/editing/resources/lego-mocs/lego-mocs.server", () => ({
    readPublicLegoMocsFile: async () => payload,
  }));
};

const imageSlot = (id: number, url: string, name: string) => ({
  image: {
    data: {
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
  date: "2026-05-01",
});

const populatedPayload = {
  name: "lego-mocs",
  timestamp: 1,
  data: {
    data: [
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
      {
        id: 1,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "the first build",
          order: 1,
          images: [
            {
              ...imageSlot(10, "/uploads/clone.png", "clone.png"),
              description: "the iteration after",
            },
          ],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
    },
  },
};

describe("Lego Mocs page server load", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("renders creations in sort order, with mm/dd/yyyy dates and the alt rule", async () => {
    mockLegoMocsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/lego-mocs/[...id]/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.categoryTitle).toBe("Lego Mocs");
    expect(result.creations.map((moc: { id: number }) => moc.id)).toEqual([
      1, 2,
    ]);
    expect(result.creation.id).toBe(1);

    const firstImage = result.creations[0].images[0];

    expect(firstImage.dateLabel).toBe("05/01/2026");
    // The description outranks the title, which outranks the file name.
    expect(firstImage.alt).toBe("the iteration after");
    expect(result.creations[1].images[0].alt).toBe("the second build");
  });

  it("renders the empty bundled payload as an empty gallery, never a 500", async () => {
    mockLegoMocsPayload({
      name: "lego-mocs",
      timestamp: 1796688000000,
      data: {
        data: [],
        meta: {
          pagination: { page: 1, pageSize: 25, pageCount: 0, total: 0 },
        },
      },
    });

    const { load } =
      await import("../../src/routes/lego-mocs/[...id]/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.creations).toEqual([]);
    expect(result.creation).toBeNull();
  });

  it("404s a param that names no creation", async () => {
    mockLegoMocsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/lego-mocs/[...id]/+page.server");

    await expect(
      load({ cookies: fakeCookies(), params: { id: "99" } } as never),
    ).rejects.toMatchObject({ status: 404 });
  });
});
