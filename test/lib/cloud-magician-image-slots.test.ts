import { describe, expect, it } from "vitest";

import {
  applyCloudMagicianImagePatch,
  type CloudMagicianFile,
} from "#lib/editing/resources/cloud-magician/cloud-magician";

const iso = (day: number) => new Date(Date.UTC(2026, 4, day, 12)).toISOString();

const imageSlot = (id: number, url: string, name: string) => ({
  image: {
    data: {
      id,
      attributes: {
        createdAt: iso(1),
        updatedAt: iso(1),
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

const emptySlot = () => ({ image: { data: null } });

const populatedFile = (): CloudMagicianFile => ({
  name: "the-cloud-magician",
  timestamp: 1700000000000,
  data: {
    data: [
      {
        id: 1,
        attributes: {
          createdAt: iso(1),
          updatedAt: iso(1),
          publishedAt: iso(1),
          title: "the double post",
          kind: "double",
          order: 1,
          images: [
            imageSlot(10, "/uploads/finals-a.png", "finals-a.png"),
            emptySlot(),
          ],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 1 },
    },
  },
});

const asset = {
  name: "x.png",
  mime: "image/png",
  size: 2048,
  url: "/uploads/x.png",
};

const now = new Date(Date.UTC(2026, 5, 7, 12));

describe("cloud-magician image slot fills", () => {
  it("gives two threaded fills distinct media ids", () => {
    const first = applyCloudMagicianImagePatch(
      populatedFile(),
      1,
      { imageId: null, url: null },
      { ...asset, name: "one.png", url: "/uploads/one.png" },
      now,
    );
    const second = applyCloudMagicianImagePatch(
      first,
      1,
      { imageId: null, url: null },
      { ...asset, name: "two.png", url: "/uploads/two.png" },
      now,
    );
    const images = second.data.data.find((entry) => entry.id === 1)?.attributes
      .images;
    const filled = images?.slice(1);

    expect(filled).toHaveLength(2);
    expect(filled?.[0].image.data?.attributes.url).toBe("/uploads/one.png");
    expect(filled?.[1].image.data?.attributes.url).toBe("/uploads/two.png");
    expect(filled?.[0].image.data?.id).not.toBe(filled?.[1].image.data?.id);
  });
});
