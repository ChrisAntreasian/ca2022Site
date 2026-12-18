import { Schema } from "effect";

import { strapiBaseC, strapiMetaDataC } from "#lib/typing/strapi";
import { strapiImageDataC } from "#lib/typing/art";

import {
  resolveImageAlt,
  strapiEntryId,
  toStrapiImageAttributes,
} from "../../core/media";
import type { UploadedImageAsset } from "../../core/media.server";
import type { EditorDefinition } from "../../core/definitions";

export type { UploadedImageAsset };

// The prelims are the least-metadata key in the repo: one image, an optional description and a
// position - the souljuicer entry schema minus title, created date and medium.
export const cloudMagicianPrelimEntryC = Schema.Struct({
  id: Schema.Number,
  attributes: Schema.Struct({
    ...strapiBaseC.fields,
    description: Schema.optional(Schema.String),
    order: Schema.Number,
    image: strapiImageDataC,
  }),
});

export const cloudMagicianPrelimsDataC = Schema.Struct({
  ...strapiMetaDataC.fields,
  data: Schema.Array(cloudMagicianPrelimEntryC),
});

export type CloudMagicianPrelimsData = Schema.Schema.Type<
  typeof cloudMagicianPrelimsDataC
>;

export type CloudMagicianPrelimsFile = {
  name: string;
  timestamp: number;
  data: CloudMagicianPrelimsData;
};

export const cloudMagicianPrelimsFileC: Schema.Codec<
  CloudMagicianPrelimsFile,
  unknown
> = Schema.Struct({
  name: Schema.String,
  timestamp: Schema.Number,
  data: cloudMagicianPrelimsDataC,
});

export const cloudMagicianPrelimEditorEntryC = Schema.Struct({
  id: Schema.Number,
  description: Schema.String,
  sortOrder: Schema.Number,
  imageUrl: Schema.NullOr(Schema.String),
});

export type CloudMagicianPrelimEditorEntry = Schema.Schema.Type<
  typeof cloudMagicianPrelimEditorEntryC
>;

export const cloudMagicianPrelimsEditorValueC = Schema.Struct({
  entries: Schema.Array(cloudMagicianPrelimEditorEntryC),
});

export type CloudMagicianPrelimsEditorValue = Schema.Schema.Type<
  typeof cloudMagicianPrelimsEditorValueC
>;

export const cloudMagicianPrelimsEditorDefinition = {
  key: "cloud-magician-prelims",
  label: "Cloud Magician Prelims",
  schema: cloudMagicianPrelimsEditorValueC,
  fields: [
    {
      name: "description",
      label: "Description",
      kind: "text",
      required: false,
    },
    {
      name: "sortOrder",
      label: "Position",
      kind: "number",
      required: true,
    },
  ],
  createDefault: () => ({ entries: [] }),
} satisfies EditorDefinition<CloudMagicianPrelimsEditorValue>;

export const defaultCloudMagicianPrelimAlt = "cloud magician prelim";

export const makeCloudMagicianPrelimsSkeleton = (
  now = new Date(),
): CloudMagicianPrelimsFile => ({
  name: "cloud-magician-prelims",
  timestamp: now.getTime(),
  data: {
    data: [],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 0, total: 0 },
    },
  },
});

export const toCloudMagicianPrelimsEditorValue = (
  file: CloudMagicianPrelimsFile,
): CloudMagicianPrelimsEditorValue => ({
  entries: [...(file.data.data ?? [])]
    .sort((left, right) => left.attributes.order - right.attributes.order)
    .map((entry) => ({
      id: entry.id,
      description: entry.attributes.description ?? "",
      sortOrder: entry.attributes.order,
      imageUrl: entry.attributes.image.data?.attributes.url ?? null,
    })),
});

