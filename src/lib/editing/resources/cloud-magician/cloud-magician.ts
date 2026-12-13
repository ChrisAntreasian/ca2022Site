import { Schema } from "effect";

import { strapiBaseC, strapiMetaDataC } from "#lib/typing/strapi";
import { strapiImageDataC } from "#lib/typing/art";

import type { EditorDefinition } from "../../core/definitions";

export const cloudMagicianKindC = Schema.Union([
  Schema.Literal("single"),
  Schema.Literal("spread"),
  Schema.Literal("double"),
]);

export type CloudMagicianKind = Schema.Schema.Type<typeof cloudMagicianKindC>;

export const cloudMagicianSideC = Schema.Union([
  Schema.Literal("left"),
  Schema.Literal("right"),
]);

export type CloudMagicianSide = Schema.Schema.Type<typeof cloudMagicianSideC>;

export const cloudMagicianEntryC = Schema.Struct({
  id: Schema.Number,
  attributes: Schema.Struct({
    ...strapiBaseC.fields,
    title: Schema.optional(Schema.String),
    kind: cloudMagicianKindC,
    side: Schema.optional(cloudMagicianSideC),
    images: Schema.Array(
      Schema.Struct({
        image: strapiImageDataC,
      }),
    ),
    copy: Schema.optional(Schema.String),
    order: Schema.Number,
  }),
});

export const cloudMagicianDataC = Schema.Struct({
  ...strapiMetaDataC.fields,
  data: Schema.Array(cloudMagicianEntryC),
});

export type CloudMagicianData = Schema.Schema.Type<typeof cloudMagicianDataC>;

export type CloudMagicianFile = {
  name: string;
  timestamp: number;
  data: CloudMagicianData;
};

export const cloudMagicianFileC: Schema.Codec<CloudMagicianFile, unknown> =
  Schema.Struct({
    name: Schema.String,
    timestamp: Schema.Number,
    data: cloudMagicianDataC,
  });

export const cloudMagicianEditorImageC = Schema.Struct({
  imageId: Schema.NullOr(Schema.Number),
  url: Schema.NullOr(Schema.String),
  name: Schema.String,
});

export const cloudMagicianEditorEntryC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  kind: cloudMagicianKindC,
  side: Schema.NullOr(cloudMagicianSideC),
  sortOrder: Schema.Number,
  copy: Schema.String,
  images: Schema.Array(cloudMagicianEditorImageC),
});

export type CloudMagicianEditorImage = Schema.Schema.Type<
  typeof cloudMagicianEditorImageC
>;

export type CloudMagicianEditorEntry = Schema.Schema.Type<
  typeof cloudMagicianEditorEntryC
>;

export const cloudMagicianEditorValueC = Schema.Struct({
  entries: Schema.Array(cloudMagicianEditorEntryC),
});

export type CloudMagicianEditorValue = Schema.Schema.Type<
  typeof cloudMagicianEditorValueC
>;

export const cloudMagicianEditorDefinition = {
  key: "the-cloud-magician",
  label: "The Cloud Magician",
  schema: cloudMagicianEditorValueC,
  fields: [
    {
      name: "title",
      label: "Title",
      kind: "text",
      required: false,
    },
    {
      name: "kind",
      label: "Kind",
      kind: "select",
      required: true,
    },
    {
      name: "sortOrder",
      label: "Position",
      kind: "number",
      required: true,
    },
    {
      name: "copy",
      label: "Copy",
      kind: "markdown",
      required: false,
    },
    {
      name: "images",
      label: "Images",
      kind: "repeater",
      required: false,
    },
  ],
  createDefault: () => ({ entries: [] }),
} satisfies EditorDefinition<CloudMagicianEditorValue>;

export type UploadedImageAsset = {
  name: string;
  mime: string;
  size: number;
  url: string;
};

const defaultCloudMagicianTitle = "untitled post";

export const cloudMagicianSlotCount = (kind: CloudMagicianKind): number =>
  kind === "double" ? 2 : 1;

