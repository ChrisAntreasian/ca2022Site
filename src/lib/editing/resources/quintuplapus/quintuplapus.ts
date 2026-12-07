import { Schema } from "effect";

import { artCategoryC } from "#lib/typing/art";
import { strapiMetaDataC, withIdC } from "#lib/typing/strapi";

import type { EditorDefinition } from "../../core/definitions";

export const quintuplapusDataC = Schema.Struct({
  ...strapiMetaDataC.fields,
  data: Schema.Array(withIdC(artCategoryC)),
});

export type QuintuplapusData = Schema.Schema.Type<typeof quintuplapusDataC>;

export type QuintuplapusFile = {
  name: string;
  timestamp: number;
  data: QuintuplapusData;
};

export const quintuplapusFileC: Schema.Codec<QuintuplapusFile, unknown> =
  Schema.Struct({
    name: Schema.String,
    timestamp: Schema.Number,
    data: quintuplapusDataC,
  });

export const quintuplapusEditorEntryC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  description: Schema.String,
  createdDate: Schema.String,
  medium: Schema.String,
  sortOrder: Schema.Number,
  imageUrl: Schema.NullOr(Schema.String),
});

export type QuintuplapusEditorEntry = Schema.Schema.Type<
  typeof quintuplapusEditorEntryC
>;

export const quintuplapusEditorValueC = Schema.Struct({
  categoryId: Schema.Number,
  categoryTitle: Schema.String,
  entries: Schema.Array(quintuplapusEditorEntryC),
});

export type QuintuplapusEditorValue = Schema.Schema.Type<
  typeof quintuplapusEditorValueC
>;

export const quintuplapusEditorDefinition = {
  key: "the-quintuplapus",
  label: "The Quintuplapus",
  schema: quintuplapusEditorValueC,
  fields: [
    {
      name: "categoryTitle",
      label: "Category Title",
      kind: "text",
      required: true,
    },
    { name: "title", label: "Title", kind: "text", required: true },
    {
      name: "description",
      label: "Description",
      kind: "markdown",
      required: true,
    },
    {
      name: "createdDate",
      label: "Created Date",
      kind: "text",
      required: true,
    },
    { name: "medium", label: "Medium", kind: "text", required: true },
    { name: "sortOrder", label: "Sort Order", kind: "number", required: true },
  ],
  createDefault: () => ({
    categoryId: 0,
    categoryTitle: "",
    entries: [],
  }),
} satisfies EditorDefinition<QuintuplapusEditorValue>;

export type UploadedImageAsset = {
  name: string;
  mime: string;
  size: number;
  url: string;
};

export const toQuintuplapusEditorValue = (
  file: QuintuplapusFile,
): QuintuplapusEditorValue => {
  const category = file.data.data?.[0];
  const entries = category?.attributes.art_pieces?.data ?? [];
  const omitIds = (category?.attributes.omit?.data ?? []).map(
    (item) => item.id,
  );

  if (!category) {
    return quintuplapusEditorDefinition.createDefault();
  }

  return {
    categoryId: category.id,
    categoryTitle: category.attributes.title,
    entries: [...entries]
      .filter((entry) => !omitIds.includes(entry.id))
      .sort((left, right) => left.attributes.order - right.attributes.order)
      .map((entry) => ({
        id: entry.id,
        title: entry.attributes.title,
        description: entry.attributes.description,
        createdDate: entry.attributes.createdDate,
        medium: entry.attributes.medium,
        sortOrder: entry.attributes.order,
        imageUrl: entry.attributes.image.data?.attributes.url ?? null,
      })),
  };
};

export const upsertQuintuplapusEditorValue = (
  file: QuintuplapusFile,
  value: QuintuplapusEditorValue,
  now = new Date(),
): QuintuplapusFile => {
  const timestamp = now.toISOString();
  const category = file.data.data?.[0];
  const existingById = new Map(
    (category?.attributes.art_pieces?.data ?? []).map((entry) => [
      entry.id,
      entry,
    ]),
  );

  if (!category) {
    return file;
  }

  const nextEntries = [...value.entries]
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
          description: entry.description,
          createdDate: entry.createdDate,
          medium: entry.medium,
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
      data: [
        {
          ...category,
          attributes: {
            ...category.attributes,
            updatedAt: timestamp,
            title: value.categoryTitle,
            art_pieces: {
              data: nextEntries,
            },
          },
        },
      ],
    },
  };
};

export const removeQuintuplapusEntry = (
  file: QuintuplapusFile,
  entryId: number,
  now = new Date(),
): QuintuplapusFile => {
  const value = toQuintuplapusEditorValue(file);

  return upsertQuintuplapusEditorValue(
    file,
    {
      ...value,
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

const nextQuintuplapusMediaId = (file: QuintuplapusFile) => {
  const category = file.data.data?.[0];

  return (
    (category?.attributes.art_pieces?.data ?? []).reduce(
      (maxId, entry) => Math.max(maxId, entry.attributes.image.data?.id ?? 0),
      0,
    ) + 1
  );
};

export const applyQuintuplapusImagePatch = (
  file: QuintuplapusFile,
  entryId: number,
  image: UploadedImageAsset,
  now = new Date(),
): QuintuplapusFile => {
  const category = file.data.data?.[0];

  if (!category) {
    return file;
  }

  const timestamp = now.toISOString();
  const mediaId = nextQuintuplapusMediaId(file);

  return {
    ...file,
    data: {
      ...file.data,
      data: [
        {
          ...category,
          attributes: {
            ...category.attributes,
            art_pieces: {
              data: (category.attributes.art_pieces?.data ?? []).map((entry) =>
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
                            attributes: toStrapiImageAttributes(
                              image,
                              timestamp,
                            ),
                          },
                        },
                      },
                    },
              ),
            },
          },
        },
      ],
    },
    timestamp: now.getTime(),
  };
};

