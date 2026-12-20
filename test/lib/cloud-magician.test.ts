import { describe, expect, it } from "vitest";
import { Result, Schema } from "effect";

import bundledTheCloudMagician from "#data/the-cloud-magician.json";

import {
  addCloudMagicianEntry,
  applyCloudMagicianImagePatch,
  cloudMagicianEditorValueC,
  cloudMagicianEntryFilledImages,
  cloudMagicianFileC,
  cloudMagicianImageAlt,
  cloudMagicianSlotCount,
  makeCloudMagicianSkeleton,
  removeCloudMagicianEntry,
  restoreCloudMagicianEntryFromSnapshot,
  toCloudMagicianEditorValue,
  upsertCloudMagicianEditorValue,
  validateCloudMagicianEntry,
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
        id: 3,
        attributes: {
          createdAt: iso(1),
          updatedAt: iso(1),
          publishedAt: iso(1),
          title: "the spread post",
          kind: "spread",
          order: 3,
          images: [imageSlot(30, "/uploads/spread.png", "spread.png")],
        },
      },
      {
        id: 2,
        attributes: {
          createdAt: iso(1),
          updatedAt: iso(1),
          publishedAt: iso(1),
          title: "the single post",
          kind: "single",
          side: "left",
          order: 2,
          copy: "copy beside the single image",
          images: [imageSlot(20, "/uploads/single.png", "single.png")],
        },
      },
      {
        id: 1,
        attributes: {
          createdAt: iso(1),
          updatedAt: iso(1),
          publishedAt: iso(1),
          kind: "double",
          order: 1,
          images: [
            imageSlot(10, "/uploads/finals-a.png", "finals-a.png"),
            imageSlot(11, "/uploads/finals-b.png", "finals-b.png"),
          ],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 3 },
    },
  },
});

const decode = (payload: unknown) => {
  const result = Schema.decodeResult(cloudMagicianFileC)(payload);

  expect(Result.isSuccess(result)).toBe(true);

  return Result.isSuccess(result) ? result.success : null;
};

describe("cloud-magician schema", () => {
  it("decodes the empty bundled payload the key ships from day one", () => {
    const decoded = decode(bundledTheCloudMagician);

    expect(decoded?.data.data).toEqual([]);
    expect(decoded?.data.meta.pagination.total).toBe(0);
  });

  it("decodes one post per kind: single with its side, spread, and double with two images", () => {
    const decoded = decode(populatedFile());
    const byId = new Map(decoded?.data.data.map((entry) => [entry.id, entry]));

    expect(byId.get(1)?.attributes.kind).toBe("double");
    expect(byId.get(1)?.attributes.images).toHaveLength(2);
    expect(byId.get(2)?.attributes.kind).toBe("single");
    expect(byId.get(2)?.attributes.side).toBe("left");
    expect(byId.get(2)?.attributes.copy).toBe("copy beside the single image");
    expect(byId.get(3)?.attributes.kind).toBe("spread");
  });

  it("refuses a post whose kind is none of the three", () => {
    const broken = populatedFile();
    const entry = broken.data.data.find((item) => item.id === 2);

    if (entry) {
      (entry.attributes as { kind?: unknown }).kind = "triptych";
    }

    expect(
      Result.isFailure(Schema.decodeResult(cloudMagicianFileC)(broken)),
    ).toBe(true);
  });

  it("round-trips the editor value schema", () => {
    const value = toCloudMagicianEditorValue(populatedFile());

    expect(
      Result.isSuccess(Schema.decodeResult(cloudMagicianEditorValueC)(value)),
    ).toBe(true);
  });
});