export const upsertCloudMagicianPrelimsEditorValue = (
  file: CloudMagicianPrelimsFile,
  value: CloudMagicianPrelimsEditorValue,
  now = new Date(),
): CloudMagicianPrelimsFile => {
  const timestamp = now.toISOString();
  const existingById = new Map(
    file.data.data.map((entry) => [entry.id, entry]),
  );

  // A save never carries the image itself - only its url, which the editor read out of the file - so the
  // upsert spreads the existing attributes and lets the image envelope stand, exactly as a souljuicer
  // save does. The image changes through `applyCloudMagicianPrelimImagePatch`, after the save.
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

export const removeCloudMagicianPrelimEntry = (
  file: CloudMagicianPrelimsFile,
  entryId: number,
  now = new Date(),
): CloudMagicianPrelimsFile => {
  const value = toCloudMagicianPrelimsEditorValue(file);

  return upsertCloudMagicianPrelimsEditorValue(
    file,
    {
      entries: value.entries.filter((entry) => entry.id !== entryId),
    },
    now,
  );
};

export const addCloudMagicianPrelimEntry = (
  file: CloudMagicianPrelimsFile,
  now = new Date(),
): CloudMagicianPrelimsFile => {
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
            order: nextOrder,
            image: { data: null },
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

const nextCloudMagicianPrelimsMediaId = (file: CloudMagicianPrelimsFile) =>
  (file.data.data ?? []).reduce(
    (maxId, entry) => Math.max(maxId, entry.attributes.image.data?.id ?? 0),
    0,
  ) + 1;

export const applyCloudMagicianPrelimImagePatch = (
  file: CloudMagicianPrelimsFile,
  entryId: number,
  image: UploadedImageAsset,
  now = new Date(),
): CloudMagicianPrelimsFile => {
  const timestamp = now.toISOString();
  const mediaId = nextCloudMagicianPrelimsMediaId(file);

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

/** The alt rule this key carries: the description when there is one, else the file's own name. */
export const cloudMagicianPrelimImageAlt = (input: {
  description?: string | null;
  imageName?: string | null;
}): string =>
  resolveImageAlt(
    [input.description, input.imageName],
    defaultCloudMagicianPrelimAlt,
  );

// Restoring one saved prelim into the current draft: the upsert decides ids, ordering, stamps and
// pagination, but a restore is a merge of two files - the gaps below say what it misses.

type CloudMagicianPrelimEntryItem =
  CloudMagicianPrelimsFile["data"]["data"][number];

const cloudMagicianPrelimItemId = (
  item: CloudMagicianPrelimEntryItem,
): number => strapiEntryId(item.id);

const cloudMagicianPrelimEntries = (
  file: CloudMagicianPrelimsFile,
): ReadonlyArray<CloudMagicianPrelimEntryItem> => file.data?.data ?? [];

const findCloudMagicianPrelimEntry = (
  file: CloudMagicianPrelimsFile,
  entryId: number,
): CloudMagicianPrelimEntryItem | null =>
  cloudMagicianPrelimEntries(file).find(
    (item) =>
      item.id === entryId || cloudMagicianPrelimItemId(item) === entryId,
  ) ?? null;

const toCloudMagicianPrelimRestoreEntry = (
  item: CloudMagicianPrelimEntryItem,
): CloudMagicianPrelimEditorEntry => ({
  id: cloudMagicianPrelimItemId(item),
  description: item.attributes.description ?? "",
  sortOrder: item.attributes.order,
  imageUrl: item.attributes.image?.data?.attributes?.url ?? null,
});

export type RestoreCloudMagicianPrelimEntryInput = {
  snapshotFile: CloudMagicianPrelimsFile;
  currentFile: CloudMagicianPrelimsFile;
  entryId: number;
  now?: Date;
};

export const restoreCloudMagicianPrelimEntryFromSnapshot = ({
  snapshotFile,
  currentFile,
  entryId,
  now = new Date(),
}: RestoreCloudMagicianPrelimEntryInput): CloudMagicianPrelimsFile => {
  const snapshotEntry = findCloudMagicianPrelimEntry(snapshotFile, entryId);

  if (!snapshotEntry) {
    throw new Error(
      `Version ${snapshotFile.timestamp} of ${snapshotFile.name} holds no prelim ${entryId} to restore.`,
    );
  }

  if (cloudMagicianPrelimItemId(snapshotEntry) <= 0) {
    throw new Error(
      `Cannot restore prelim ${entryId}: the saved copy carries no id this restore can trust.`,
    );
  }

  const current = toCloudMagicianPrelimsEditorValue(currentFile);
  const holdsEntry = current.entries.some((entry) => entry.id === entryId);
  const restoredEntry = toCloudMagicianPrelimRestoreEntry(snapshotEntry);

  const merged = upsertCloudMagicianPrelimsEditorValue(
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
  } satisfies CloudMagicianPrelimEntryItem;

  const heldById = new Map(
    cloudMagicianPrelimEntries(currentFile).map((item) => [item.id, item]),
  );
  const entries = merged.data.data.map((item) =>
    item.id === entryId ? restoredItem : (heldById.get(item.id) ?? item),
  );

  if (!entries.some((item) => item.id === entryId)) {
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
