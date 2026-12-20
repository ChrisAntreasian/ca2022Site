import { describe, expect, it } from "vitest";
import { Result, Schema } from "effect";

import bundledLegoMocs from "#data/lego-mocs.json";

import {
  addLegoMocEntry,
  applyLegoMocImagePatch,
  formatLegoMocDate,
  legoMocImageAlt,
  legoMocsEditorValueC,
  legoMocsFileC,
  makeLegoMocsSkeleton,
  removeLegoMocEntry,
  restoreLegoMocEntryFromSnapshot,
  toLegoMocsEditorValue,
  upsertLegoMocsEditorValue,
  type LegoMocsFile,
} from "#lib/editing/resources/lego-mocs/lego-mocs";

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
  date: "2026-05-01",
});

const populatedFile = (): LegoMocsFile => ({
  name: "lego-mocs",
  timestamp: 1700000000000,
  data: {
    data: [
      {
        id: 2,
        attributes: {
          createdAt: iso(1),
          updatedAt: iso(1),
          publishedAt: iso(1),
          title: "the second build",
          order: 2,
          images: [imageSlot(20, "/uploads/falcon.png", "falcon.png")],
        },
      },
      {
        id: 1,
        attributes: {
          createdAt: iso(1),
          updatedAt: iso(1),
          publishedAt: iso(1),
          title: "the first build",
          order: 1,
          images: [
            imageSlot(10, "/uploads/clone.png", "clone.png"),
            {
              image: { data: null },
              date: "2026-05-09",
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
});

const decode = (payload: unknown) => {
  const result = Schema.decodeResult(legoMocsFileC)(payload);

  expect(Result.isSuccess(result)).toBe(true);

  return Result.isSuccess(result) ? result.success : null;
};

describe("lego-mocs schema", () => {
  it("decodes the empty bundled payload the key ships from day one", () => {
    const decoded = decode(bundledLegoMocs);

    expect(decoded?.data.data).toEqual([]);
    expect(decoded?.data.meta.pagination.total).toBe(0);
  });

  it("decodes a populated file: a title on the creation, a date on every image", () => {
    const decoded = decode(populatedFile());

    expect(decoded?.data.data).toHaveLength(2);

    const first = decoded?.data.data.find((entry) => entry.id === 1);

    expect(first?.attributes.title).toBe("the first build");
    expect(first?.attributes.images?.[0].date).toBe("2026-05-01");
    expect(first?.attributes.images?.[1].description).toBe(
      "the iteration after",
    );
  });

  it("refuses an entry whose image carries no date", () => {
    const broken = populatedFile();
    const entry = broken.data.data.find((item) => item.id === 1);
    delete (entry?.attributes.images?.[0] as { date?: string }).date;

    expect(Result.isFailure(Schema.decodeResult(legoMocsFileC)(broken))).toBe(
      true,
    );
  });

  it("round-trips the editor value schema", () => {
    const value = toLegoMocsEditorValue(populatedFile());

    expect(
      Result.isSuccess(Schema.decodeResult(legoMocsEditorValueC)(value)),
    ).toBe(true);
  });
});

describe("toLegoMocsEditorValue", () => {
  it("reads entries in sort order and flattens each image group", () => {
    const value = toLegoMocsEditorValue(populatedFile());

    expect(value.entries.map((entry) => entry.id)).toEqual([1, 2]);
    expect(value.entries[0]?.images.map((image) => image.imageId)).toEqual([
      10,
      null,
    ]);
    expect(value.entries[0]?.images[0]?.url).toBe("/uploads/clone.png");
    expect(value.entries[0]?.images[0]?.name).toBe("clone.png");
  });

  it("carries the empty skeleton into the editor as no entries", () => {
    expect(toLegoMocsEditorValue(makeLegoMocsSkeleton()).entries).toEqual([]);
  });
});

describe("upsertLegoMocsEditorValue", () => {
  const now = new Date("2026-06-01T00:00:00.000Z");

  it("edits the named entry, re-sorts by position, and keeps every other entry", () => {
    const file = populatedFile();
    const value = toLegoMocsEditorValue(file);
    const edited = value.entries.map((entry) =>
      entry.id === 2 ? { ...entry, title: "the renamed build" } : entry,
    );

    const updated = upsertLegoMocsEditorValue(file, { entries: edited }, now);

    expect(updated.data.data.map((entry) => entry.id)).toEqual([1, 2]);
    expect(
      updated.data.data.find((entry) => entry.id === 2)?.attributes.title,
    ).toBe("the renamed build");
    expect(updated.timestamp).toBe(now.getTime());
  });

  it("keeps the media a group already points at, by media id", () => {
    const file = populatedFile();
    const value = toLegoMocsEditorValue(file);
    const updated = upsertLegoMocsEditorValue(
      file,
      {
        entries: value.entries.map((entry) =>
          entry.id === 1
            ? {
                ...entry,
                images: [
                  {
                    imageId: 10,
                    url: "/uploads/clone.png",
                    name: "clone.png",
                    date: "2026-05-02",
                    description: "the new date",
                  },
                ],
              }
            : entry,
        ),
      },
      now,
    );

    const slot = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images?.[0];

    expect(slot?.image.data?.attributes.url).toBe("/uploads/clone.png");
    expect(slot?.date).toBe("2026-05-02");
    expect(slot?.description).toBe("the new date");
  });

  it("drops an entry the value no longer lists, and re-paginates the count", () => {
    const file = populatedFile();
    const value = toLegoMocsEditorValue(file);

    const updated = upsertLegoMocsEditorValue(
      file,
      { entries: value.entries.filter((entry) => entry.id === 1) },
      now,
    );

    expect(updated.data.data.map((entry) => entry.id)).toEqual([1]);
    expect(updated.data.meta.pagination.total).toBe(1);
  });
});

describe("addLegoMocEntry", () => {
  it("files the next id and position, with no images yet", () => {
    const updated = addLegoMocEntry(populatedFile());
    const newest = updated.data.data[updated.data.data.length - 1];

    expect(newest?.id).toBe(3);
    expect(newest?.attributes.order).toBe(3);
    expect(newest?.attributes.images).toEqual([]);
    expect(updated.data.meta.pagination.pageCount).toBe(1);
    expect(updated.data.meta.pagination.total).toBe(3);
  });

  it("starts at the first id and position when the list is empty", () => {
    const updated = addLegoMocEntry(makeLegoMocsSkeleton());

    expect(updated.data.data[0]?.id).toBe(1);
    expect(updated.data.data[0]?.attributes.order).toBe(1);
  });
});

describe("removeLegoMocEntry", () => {
  it("removes the named entry and leaves the rest in order", () => {
    const updated = removeLegoMocEntry(populatedFile(), 1);

    expect(updated.data.data.map((entry) => entry.id)).toEqual([2]);
    expect(updated.data.meta.pagination.total).toBe(1);
  });
});

describe("applyLegoMocImagePatch", () => {
  const now = new Date("2026-06-01T00:00:00.000Z");
  const asset = {
    name: "new-build.png",
    mime: "image/png",
    size: 2048,
    url: "/uploads/new-build.png",
  };

  it("replaces the media of the slot the marker names, keeping its date and description", () => {
    const updated = applyLegoMocImagePatch(
      populatedFile(),
      1,
      { imageId: 10, url: null },
      asset,
      now,
    );
    const slot = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images?.[0];

    expect(slot?.image.data?.attributes.url).toBe("/uploads/new-build.png");
    expect(slot?.image.data?.attributes.alternativeText).toBe("new-build.png");
    expect(slot?.date).toBe("2026-05-01");
    expect(slot?.image.data?.id).not.toBe(10);
  });

  it("falls back to the url when the marker's media id is gone", () => {
    const updated = applyLegoMocImagePatch(
      populatedFile(),
      2,
      { imageId: 999, url: "/uploads/falcon.png" },
      asset,
      now,
    );
    const slot = updated.data.data.find((entry) => entry.id === 2)?.attributes
      .images?.[0];

    expect(slot?.image.data?.attributes.url).toBe("/uploads/new-build.png");
    expect(updated.data.data).toHaveLength(2);
  });

  it("fills the first empty slot when the marker names none", () => {
    const updated = applyLegoMocImagePatch(
      populatedFile(),
      1,
      { imageId: null, url: null },
      asset,
      now,
    );
    const images = updated.data.data.find((entry) => entry.id === 1)?.attributes
      .images;

    expect(images).toHaveLength(2);
    expect(images?.[1].image.data?.attributes.url).toBe(
      "/uploads/new-build.png",
    );
    expect(images?.[1].date).toBe("2026-05-09");
  });

  it("appends when the entry has no empty slot", () => {
    const updated = applyLegoMocImagePatch(
      populatedFile(),
      2,
      { imageId: null, url: null },
      asset,
      now,
    );
    const images = updated.data.data.find((entry) => entry.id === 2)?.attributes
      .images;

    expect(images).toHaveLength(2);
    expect(images?.[1].image.data?.attributes.url).toBe(
      "/uploads/new-build.png",
    );
  });

  it("gives two threaded fills distinct media ids", () => {
    const first = applyLegoMocImagePatch(
      populatedFile(),
      1,
      { imageId: null, url: null },
      { ...asset, name: "one.png", url: "/uploads/one.png" },
      now,
    );
    const second = applyLegoMocImagePatch(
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

describe("restoreLegoMocEntryFromSnapshot", () => {
  const now = new Date("2026-06-02T00:00:00.000Z");

  it("puts the version's entry back over the current one, leaving the others", () => {
    const snapshot = populatedFile();
    const edited = upsertLegoMocsEditorValue(
      populatedFile(),
      {
        entries: toLegoMocsEditorValue(populatedFile()).entries.map((entry) =>
          entry.id === 1
            ? { ...entry, title: "the current draft's title" }
            : { ...entry, title: "the drifted title" },
        ),
      },
      now,
    );

    const restored = restoreLegoMocEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: edited,
      entryId: 2,
      now,
    });
    const entry2 = restored.data.data.find((item) => item.id === 2);

    expect(entry2).not.toBeNull();
    expect(entry2?.attributes.title).toBe("the second build");
    expect(
      restored.data.data.find((item) => item.id === 1)?.attributes.title,
    ).toBe("the current draft's title");
  });

  it("brings back an entry the current draft deleted", () => {
    const current = populatedFile();
    const snapshot = populatedFile();
    const deleted = removeLegoMocEntry(current, 2);

    const restored = restoreLegoMocEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: deleted,
      entryId: 2,
      now,
    });

    expect(restored.data.data.map((entry) => entry.id).sort()).toEqual([1, 2]);
    expect(restored.data.meta.pagination.total).toBe(2);
  });

  it("refuses a version that holds no such entry", () => {
    expect(() =>
      restoreLegoMocEntryFromSnapshot({
        snapshotFile: populatedFile(),
        currentFile: populatedFile(),
        entryId: 99,
        now,
      }),
    ).toThrow(/holds no Lego Mocs entry 99/);
  });
});

describe("formatLegoMocDate", () => {
  it("renders a stored date as mm/dd/yyyy", () => {
    expect(formatLegoMocDate("2026-05-01")).toBe("05/01/2026");
    expect(formatLegoMocDate("2026-05-01T23:59:59.000Z")).toBe("05/01/2026");
    expect(formatLegoMocDate("1999-12-31")).toBe("12/31/1999");
  });

  it("passes a value it cannot read straight through, rather than inventing a day", () => {
    expect(formatLegoMocDate("  ")).toBe("");
    expect(formatLegoMocDate("not a date")).toBe("not a date");
  });
});

describe("legoMocImageAlt", () => {
  it("follows description, then title, then file name, and never lands on empty", () => {
    expect(
      legoMocImageAlt({
        imageDescription: "a description",
        entryTitle: "a title",
        imageName: "a-name.png",
      }),
    ).toBe("a description");
    expect(legoMocImageAlt({ entryTitle: "a title", imageName: "a.png" })).toBe(
      "a title",
    );
    expect(legoMocImageAlt({ imageName: "a.png" })).toBe("a.png");
    expect(legoMocImageAlt({})).toBe("untitled moc");
    expect(legoMocImageAlt({ imageName: "   " })).toBe("untitled moc");
  });
});