describe("toCloudMagicianEditorValue", () => {
  it("reads entries in sort order and carries kind, side, and copy per post", () => {
    const value = toCloudMagicianEditorValue(populatedFile());

    expect(value.entries.map((entry) => entry.id)).toEqual([1, 2, 3]);
    expect(value.entries[0]).toMatchObject({ kind: "double", side: null });
    expect(value.entries[0]?.images.map((image) => image.imageId)).toEqual([
      10, 11,
    ]);
    expect(value.entries[1]).toMatchObject({
      kind: "single",
      side: "left",
      copy: "copy beside the single image",
    });
  });

  it("carries the empty skeleton into the editor as no entries", () => {
    expect(
      toCloudMagicianEditorValue(makeCloudMagicianSkeleton()).entries,
    ).toEqual([]);
  });
});

describe("cloudMagicianSlotCount and validateCloudMagicianEntry", () => {
  it("counts one slot for single and spread, two for double", () => {
    expect(cloudMagicianSlotCount("single")).toBe(1);
    expect(cloudMagicianSlotCount("spread")).toBe(1);
    expect(cloudMagicianSlotCount("double")).toBe(2);
  });

  it("refuses a double that carries only one filled image", () => {
    const value = toCloudMagicianEditorValue(populatedFile());
    const double = value.entries.find((entry) => entry.kind === "double");

    expect(double).toBeDefined();

    const short = { ...double!, images: double!.images.slice(0, 1) };

    expect(cloudMagicianEntryFilledImages(short)).toBe(1);
    expect(validateCloudMagicianEntry(short)).toMatchObject({
      images: true,
      sortOrder: false,
    });
  });

  it("refuses a single that carries no filled image, and a two-image single", () => {
    const value = toCloudMagicianEditorValue(populatedFile());
    const single = value.entries.find((entry) => entry.kind === "single")!;

    expect(validateCloudMagicianEntry(single)).toMatchObject({
      images: false,
    });
    expect(
      validateCloudMagicianEntry({
        ...single,
        images: [
          { imageId: 20, url: "/uploads/single.png", name: "single.png" },
          { imageId: 21, url: "/uploads/extra.png", name: "extra.png" },
        ],
      }),
    ).toMatchObject({ images: true });
    expect(
      validateCloudMagicianEntry({
        ...single,
        images: [
          { imageId: 20, url: "/uploads/single.png", name: "single.png" },
          emptyEditorSlot(),
        ],
      }),
    ).toMatchObject({ images: false });
  });

  it("flags a non-numeric position", () => {
    const value = toCloudMagicianEditorValue(populatedFile());
    const spread = value.entries.find((entry) => entry.kind === "spread")!;

    expect(
      validateCloudMagicianEntry({ ...spread, sortOrder: Number.NaN }),
    ).toMatchObject({ sortOrder: true });
  });
});

const emptyEditorSlot = () => ({ imageId: null, url: null, name: "" });