export const makeCloudMagicianSkeleton = (
  now = new Date(),
): CloudMagicianFile => ({
  name: "the-cloud-magician",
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

const toEditorImage = (
  image: CloudMagicianFile["data"]["data"][number]["attributes"]["images"][number],
): CloudMagicianEditorImage => ({
  imageId: image.image.data?.id ?? null,
  url: image.image.data?.attributes.url ?? null,
  name: image.image.data?.attributes.alternativeText ?? "",
});

export const toCloudMagicianEditorValue = (
  file: CloudMagicianFile,
): CloudMagicianEditorValue => ({
  entries: [...(file.data.data ?? [])]
    .sort((left, right) => left.attributes.order - right.attributes.order)
    .map((entry) => ({
      id: entry.id,
      title: entry.attributes.title ?? "",
      kind: entry.attributes.kind,
      side: entry.attributes.side ?? null,
      sortOrder: entry.attributes.order,
      copy: entry.attributes.copy ?? "",
      images: (entry.attributes.images ?? []).map(toEditorImage),
    })),
});

export const upsertCloudMagicianEditorValue = (
  file: CloudMagicianFile,
  value: CloudMagicianEditorValue,
  now = new Date(),
): CloudMagicianFile => {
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

        return { image: kept?.image ?? { data: null } };
      });

      const attributes: CloudMagicianFile["data"]["data"][number]["attributes"] =
        {
          ...existing.attributes,
          updatedAt: timestamp,
          title: entry.title,
          kind: entry.kind,
          images: nextImages,
          copy: entry.copy,
          order: entry.sortOrder,
          side: entry.kind === "single" ? (entry.side ?? "right") : undefined,
        };

      return { ...existing, attributes };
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

export const removeCloudMagicianEntry = (
  file: CloudMagicianFile,
  entryId: number,
  now = new Date(),
): CloudMagicianFile => {
  const value = toCloudMagicianEditorValue(file);

  return upsertCloudMagicianEditorValue(
    file,
    {
      entries: value.entries.filter((entry) => entry.id !== entryId),
    },
    now,
  );
};

export const addCloudMagicianEntry = (
  file: CloudMagicianFile,
  now = new Date(),
): CloudMagicianFile => {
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
            kind: "single",
            side: "right",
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

const nextCloudMagicianMediaId = (file: CloudMagicianFile) =>
  (file.data.data ?? []).reduce(
    (maxId, entry) =>
      (entry.attributes.images ?? []).reduce(
        (inner, image) => Math.max(inner, image.image.data?.id ?? 0),
        maxId,
      ),
    0,
  ) + 1;

export type CloudMagicianImageMarker = {
  imageId: number | null;
  url: string | null;
};

export const applyCloudMagicianImagePatch = (
  file: CloudMagicianFile,
  entryId: number,
  marker: CloudMagicianImageMarker,
  image: UploadedImageAsset,
  now = new Date(),
): CloudMagicianFile => {
  const timestamp = now.toISOString();
  const mediaId = nextCloudMagicianMediaId(file);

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

export const cloudMagicianImageAlt = (input: {
  imageAlt?: string | null;
  entryTitle?: string | null;
  imageName?: string | null;
}): string => {
  const alt = input.imageAlt?.trim();

  if (alt) {
    return alt;
  }

  const title = input.entryTitle?.trim();

  if (title) {
    return title;
  }

  const name = input.imageName?.trim();

  if (name) {
    return name;
  }

  return defaultCloudMagicianTitle;
};

export type CloudMagicianEntryErrors = {
  sortOrder: boolean;
  images: boolean;
};

export const cloudMagicianEntryFilledImages = (
  entry: CloudMagicianEditorEntry,
): number =>
  entry.images.filter(
    (image) => image.imageId !== null || (image.url ?? "") !== "",
  ).length;

export const validateCloudMagicianEntry = (
  entry: CloudMagicianEditorEntry,
): CloudMagicianEntryErrors => ({
  sortOrder: Number.isNaN(entry.sortOrder),
  images:
    cloudMagicianEntryFilledImages(entry) !==
    cloudMagicianSlotCount(entry.kind),
});

type CloudMagicianEntryItem = CloudMagicianFile["data"]["data"][number];

const cloudMagicianItemId = (item: CloudMagicianEntryItem): number => {
  const raw: unknown = item.id;
  const id = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;

  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;
};

const cloudMagicianEntries = (
  file: CloudMagicianFile,
): ReadonlyArray<CloudMagicianEntryItem> => file.data?.data ?? [];

const findCloudMagicianEntry = (
  file: CloudMagicianFile,
  entryId: number,
): CloudMagicianEntryItem | null =>
  cloudMagicianEntries(file).find(
    (item) => item.id === entryId || cloudMagicianItemId(item) === entryId,
  ) ?? null;

const toCloudMagicianRestoreEntry = (
  item: CloudMagicianEntryItem,
): CloudMagicianEditorEntry => ({
  id: cloudMagicianItemId(item),
  title: item.attributes.title ?? "",
  kind: item.attributes.kind,
  side: item.attributes.side ?? null,
  sortOrder: item.attributes.order,
  copy: item.attributes.copy ?? "",
  images: (item.attributes.images ?? []).map(toEditorImage),
});

export type RestoreCloudMagicianEntryInput = {
  snapshotFile: CloudMagicianFile;
  currentFile: CloudMagicianFile;
  entryId: number;
  now?: Date;
};

export const restoreCloudMagicianEntryFromSnapshot = ({
  snapshotFile,
  currentFile,
  entryId,
  now = new Date(),
}: RestoreCloudMagicianEntryInput): CloudMagicianFile => {
  const snapshotEntry = findCloudMagicianEntry(snapshotFile, entryId);

  if (!snapshotEntry) {
    throw new Error(
      `Version ${snapshotFile.timestamp} of ${snapshotFile.name} holds no Cloud Magician post ${entryId} to restore.`,
    );
  }

  if (cloudMagicianItemId(snapshotEntry) <= 0) {
    throw new Error(
      `Cannot restore Cloud Magician post ${entryId}: the saved copy carries no id this restore can trust.`,
    );
  }

  const current = toCloudMagicianEditorValue(currentFile);
  const holdsEntry = current.entries.some((entry) => entry.id === entryId);
  const restoredEntry = toCloudMagicianRestoreEntry(snapshotEntry);

  const merged = upsertCloudMagicianEditorValue(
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
  } satisfies CloudMagicianEntryItem;

  const heldById = new Map(
    cloudMagicianEntries(currentFile).map((item) => [item.id, item]),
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
