import { describe, expect, it } from "vitest";
import { Result, Schema } from "effect";

import {
  addCloudMagicianPrelimEntry,
  cloudMagicianPrelimImageAlt,
  cloudMagicianPrelimsFileC,
  defaultCloudMagicianPrelimAlt,
  makeCloudMagicianPrelimsSkeleton,
  removeCloudMagicianPrelimEntry,
  restoreCloudMagicianPrelimEntryFromSnapshot,
  toCloudMagicianPrelimsEditorValue,
  upsertCloudMagicianPrelimsEditorValue,
  type CloudMagicianPrelimsFile,
} from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";

const NOW = new Date("2026-12-08T12:00:00.000Z");

const imageEnvelope = (id: number, url: string, name = `${id}.png`) => ({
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
      ext: "png",
      hash: `hash-${id}`,
      mime: "image/png",
      name,
      size: 1024,
      width: 800,
      height: 600,
      path: null,
      formats: null,
    },
  },
});

const entry = (
  id: number,
  order: number,
  options: { description?: string; url?: string } = {},
) => ({
  id,
  attributes: {
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    publishedAt: "2026-05-01T00:00:00.000Z",
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    order,
    image: options.url ? imageEnvelope(id * 10, options.url) : { data: null },
  },
});

const file = (
  entries: ReturnType<typeof entry>[],
): CloudMagicianPrelimsFile => ({
  name: "cloud-magician-prelims",
  timestamp: 1796860800000,
  data: {
    data: entries,
    meta: {
      pagination: {
        page: 1,
        pageSize: 25,
        pageCount: entries.length > 0 ? 1 : 0,
        total: entries.length,
      },
    },
  },
});

const decodeFailure = (payload: unknown): string | null => {
  const result = Schema.decodeResult(cloudMagicianPrelimsFileC)(payload);

  if (Result.isSuccess(result)) {
    return null;
  }

  return String(result.failure.message).replace(/\s+/g, " ").trim();
};

describe("cloud magician prelims payloads", () => {
  it("decodes the bundled empty payload", () => {
    expect(decodeFailure(makeCloudMagicianPrelimsSkeleton(NOW))).toBeNull();
  });

  it("decodes a populated file, and reads description as optional", () => {
    const populated = file([
      entry(1, 1, { description: "the first sketch", url: "/uploads/one.png" }),
      entry(2, 2),
    ]);

    expect(decodeFailure(populated)).toBeNull();
  });
});

describe("cloud magician prelims editor value", () => {
  it("reads entries in position order, description defaulted, url or null", () => {
    const value = toCloudMagicianPrelimsEditorValue(
      file([
        entry(2, 2, { url: "/uploads/two.png" }),
        entry(1, 1, { description: "the first sketch" }),
      ]),
    );

    expect(value.entries.map((entry) => entry.id)).toEqual([1, 2]);
    expect(value.entries[0]).toMatchObject({
      description: "the first sketch",
      sortOrder: 1,
      imageUrl: null,
    });
    expect(value.entries[1]?.imageUrl).toBe("/uploads/two.png");
  });

  it("moves entries by position and keeps each entry's image envelope", () => {
    const source = file([
      entry(1, 1, { description: "first", url: "/uploads/one.png" }),
      entry(2, 2, { url: "/uploads/two.png" }),
    ]);
    const updated = upsertCloudMagicianPrelimsEditorValue(
      source,
      {
        entries: [
          { id: 1, description: "renamed", sortOrder: 7, imageUrl: null },
          { id: 2, description: "", sortOrder: 3, imageUrl: null },
        ],
      },
      NOW,
    );

    expect(updated.data.data.map((item) => item.attributes.order)).toEqual([
      3, 7,
    ]);
    expect(updated.data.data[1]?.attributes.description).toBe("renamed");
    // The save never carries the image itself, so both envelopes stand untouched.
    expect(updated.data.data[1]?.attributes.image).toEqual(
      source.data.data[0]?.attributes.image,
    );
    expect(updated.timestamp).toBe(NOW.getTime());
  });

  it("creates the next id and position, with an empty image slot", () => {
    const updated = addCloudMagicianPrelimEntry(
      file([entry(1, 1), entry(2, 4)]),
      NOW,
    );
    const created = updated.data.data[2];

    expect(created?.id).toBe(3);
    expect(created?.attributes.order).toBe(5);
    expect(created?.attributes.image.data).toBeNull();
    expect(created?.attributes.description).toBeUndefined();
  });

  it("removes one entry and leaves the rest exactly as they were", () => {
    const source = file([
      entry(1, 1, { url: "/uploads/one.png" }),
      entry(2, 2, { url: "/uploads/two.png" }),
    ]);
    const updated = removeCloudMagicianPrelimEntry(source, 1, NOW);

    expect(updated.data.data.map((item) => item.id)).toEqual([2]);
    expect(updated.data.data[0]?.attributes.image).toEqual(
      source.data.data[1]?.attributes.image,
    );
  });
});

