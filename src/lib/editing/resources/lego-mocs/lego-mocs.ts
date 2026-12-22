import { Schema } from "effect";

import { strapiBaseC, strapiMetaDataC } from "#lib/typing/strapi";
import { strapiImageDataC } from "#lib/typing/art";

import type { UploadedImageAsset } from "../../core/media.server";
import {
  findImagePatchTarget,
  resolveImageAlt,
  strapiEntryId,
  toStrapiImageAttributes as toSharedStrapiImageAttributes,
} from "../../core/media";
import type { EditorDefinition } from "../../core/definitions";

export type { UploadedImageAsset };

export const legoMocsEntryC = Schema.Struct({
  id: Schema.Number,
  attributes: Schema.Struct({
    ...strapiBaseC.fields,
    title: Schema.optional(Schema.String),
    order: Schema.Number,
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
  imageId: Schema.NullOr(Schema.Number),
  url: Schema.NullOr(Schema.String),
  name: Schema.String,
  date: Schema.String,
  description: Schema.String,
});

export const legoMocsEditorEntryC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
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

const defaultLegoMocTitle = "untitled moc";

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

const toStrapiImageAttributes = (
  asset: UploadedImageAsset,
  timestamp: string,
) => ({
  name: asset.name || "upload",
  ...toSharedStrapiImageAttributes(asset, timestamp),
});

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
          pageCount: 1,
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

export type LegoMocsImageMarker = {
  imageId: number | null;
  url: string | null;
};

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
        const target = findImagePatchTarget(images, marker);

        const filled = {
          image: {
            data: {
              id: mediaId,
              attributes: toStrapiImageAttributes(image, timestamp),
            },
          },
          ...(() => {
            const existing = images[target];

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

export type LegoMocsImageGalleryPatch = {
  removeImageIds?: ReadonlyArray<number>;
  images?: ReadonlyArray<UploadedImageAsset>;
  descriptionsById?: ReadonlyArray<{ imageId: number; description: string }>;
  stagedDescriptions?: ReadonlyArray<string>;
};

export const applyLegoMocImageGalleryPatch = (
  file: LegoMocsFile,
  entryId: number,
  patch: LegoMocsImageGalleryPatch,
  now = new Date(),
): LegoMocsFile => {
  const timestamp = now.toISOString();
  const removeIds = new Set(patch.removeImageIds ?? []);
  const descriptionById = new Map(
    (patch.descriptionsById ?? []).map((entry) => [
      entry.imageId,
      entry.description,
    ]),
  );
  let nextId = nextLegoMocsMediaId(file);

  return {
    ...file,
    data: {
      ...file.data,
      data: (file.data.data ?? []).map((entry) => {
        if (entry.id !== entryId) {
          return entry;
        }

        const kept = (entry.attributes.images ?? [])
          .filter(
            (image) =>
              image.image.data === null || !removeIds.has(image.image.data.id),
          )
          .map((image) => {
            const id = image.image.data?.id;
            const description =
              id === undefined ? undefined : descriptionById.get(id);

            if (description === undefined) {
              return image;
            }

            return {
              image: image.image,
              date: image.date,
              ...(description ? { description } : {}),
            };
          });
        const added = (patch.images ?? []).map((asset, index) => {
          const mediaId = nextId;
          nextId += 1;
          const stagedDescription = patch.stagedDescriptions?.[index];

          return {
            image: {
              data: {
                id: mediaId,
                attributes: toStrapiImageAttributes(asset, timestamp),
              },
            },
            date: timestamp.slice(0, 10),
            ...(stagedDescription ? { description: stagedDescription } : {}),
          };
        });

        return {
          ...entry,
          attributes: {
            ...entry.attributes,
            updatedAt: timestamp,
            images: [...kept, ...added],
          },
        };
      }),
    },
    timestamp: now.getTime(),
  };
};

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

export const legoMocImageAlt = (input: {
  imageDescription?: string | null;
  entryTitle?: string | null;
  imageName?: string | null;
}): string =>
  resolveImageAlt(
    [input.imageDescription, input.entryTitle, input.imageName],
    defaultLegoMocTitle,
  );

type LegoMocsEntryItem = LegoMocsFile["data"]["data"][number];

const legoMocItemId = (item: LegoMocsEntryItem): number =>
  strapiEntryId(item.id);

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
    attributes: { ...snapshotEntry.attributes },
  } satisfies LegoMocsEntryItem;

  const heldById = new Map(
    legoMocEntries(currentFile).map((item) => [item.id, item]),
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