// Restoring one saved entry into the current draft: the upsert decides ids, ordering and stamps,
// but a restore is a merge of two files - the gaps below say what it could not express.

// One item of a version's `art_pieces` array: the shape a version held for one Quintuplapus entry,
// and the only shape a restore can carry. `QuintuplapusEditorEntry` is the same entry through the
// editor's own fields, and those fields carry no image beyond a url, and no timestamps at all.
type QuintuplapusCategoryItem = QuintuplapusFile["data"]["data"][number];

type QuintuplapusArtPieceItem = NonNullable<
  NonNullable<QuintuplapusCategoryItem["attributes"]["art_pieces"]>["data"]
>[number];

const quintuplapusItemId = (item: QuintuplapusArtPieceItem): number => {
  const raw: unknown = item.id;
  const id = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;

  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;
};

const quintuplapusArtPieces = (
  file: QuintuplapusFile,
): Array<QuintuplapusArtPieceItem> => {
  const data = file.data?.data?.[0]?.attributes?.art_pieces?.data;

  return Array.isArray(data) ? data : [];
};

const findQuintuplapusArtPiece = (
  file: QuintuplapusFile,
  entryId: number,
): QuintuplapusArtPieceItem | null =>
  quintuplapusArtPieces(file).find(
    (item) => item.id === entryId || quintuplapusItemId(item) === entryId,
  ) ?? null;

/** The entry as an editor value: the version's own title, date, medium and saved order. */
const toQuintuplapusRestoreEntry = (
  item: QuintuplapusArtPieceItem,
): QuintuplapusEditorEntry => ({
  id: quintuplapusItemId(item),
  title: item.attributes.title,
  description: item.attributes.description,
  createdDate: item.attributes.createdDate,
  medium: item.attributes.medium,
  sortOrder: item.attributes.order,
  imageUrl: item.attributes.image?.data?.attributes?.url ?? null,
});

export type RestoreQuintuplapusEntryInput = {
  snapshotFile: QuintuplapusFile;
  currentFile: QuintuplapusFile;
  entryId: number;
  now?: Date;
};

export const restoreQuintuplapusEntryFromSnapshot = ({
  snapshotFile,
  currentFile,
  entryId,
  now = new Date(),
}: RestoreQuintuplapusEntryInput): QuintuplapusFile => {
  const snapshotEntry = findQuintuplapusArtPiece(snapshotFile, entryId);

  if (!snapshotEntry) {
    throw new Error(
      `Version ${snapshotFile.timestamp} of ${snapshotFile.name} holds no Quintuplapus entry ${entryId} to restore.`,
    );
  }

  if (quintuplapusItemId(snapshotEntry) <= 0) {
    throw new Error(
      `Cannot restore Quintuplapus entry ${entryId}: the saved copy carries no id this restore can trust.`,
    );
  }

  const currentCategory = currentFile.data?.data?.[0];

  if (!currentCategory) {
    throw new Error(
      `The draft being restored into holds no Quintuplapus category to restore entry ${entryId} into.`,
    );
  }

  const current = toQuintuplapusEditorValue(currentFile);
  const holdsEntry = current.entries.some((entry) => entry.id === entryId);
  const restoredEntry = toQuintuplapusRestoreEntry(snapshotEntry);

  // Reuse the editor's own upsert for whatever it can express. `value.entries` is the whole entry
  // list, so this hands it the current list with the restored entry substituted in place, or
  // appended whole when the current draft never held it, which is a deleted entry put back.
  const merged = upsertQuintuplapusEditorValue(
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
  } satisfies QuintuplapusArtPieceItem;

  // The upsert's own `art_pieces` list, with every entry but the restored one handed back as the
  // draft's own item: the upsert drops entries the current draft no longer holds, and re-stamps
  // `updatedAt` on every entry it does write.
  const heldById = new Map(
    quintuplapusArtPieces(currentFile).map((item) => [item.id, item]),
  );
  const artPieces = (
    merged.data?.data?.[0]?.attributes?.art_pieces?.data ?? []
  ).map((item) =>
    item.id === entryId ? restoredItem : (heldById.get(item.id) ?? item),
  );

  if (!artPieces.some((item) => item.id === entryId)) {
    // The upsert writes the entry list in order, so an entry the upsert could not write lands where its
    // saved order puts it, which is where an ordinary save would have put the same entry.
    const restoredOrder = restoredItem.attributes?.order ?? 0;
    const before = artPieces.findIndex(
      (item) => (item.attributes?.order ?? 0) > restoredOrder,
    );

    if (before === -1) artPieces.push(restoredItem);
    else artPieces.splice(before, 0, restoredItem);
  }

  return {
    ...merged,
    data: {
      ...merged.data,
      data: [
        {
          ...currentCategory,
          attributes: {
            ...currentCategory.attributes,
            // The category's own attributes are handed back from the draft: the upsert re-stamped it
            // and re-wrote its title from the editor's projection, and a restore that left them
            // stamped and re-written would read as though the category itself had been edited.
            art_pieces: {
              ...currentCategory.attributes.art_pieces,
              data: artPieces,
            },
          },
        },
      ],
    },
  };
};
