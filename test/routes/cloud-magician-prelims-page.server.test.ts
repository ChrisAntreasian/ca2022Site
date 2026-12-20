import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";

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
});

const mockPrelimsPayload = (payload: unknown) => {
  vi.doMock(
    "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims.server",
    () => ({
      readPublicCloudMagicianPrelimsFile: async () => payload,
    }),
  );
};

const populatedPayload = {
  name: "cloud-magician-prelims",
  timestamp: 1,
  data: {
    data: [
      {
        id: 2,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          order: 2,
          ...imageSlot(20, "/uploads/two.png", "two.png"),
        },
      },
      {
        id: 1,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          description: "the opening page",
          order: 1,
          ...imageSlot(10, "/uploads/one.png", "one.png"),
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
    },
  },
};

describe("Cloud Magician prelims page server load", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("renders prelims in position order, and the alt rule prefers the description", async () => {
    mockPrelimsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/the-cloud-magician/prelims/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.categoryTitle).toBe("Cloud Magician Prelims");
    expect(result.prelims.map((prelim: { id: number }) => prelim.id)).toEqual([
      1, 2,
    ]);
    expect(result.prelims[0].alt).toBe("the opening page");
    expect(result.prelims[0].url).toBe("/uploads/one.png");
    expect(result.prelims[0].description).toBe("the opening page");
  });

  it("falls back to the file's own name when a prelim has no description", async () => {
    mockPrelimsPayload(populatedPayload);

    const { load } =
      await import("../../src/routes/the-cloud-magician/prelims/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.prelims[1].alt).toBe("two.png");
    expect(result.prelims[1].description).toBe("");
  });

  it("renders the empty bundled payload as an empty gallery, never a 500", async () => {
    mockPrelimsPayload({
      name: "cloud-magician-prelims",
      timestamp: 1796860800000,
      data: {
        data: [],
        meta: {
          pagination: { page: 1, pageSize: 25, pageCount: 0, total: 0 },
        },
      },
    });

    const { load } =
      await import("../../src/routes/the-cloud-magician/prelims/+page.server");
    const result = loadResult(
      await load({ cookies: fakeCookies(), params: {} } as never),
    );

    expect(result.prelims).toEqual([]);
  });
});