describe("upsertCloudMagicianEditorValue", () => {
  const now = new Date("2026-06-01T00:00:00.000Z");

  it("edits the named post and keeps every other entry", () => {
    const file = populatedFile();
    const value = toCloudMagicianEditorValue(file);
    const edited = value.entries.map((entry) =>
      entry.id === 2 ? { ...entry, title: "the renamed single" } : entry,
    );

    const updated = upsertCloudMagicianEditorValue(
      file,
      { entries: edited },
      now,
    );
    const single = updated.data.data.find((entry) => entry.id === 2);

    expect(single?.attributes.title).toBe("the renamed single");
    expect(single?.attributes.side).toBe("left");
    expect(updated.timestamp).toBe(now.getTime());
  });

  it("drops the side when a single becomes a spread, and re-files it when it becomes a single again", () => {
    const file = populatedFile();
    const value = toCloudMagicianEditorValue(file);
    const asSpread = value.entries.map((entry) =>
      entry.id === 2 ? { ...entry, kind: "spread" as const } : entry,
    );

    const spread = upsertCloudMagicianEditorValue(
      file,
      { entries: asSpread },
      now,
    ).data.data.find((entry) => entry.id === 2);

    expect(spread?.attributes.kind).toBe("spread");
    expect(spread?.attributes.side).toBeUndefined();

    const backToSingle = upsertCloudMagicianEditorValue(
      populatedFile(),
      {
        entries: toCloudMagicianEditorValue(populatedFile()).entries.map(
          (entry) =>
            entry.id === 2
              ? { ...entry, kind: "single" as const, side: null }
              : entry,
        ),
      },
      now,
    ).data.data.find((entry) => entry.id === 2);

    expect(backToSingle?.attributes.side).toBe("right");
  });

  it("keeps the media a slot already points at, by media id", () => {
    const file = populatedFile();
    const value = toCloudMagicianEditorValue(file);
    const updated = upsertCloudMagicianEditorValue(
      file,
      {
        entries: value.entries.map((entry) =>
          entry.id === 1
            ? {
                ...entry,
                images: [
                  {
                    imageId: 11,
                    url: "/uploads/finals-b.png",
                    name: "finals-b.png",
                  },
                  {
                    imageId: 10,
                    url: "/uploads/finals-a.png",
                    name: "finals-a.png",
                  },
                ],
              }
            : entry,
        ),
      },
      now,
    );

    const images = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images;

    expect(images?.[0].image.data?.id).toBe(11);
    expect(images?.[1].image.data?.id).toBe(10);
  });

  it("drops an entry the value no longer lists, and re-paginates the count", () => {
    const file = populatedFile();
    const value = toCloudMagicianEditorValue(file);

    const updated = upsertCloudMagicianEditorValue(
      file,
      { entries: value.entries.filter((entry) => entry.id !== 1) },
      now,
    );

    expect(updated.data.data.map((entry) => entry.id)).toEqual([2, 3]);
    expect(updated.data.meta.pagination.total).toBe(2);
  });
});

describe("addCloudMagicianEntry", () => {
  it("files the next id and position as a single post with no images yet", () => {
    const updated = addCloudMagicianEntry(populatedFile());
    const newest = updated.data.data[updated.data.data.length - 1];

    expect(newest?.id).toBe(4);
    expect(newest?.attributes.order).toBe(4);
    expect(newest?.attributes.kind).toBe("single");
    expect(newest?.attributes.side).toBe("right");
    expect(newest?.attributes.images).toEqual([]);
    expect(updated.data.meta.pagination.pageCount).toBe(1);
    expect(updated.data.meta.pagination.total).toBe(4);
  });

  it("starts at the first id and position when the list is empty", () => {
    const updated = addCloudMagicianEntry(makeCloudMagicianSkeleton());

    expect(updated.data.data[0]?.id).toBe(1);
    expect(updated.data.data[0]?.attributes.order).toBe(1);
  });
});

describe("removeCloudMagicianEntry", () => {
  it("removes the named post and leaves the rest in order", () => {
    const updated = removeCloudMagicianEntry(populatedFile(), 2);

    expect(updated.data.data.map((entry) => entry.id)).toEqual([1, 3]);
    expect(updated.data.meta.pagination.total).toBe(2);
  });
});

