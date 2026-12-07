import { Schema } from "effect";

import { strapiBaseC, strapiMetaDataC } from "#lib/typing/strapi";
import { strapiImageDataC } from "#lib/typing/art";

import type { EditorDefinition } from "../../core/definitions";

export const souljuicerEntryC = Schema.Struct({
  id: Schema.Number,
  attributes: Schema.Struct({
    ...strapiBaseC.fields,
    title: Schema.optional(Schema.String),
    createdDate: Schema.optional(Schema.String),
    medium: Schema.optional(Schema.String),
    order: Schema.Number,
    description: Schema.String,
    image: strapiImageDataC,
  }),
});

export const souljuicerDataC = Schema.Struct({
  ...strapiMetaDataC.fields,
  data: Schema.Array(souljuicerEntryC),
});

export type SouljuicerData = Schema.Schema.Type<typeof souljuicerDataC>;

export type SouljuicerFile = {
  name: string;
  timestamp: number;
  data: SouljuicerData;
};

export const souljuicerFileC: Schema.Codec<SouljuicerFile, unknown> =
  Schema.Struct({
    name: Schema.String,
    timestamp: Schema.Number,
    data: souljuicerDataC,
  });

export const souljuicerEditorEntryC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  createdDate: Schema.String,
  medium: Schema.String,
  description: Schema.String,
  sortOrder: Schema.Number,
  imageUrl: Schema.NullOr(Schema.String),
});

export type SouljuicerEditorEntry = Schema.Schema.Type<
  typeof souljuicerEditorEntryC
>;

export const souljuicerEditorValueC = Schema.Struct({
  entries: Schema.Array(souljuicerEditorEntryC),
});

export type SouljuicerEditorValue = Schema.Schema.Type<
  typeof souljuicerEditorValueC
>;

export const souljuicerEditorDefinition = {
  key: "the-souljuicer",
  label: "The SoulJuicer",
  schema: souljuicerEditorValueC,
  fields: [
    {
      name: "title",
      label: "Title",
      kind: "text",
      required: true,
    },
    {
      name: "createdDate",
      label: "Created Date",
      kind: "text",
      required: true,
    },
    {
      name: "medium",
      label: "Medium",
      kind: "text",
      required: true,
    },
    {
      name: "description",
      label: "Description",
      kind: "markdown",
      required: true,
    },
    {
      name: "sortOrder",
      label: "Sort Order",
      kind: "number",
      required: true,
    },
  ],
  createDefault: () => ({ entries: [] }),
} satisfies EditorDefinition<SouljuicerEditorValue>;

export type UploadedImageAsset = {
  name: string;
  mime: string;
  size: number;
  url: string;
};

const defaultSouljuicerTitle = "the SoulJuicer";
const defaultSouljuicerMedium = "pencil";

const getSouljuicerCreatedDate = (entry: {
  createdDate?: string | undefined;
  createdAt: string;
}) => entry.createdDate ?? entry.createdAt;

export const toSouljuicerEditorValue = (
  file: SouljuicerFile,
): SouljuicerEditorValue => ({
  entries: [...(file.data.data ?? [])]
    .sort((left, right) => left.attributes.order - right.attributes.order)
    .map((entry) => ({
      id: entry.id,
      title: entry.attributes.title ?? defaultSouljuicerTitle,
      createdDate: getSouljuicerCreatedDate(entry.attributes),
      medium: entry.attributes.medium ?? defaultSouljuicerMedium,
      description: entry.attributes.description,
      sortOrder: entry.attributes.order,
      imageUrl: entry.attributes.image.data?.attributes.url ?? null,
    })),
});

