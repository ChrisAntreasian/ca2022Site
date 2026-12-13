import { Schema } from "effect";

import { strapiBaseC, strapiMetaDataC } from "#lib/typing/strapi";
import { strapiImageDataC } from "#lib/typing/art";

import type { EditorDefinition } from "../../core/definitions";

export const legoMocsEntryC = Schema.Struct({
  id: Schema.Number,
  attributes: Schema.Struct({
    ...strapiBaseC.fields,
    title: Schema.optional(Schema.String),
    order: Schema.Number,
    // One creation, several iterations: every image carries its own date, and the description is optional.
    images: Schema.Array(
      Schema.Struct({
        image: strapiImageDataC,
        date: Schema.String,
        description: Schema.optional(Schema.String),
      }),
    ),
  }),
});

export const legoMocsDataC = Schema.Struct({
  ...strapiMetaDataC.fields,
  data: Schema.Array(legoMocsEntryC),
});

export type LegoMocsData = Schema.Schema.Type<typeof legoMocsDataC>;

export type LegoMocsFile = {
  name: string;
  timestamp: number;
  data: LegoMocsData;
};

export const legoMocsFileC: Schema.Codec<LegoMocsFile, unknown> = Schema.Struct(
  {
    name: Schema.String,
    timestamp: Schema.Number,
    data: legoMocsDataC,
  },
);

export const legoMocsEditorImageC = Schema.Struct({
  /** The media id the image currently points at, or null for a group the editor just added. */
  imageId: Schema.NullOr(Schema.Number),
  /** The url the image currently points at, kept so a save can match a group to its existing media. */
  url: Schema.NullOr(Schema.String),
  /** The original file name, the last link in the alt-text chain when nothing else names the image. */
  name: Schema.String,
  /** `YYYY-MM-DD`, the date the photo was taken - one date per image, not per entry. */
  date: Schema.String,
  /** Optional per-image description; also the first link in the alt-text chain. */
  description: Schema.String,
});

export const legoMocsEditorEntryC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  /** Sort position: lower numbers appear earlier on the page. */
  sortOrder: Schema.Number,
  images: Schema.Array(legoMocsEditorImageC),
});

export type LegoMocsEditorImage = Schema.Schema.Type<
  typeof legoMocsEditorImageC
>;

export type LegoMocsEditorEntry = Schema.Schema.Type<
  typeof legoMocsEditorEntryC
>;

export const legoMocsEditorValueC = Schema.Struct({
  entries: Schema.Array(legoMocsEditorEntryC),
});

export type LegoMocsEditorValue = Schema.Schema.Type<
  typeof legoMocsEditorValueC
>;

export const legoMocsEditorDefinition = {
  key: "lego-mocs",
  label: "Lego Mocs",
  schema: legoMocsEditorValueC,
  fields: [
    {
      name: "title",
      label: "Title",
      kind: "text",
      required: true,
    },
    {
      name: "sortOrder",
      label: "Position",
      kind: "number",
      required: true,
    },
    {
      name: "images",
      label: "Images",
      kind: "repeater",
      required: false,
    },
  ],
  createDefault: () => ({ entries: [] }),
} satisfies EditorDefinition<LegoMocsEditorValue>;

export type UploadedImageAsset = {
  name: string;
  mime: string;
  size: number;
  url: string;
};

const defaultLegoMocTitle = "untitled moc";

/** The empty-list fallback the key ships from day one: a legal file, no creations, never a 500. */
export const makeLegoMocsSkeleton = (now = new Date()): LegoMocsFile => ({
  name: "lego-mocs",
  timestamp: now.getTime(),
  data: {
    data: [],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 0, total: 0 },
    },
  },
});

const sanitizeMediaHash = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "asset";

const readFileExt = (name: string) => {
  const index = name.lastIndexOf(".");

  return index >= 0 ? name.slice(index).toLowerCase() : "";
};

const toKilobytes = (sizeInBytes: number) =>
  Math.round((sizeInBytes / 1024) * 100) / 100;