describe("the prelims alt rule", () => {
  it("prefers the description, then the file's own name, then the default", () => {
    expect(
      cloudMagicianPrelimImageAlt({
        description: "a pencil sketch",
        imageName: "one.png",
      }),
    ).toBe("a pencil sketch");
    expect(
      cloudMagicianPrelimImageAlt({ description: "  ", imageName: "one.png" }),
    ).toBe("one.png");
    expect(
      cloudMagicianPrelimImageAlt({ description: null, imageName: null }),
    ).toBe(defaultCloudMagicianPrelimAlt);
  });
});

describe("restoring one saved prelim into the current draft", () => {
  it("replaces the restored entry with the version's own copy of it", () => {
    const snapshot = file([
      entry(1, 1, { description: "the old sketch", url: "/uploads/old.png" }),
      entry(2, 2),
    ]);
    const current = file([
      entry(1, 1, {
        description: "the edited sketch",
        url: "/uploads/new.png",
      }),
      entry(2, 2),
    ]);

    const restored = restoreCloudMagicianPrelimEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: current,
      entryId: 1,
      now: NOW,
    });
    const restoredItem = restored.data.data.find((item) => item.id === 1);

    expect(restoredItem?.attributes.description).toBe("the old sketch");
    expect(restoredItem?.attributes.image).toEqual(
      snapshot.data.data[0]?.attributes.image,
    );
  });

  it("brings back an entry the draft no longer has, in the position its own order puts it", () => {
    const snapshot = file([entry(1, 1), entry(2, 2)]);
    const current = file([entry(2, 2)]);

    const restored = restoreCloudMagicianPrelimEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: current,
      entryId: 1,
      now: NOW,
    });

    expect(restored.data.data.map((item) => item.id)).toEqual([1, 2]);
    expect(restored.data.meta.pagination.total).toBe(2);
  });

  it("leaves every other entry exactly as the current draft held it", () => {
    const snapshot = file([entry(1, 1, { description: "old" })]);
    const current = file([
      entry(1, 1, { description: "new" }),
      entry(2, 2, { description: "keep me" }),
    ]);

    const restored = restoreCloudMagicianPrelimEntryFromSnapshot({
      snapshotFile: snapshot,
      currentFile: current,
      entryId: 1,
      now: NOW,
    });

    expect(
      restored.data.data.find((item) => item.id === 2)?.attributes,
    ).toEqual(current.data.data[1]?.attributes);
  });

  it("says no, out loud, when that version never held the entry", () => {
    const snapshot = file([entry(2, 2)]);
    const current = file([entry(1, 1)]);

    expect(() =>
      restoreCloudMagicianPrelimEntryFromSnapshot({
        snapshotFile: snapshot,
        currentFile: current,
        entryId: 1,
        now: NOW,
      }),
    ).toThrow(/no prelim 1 to restore/);
  });
});