export const upsertSouljuicerEditorValue = (
  file: SouljuicerFile,
  value: SouljuicerEditorValue,
  now = new Date(),
): SouljuicerFile => {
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

      return {
        ...existing,
        attributes: {
          ...existing.attributes,
          updatedAt: timestamp,
          title: entry.title,
          createdDate: entry.createdDate,
          medium: entry.medium,
          description: entry.description,
          order: entry.sortOrder,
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

export const removeSouljuicerEntry = (
  file: SouljuicerFile,
  entryId: number,
  now = new Date(),
): SouljuicerFile => {
  const value = toSouljuicerEditorValue(file);

  return upsertSouljuicerEditorValue(
    file,
    {
      entries: value.entries.filter((entry) => entry.id !== entryId),
    },
    now,
  );
};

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

const toStrapiImageAttributes = (
  asset: UploadedImageAsset,
  timestamp: string,
) => {
  const fallbackName = asset.name || "upload";

  return {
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

const nextSouljuicerMediaId = (file: SouljuicerFile) =>
  (file.data.data ?? []).reduce(
    (maxId, entry) => Math.max(maxId, entry.attributes.image.data?.id ?? 0),
    0,
  ) + 1;

export const applySouljuicerImagePatch = (
  file: SouljuicerFile,
  entryId: number,
  image: UploadedImageAsset,
  now = new Date(),
): SouljuicerFile => {
  const timestamp = now.toISOString();
  const mediaId = nextSouljuicerMediaId(file);

  return {
    ...file,
    data: {
      ...file.data,
      data: (file.data.data ?? []).map((entry) =>
        entry.id !== entryId
          ? entry
          : {
              ...entry,
              attributes: {
                ...entry.attributes,
                updatedAt: timestamp,
                image: {
                  data: {
                    id: mediaId,
                    attributes: toStrapiImageAttributes(image, timestamp),
                  },
                },
              },
            },
      ),
    },
    timestamp: now.getTime(),
  };
};

// Restoring one saved entry into the current draft: the upsert decides ids, ordering, stamps and
// pagination, but a restore is a merge of two files - the gaps below say what it misses.

// One item of a version's `data` array - the only shape a restore can carry: the editor's own
// fields carry no image beyond a url, no timestamps, and no empty side of the two optional fields.
type SouljuicerEntryItem = SouljuicerFile["data"]["data"][number];

const souljuicerItemId = (item: SouljuicerEntryItem): number => {
  const raw: unknown = item.id;
  const id = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;

  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;
};

const souljuicerEntries = (
  file: SouljuicerFile,
): ReadonlyArray<SouljuicerEntryItem> => file.data?.data ?? [];

const findSouljuicerEntry = (
  file: SouljuicerFile,
  entryId: number,
): SouljuicerEntryItem | null =>
  souljuicerEntries(file).find(
    (item) => item.id === entryId || souljuicerItemId(item) === entryId,
  ) ?? null;

const toSouljuicerRestoreEntry = (
  item: SouljuicerEntryItem,
): SouljuicerEditorEntry => ({
  id: souljuicerItemId(item),
  title: item.attributes.title ?? defaultSouljuicerTitle,
  createdDate: getSouljuicerCreatedDate(item.attributes),
  medium: item.attributes.medium ?? defaultSouljuicerMedium,
  description: item.attributes.description,
  sortOrder: item.attributes.order,
  imageUrl: item.attributes.image?.data?.attributes?.url ?? null,
});

export type RestoreSouljuicerEntryInput = {
  snapshotFile: SouljuicerFile;
  currentFile: SouljuicerFile;
  entryId: number;
  now?: Date;
};

export const restoreSouljuicerEntryFromSnapshot = ({
  snapshotFile,
  currentFile,
  entryId,
  now = new Date(),
}: RestoreSouljuicerEntryInput): SouljuicerFile => {
  const snapshotEntry = findSouljuicerEntry(snapshotFile, entryId);

  if (!snapshotEntry) {
    throw new Error(
      `Version ${snapshotFile.timestamp} of ${snapshotFile.name} holds no SoulJuicer entry ${entryId} to restore.`,
    );
  }

  if (souljuicerItemId(snapshotEntry) <= 0) {
    throw new Error(
      `Cannot restore SoulJuicer entry ${entryId}: the saved copy carries no id this restore can trust.`,
    );
  }

  const current = toSouljuicerEditorValue(currentFile);
  const holdsEntry = current.entries.some((entry) => entry.id === entryId);
  const restoredEntry = toSouljuicerRestoreEntry(snapshotEntry);

  // Reuse the editor's own upsert for whatever it can express. `value.entries` is the whole entry
  // list, so this hands it the current list with the restored entry substituted in place, or appended
  // whole when the current draft never held it, which is a deleted entry put back.
  const merged = upsertSouljuicerEditorValue(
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
  } satisfies SouljuicerEntryItem;

  // The upsert's own entry list, with every entry but the restored one handed back as the draft's
  // own item: the upsert drops entries the draft no longer holds, re-stamps `updatedAt` on every
  // entry it writes, and derives pagination from the list it managed to write.
  const heldById = new Map(
    souljuicerEntries(currentFile).map((item) => [item.id, item]),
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