const toImageBase = (prefix: string, asset: UploadedImageAsset) => {
  const ext = readFileExt(asset.name) || ".bin";
  const hash = `${prefix}_${sanitizeMediaHash(asset.name)}`;

  return {
    name: `${prefix}_${asset.name}`,
    hash,
    ext,
    mime: asset.mime || "application/octet-stream",
    path: null,
    width: 0,
    height: 0,
    size: toKilobytes(asset.size),
    url: asset.url,
  };
};

export const toStrapiImageAttributes = (
  asset: UploadedImageAsset,
  timestamp: string,
) => {
  const fallbackName = asset.name || "upload";

  return {
    name: fallbackName,
    createdAt: timestamp,
    updatedAt: timestamp,
    alternativeText: fallbackName,
    caption: fallbackName,
    provider: "local",
    provider_metadata: null,
    previewUrl: null,
    url: asset.url,
    formats: {
      small: toImageBase("small", asset),
      thumbnail: toImageBase("thumbnail", asset),
    },
  };
};

export const toLegoMocsEditorValue = (
  file: LegoMocsFile,
): LegoMocsEditorValue => ({
  entries: [...(file.data.data ?? [])]
    .sort((left, right) => left.attributes.order - right.attributes.order)
    .map((entry) => ({
      id: entry.id,
      title: entry.attributes.title ?? defaultLegoMocTitle,
      sortOrder: entry.attributes.order,
      images: (entry.attributes.images ?? []).map((image) => ({
        imageId: image.image.data?.id ?? null,
        url: image.image.data?.attributes.url ?? null,
        name: image.image.data?.attributes.alternativeText ?? "",
        date: image.date,
        description: image.description ?? "",
      })),
    })),
});