describe("applyCloudMagicianImagePatch", () => {
  const now = new Date("2026-06-01T00:00:00.000Z");
  const asset = {
    name: "new-final.png",
    mime: "image/png",
    size: 2048,
    url: "/uploads/new-final.png",
  };

  it("replaces the media of the slot the marker names", () => {
    const updated = applyCloudMagicianImagePatch(
      populatedFile(),
      1,
      { imageId: 10, url: null },
      asset,
      now,
    );
    const slot = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images?.[0];

    expect(slot?.image.data?.attributes.url).toBe("/uploads/new-final.png");
    expect(slot?.image.data?.id).not.toBe(10);
  });

  it("falls back to the url when the marker's media id is gone", () => {
    const updated = applyCloudMagicianImagePatch(
      populatedFile(),
      3,
      { imageId: 999, url: "/uploads/spread.png" },
      asset,
      now,
    );
    const slot = updated.data.data.find((entry) => entry.id === 3)?.attributes
      .images?.[0];

    expect(slot?.image.data?.attributes.url).toBe("/uploads/new-final.png");
  });

  it("fills the first empty slot when the marker names none", () => {
    const source = populatedFile();
    const file: CloudMagicianFile = {
      ...source,
      data: {
        ...source.data,
        data: source.data.data.map((entry) =>
          entry.id === 1
            ? {
                ...entry,
                attributes: {
                  ...entry.attributes,
                  images: [entry.attributes.images[0]!, emptySlot()],
                },
              }
            : entry,
        ),
      },
    };

    const updated = applyCloudMagicianImagePatch(
      file,
      1,
      { imageId: null, url: null },
      asset,
      now,
    );
    const images = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images;

    expect(images).toHaveLength(2);
    expect(images?.[1].image.data?.attributes.url).toBe(
      "/uploads/new-final.png",
    );
  });

  it("appends when the entry has no empty slot", () => {
    const updated = applyCloudMagicianImagePatch(
      populatedFile(),
      1,
      { imageId: null, url: null },
      asset,
      now,
    );
    const images = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images;

    expect(images).toHaveLength(3);
    expect(images?.[2].image.data?.attributes.url).toBe(
      "/uploads/new-final.png",
    );
  });
});

describe("restoreCloudMagicianEntryFromSnapshot", () => {
  const now = new Date("2026-06-02T00:00:00.000Z");

  it("puts the version's post back over the current one, leaving the others", () => {
    const snapshot = populatedFile();
    const edited = upsertCloudMagicianEditorValue(
      populatedFile(),
      {
        entries: toCloudMagicianEditorValue(populatedFile()).entries.map(
          (entry) =>
            entry.id === 1
              ? { ...entry, title: "the current draft's title" }
              : { ...entry, title: "the drifted title" },
        ),
      },
      now,
    );

    const restored = restoreCloudMagicianEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: edited,
      entryId: 2,
      now,
    });
    const entry2 = restored.data.data.find((item) => item.id === 2);

    expect(entry2).not.toBeNull();
    expect(entry2?.attributes.title).toBe("the single post");
    expect(entry2?.attributes.side).toBe("left");
    expect(
      restored.data.data.find((item) => item.id === 1)?.attributes.title,
    ).toBe("the current draft's title");
  });

  it("brings back a post the current draft deleted", () => {
    const snapshot = populatedFile();
    const deleted = removeCloudMagicianEntry(populatedFile(), 2);

    const restored = restoreCloudMagicianEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: deleted,
      entryId: 2,
      now,
    });

    expect(restored.data.data.map((entry) => entry.id).sort()).toEqual([
      1, 2, 3,
    ]);
    expect(restored.data.meta.pagination.total).toBe(3);
  });

  it("refuses a version that holds no such post", () => {
    expect(() =>
      restoreCloudMagicianEntryFromSnapshot({
        snapshotFile: populatedFile(),
        currentFile: populatedFile(),
        entryId: 99,
        now,
      }),
    ).toThrow(/holds no Cloud Magician post 99/);
  });
});

describe("cloudMagicianImageAlt", () => {
  it("follows the image's alt, then the post title, then the file name", () => {
    expect(
      cloudMagicianImageAlt({
        imageAlt: "an alt",
        entryTitle: "a title",
        imageName: "a-name.png",
      }),
    ).toBe("an alt");
    expect(
      cloudMagicianImageAlt({ entryTitle: "a title", imageName: "a.png" }),
    ).toBe("a title");
    expect(cloudMagicianImageAlt({ imageName: "a.png" })).toBe("a.png");
    expect(cloudMagicianImageAlt({})).toBe("untitled post");
    expect(cloudMagicianImageAlt({ imageName: "   " })).toBe("untitled post");
  });
});