export const upsertLegoMocsEditorValue = (
  file: LegoMocsFile,
  value: LegoMocsEditorValue,
  now = new Date(),
): LegoMocsFile => {
  const timestamp = now.toISOString();
  const existingById = new Map(
    file.data.data.map((entry) => [entry.id, entry]),
  );

  const nextData = [...value.entries]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((entry) => {
      const existing = existingById.get(entry.id);

      if (!existing) {
        return null;
      }

      const existingImages = existing.attributes.images ?? [];
      const nextImages = entry.images.map((image) => {
        // A group keeps the media it already points at, matched by media id first and url second; a group
        // the editor just added points at nothing yet and lands as an empty slot the upload fills after.
        const kept =
          (image.imageId !== null
            ? existingImages.find(
                (slot) => slot.image.data?.id === image.imageId,
              )
            : undefined) ??
          (image.url
            ? existingImages.find(
                (slot) => slot.image.data?.attributes.url === image.url,
              )
            : undefined);

        return {
          image: kept?.image ?? { data: null },
          date: image.date,
          ...(image.description ? { description: image.description } : {}),
        };
      });

      return {
        ...existing,
        attributes: {
          ...existing.attributes,
          updatedAt: timestamp,
          title: entry.title,
          order: entry.sortOrder,
          images: nextImages,
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  return {
    ...file,
    timestamp: now.getTime(),
    data: {
      ...file.data,
      data: nextData,
      meta: {
        ...file.data.meta,
        pagination: {
          ...file.data.meta.pagination,
          pageCount: nextData.length > 0 ? 1 : 0,
          total: nextData.length,
        },
      },
    },
  };
};

export const removeLegoMocEntry = (
  file: LegoMocsFile,
  entryId: number,
  now = new Date(),
): LegoMocsFile => {
  const value = toLegoMocsEditorValue(file);

  return upsertLegoMocsEditorValue(
    file,
    {
      entries: value.entries.filter((entry) => entry.id !== entryId),
    },
    now,
  );
};

/** Adds one empty creation: the id and the position are the next free numbers, and the images come later. */
export const addLegoMocEntry = (
  file: LegoMocsFile,
  now = new Date(),
): LegoMocsFile => {
  const timestamp = now.toISOString();
  const entries = file.data.data ?? [];
  const nextId =
    entries.reduce((maxId, entry) => Math.max(maxId, entry.id), 0) + 1;
  const nextOrder =
    entries.reduce(
      (maxOrder, entry) => Math.max(maxOrder, entry.attributes.order),
      0,
    ) + 1;

  return {
    ...file,
    timestamp: now.getTime(),
    data: {
      ...file.data,
      data: [
        ...entries,
        {
          id: nextId,
          attributes: {
            createdAt: timestamp,
            updatedAt: timestamp,
            publishedAt: timestamp,
            title: defaultLegoMocTitle,
            order: nextOrder,
            images: [],
          },
        },
      ],
      meta: {
        ...file.data.meta,
        pagination: {
          ...file.data.meta.pagination,
          pageCount: entries.length + 1 > 0 ? 1 : 0,
          total: entries.length + 1,
        },
      },
    },
  };
};

const nextLegoMocsMediaId = (file: LegoMocsFile) =>
  (file.data.data ?? []).reduce(
    (maxId, entry) =>
      (entry.attributes.images ?? []).reduce(
        (inner, image) => Math.max(inner, image.image.data?.id ?? 0),
        maxId,
      ),
    0,
  ) + 1;

/** Which slot a group points at, so an upload lands on the image it replaces rather than on a guess. */
export type LegoMocsImageMarker = {
  imageId: number | null;
  url: string | null;
};

/** Puts one uploaded asset into the entry's image list, replacing the slot the marker names or filling the first empty one. */
export const applyLegoMocImagePatch = (
  file: LegoMocsFile,
  entryId: number,
  marker: LegoMocsImageMarker,
  image: UploadedImageAsset,
  now = new Date(),
): LegoMocsFile => {
  const timestamp = now.toISOString();
  const mediaId = nextLegoMocsMediaId(file);

  return {
    ...file,
    data: {
      ...file.data,
      data: (file.data.data ?? []).map((entry) => {
        if (entry.id !== entryId) {
          return entry;
        }

        const images = [...(entry.attributes.images ?? [])];
        let target = images.findIndex((slot) =>
          marker.imageId !== null && marker.imageId !== undefined
            ? slot.image.data?.id === marker.imageId
            : false,
        );

        if (target === -1 && marker.url) {
          target = images.findIndex(
            (slot) => slot.image.data?.attributes.url === marker.url,
          );
        }

        if (target === -1) {
          target = images.findIndex((slot) => slot.image.data === null);
        }

        const filled = {
          image: {
            data: {
              id: mediaId,
              attributes: toStrapiImageAttributes(image, timestamp),
            },
          },
          ...(() => {
            const existing = images[target];

            // The slot keeps the date and description the save just wrote; only the media changes.
            return existing
              ? { date: existing.date, description: existing.description }
              : { date: timestamp.slice(0, 10) };
          })(),
        };

        if (target === -1) {
          images.push(filled);
        } else {
          images[target] = filled;
        }

        return {
          ...entry,
          attributes: {
            ...entry.attributes,
            updatedAt: timestamp,
            images,
          },
        };
      }),
    },
    timestamp: now.getTime(),
  };
};

/** `mm/dd/yyyy` from a stored `YYYY-MM-DD` string, built from the parts so no timezone can shift the day. */
export const formatLegoMocDate = (value: string): string => {
  const exact = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());

  if (exact) {
    const [, year, month, day] = exact;

    return `${month}/${day}/${year}`;
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return value.trim();
  }

  const month = `${parsed.getMonth() + 1}`.padStart(2, "0");
  const day = `${parsed.getDate()}`.padStart(2, "0");

  return `${month}/${day}/${parsed.getFullYear()}`;
};

/**
 * The alt-text chain the design record names: the image's own description if it has one, else the
 * creation's title, else the file name - and never the empty string.
 */
export const legoMocImageAlt = (input: {
  imageDescription?: string | null;
  entryTitle?: string | null;
  imageName?: string | null;
}): string => {
  const description = input.imageDescription?.trim();

  if (description) {
    return description;
  }

  const title = input.entryTitle?.trim();

  if (title) {
    return title;
  }

  const name = input.imageName?.trim();

  if (name) {
    return name;
  }

  return defaultLegoMocTitle;
};

// Restoring one saved entry into the current draft: the upsert decides ids, ordering, stamps and
// pagination, but a restore is a merge of two files - the gaps below say what it misses.

type LegoMocsEntryItem = LegoMocsFile["data"]["data"][number];

const legoMocItemId = (item: LegoMocsEntryItem): number => {
  const raw: unknown = item.id;
  const id = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;

  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;
};

const legoMocEntries = (file: LegoMocsFile): ReadonlyArray<LegoMocsEntryItem> =>
  file.data?.data ?? [];

const findLegoMocEntry = (
  file: LegoMocsFile,
  entryId: number,
): LegoMocsEntryItem | null =>
  legoMocEntries(file).find(
    (item) => item.id === entryId || legoMocItemId(item) === entryId,
  ) ?? null;

const toLegoMocsRestoreEntry = (
  item: LegoMocsEntryItem,
): LegoMocsEditorEntry => ({
  id: legoMocItemId(item),
  title: item.attributes.title ?? defaultLegoMocTitle,
  sortOrder: item.attributes.order,
  images: (item.attributes.images ?? []).map((image) => ({
    imageId: image.image.data?.id ?? null,
    url: image.image.data?.attributes.url ?? null,
    name: image.image.data?.attributes.alternativeText ?? "",
    date: image.date,
    description: image.description ?? "",
  })),
});

export type RestoreLegoMocEntryInput = {
  snapshotFile: LegoMocsFile;
  currentFile: LegoMocsFile;
  entryId: number;
  now?: Date;
};

export const restoreLegoMocEntryFromSnapshot = ({
  snapshotFile,
  currentFile,
  entryId,
  now = new Date(),
}: RestoreLegoMocEntryInput): LegoMocsFile => {
  const snapshotEntry = findLegoMocEntry(snapshotFile, entryId);

  if (!snapshotEntry) {
    throw new Error(
      `Version ${snapshotFile.timestamp} of ${snapshotFile.name} holds no Lego Mocs entry ${entryId} to restore.`,
    );
  }

  if (legoMocItemId(snapshotEntry) <= 0) {
    throw new Error(
      `Cannot restore Lego Mocs entry ${entryId}: the saved copy carries no id this restore can trust.`,
    );
  }

  const current = toLegoMocsEditorValue(currentFile);
  const holdsEntry = current.entries.some((entry) => entry.id === entryId);
  const restoredEntry = toLegoMocsRestoreEntry(snapshotEntry);

  // Reuse the editor's upsert for what it can express: hand it the current list with the restored entry
  // substituted in place, or appended whole when the current draft never held it (a deleted entry put back).
  const merged = upsertLegoMocsEditorValue(
    currentFile,
    {
      ...current,
      entries: holdsEntry
        ? current.entries.map((entry) =>
            entry.id === entryId ? restoredEntry : entry,
          )
        : [...current.entries, restoredEntry],
    },
    now,
  );

  const restoredItem = {
    id: entryId,
    // A copy, so writing the version's own item into the draft's own array never touches the
    // version's file or the draft's item the version was copied out of.
    attributes: { ...snapshotEntry.attributes },
  } satisfies LegoMocsEntryItem;

  // The upsert's own entry list, with every entry but the restored one handed back as the draft's own: the
  // upsert drops entries the draft no longer holds, re-stamps `updatedAt`, and derives pagination from what it wrote.
  const heldById = new Map(
    legoMocEntries(currentFile).map((item) => [item.id, item]),
  );
  const entries = merged.data.data.map((item) =>
    item.id === entryId ? restoredItem : (heldById.get(item.id) ?? item),
  );

  if (!entries.some((item) => item.id === entryId)) {
    // The upsert writes the entry list in order, so an entry the upsert could not write lands where
    // its saved order puts it, which is where an ordinary save would have put the same entry.
    const restoredOrder = restoredItem.attributes?.order ?? 0;
    const before = entries.findIndex(
      (item) => (item.attributes?.order ?? 0) > restoredOrder,
    );

    if (before === -1) entries.push(restoredItem);
    else entries.splice(before, 0, restoredItem);
  }

  return {
    ...merged,
    data: {
      ...merged.data,
      data: entries,
      meta: {
        ...merged.data.meta,
        pagination: {
          ...merged.data.meta.pagination,
          pageCount: entries.length > 0 ? 1 : 0,
          total: entries.length,
        },
      },
    },
  };
};
