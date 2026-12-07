import { Schema } from "effect";

import { strapiPoemC, type StrapiPoem } from "#lib/typing/poem";

import type { EditorDefinition } from "../../core/definitions";

export const poemEditorValueC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  bodyMarkdown: Schema.String,
  sortOrder: Schema.Number,
});

export type PoemEditorValue = Schema.Schema.Type<typeof poemEditorValueC>;

export type PoemsFile = {
  name: string;
  timestamp: number;
  data: StrapiPoem;
};

export const poemsFileC: Schema.Codec<PoemsFile, unknown> = Schema.Struct({
  name: Schema.String,
  timestamp: Schema.Number,
  data: strapiPoemC,
});

export const poemEditorDefinition = {
  key: "poems",
  label: "Poems",
  schema: poemEditorValueC,
  fields: [
    {
      name: "title",
      label: "Title",
      kind: "text",
      placeholder: "Poem title",
      required: true,
    },
    {
      name: "bodyMarkdown",
      label: "Body",
      kind: "markdown",
      placeholder: "Write the poem body in markdown",
      required: true,
    },
    {
      name: "sortOrder",
      label: "Sort Order",
      kind: "number",
      required: true,
    },
  ],
  createDefault: () => ({
    id: 0,
    title: "",
    bodyMarkdown: "",
    sortOrder: 10,
  }),
} satisfies EditorDefinition<PoemEditorValue>;

const readItems = (file: PoemsFile) => file.data.data ?? [];

export const toPoemEditorValues = (
  file: PoemsFile,
): ReadonlyArray<PoemEditorValue> =>
  [...readItems(file)]
    .sort((left, right) => left.attributes.position - right.attributes.position)
    .map((item) => ({
      id: item.id,
      title: item.attributes.title,
      bodyMarkdown: item.attributes.body,
      sortOrder: item.attributes.position,
    }));

const nextPoemId = (file: PoemsFile) =>
  readItems(file).reduce((maxId, item) => Math.max(maxId, item.id), 0) + 1;

const buildStrapiPoemData = (
  file: PoemsFile,
  values: ReadonlyArray<PoemEditorValue>,
  timestamp: string,
): StrapiPoem => {
  const existingById = new Map(readItems(file).map((item) => [item.id, item]));

  const data = [...values]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((value) => {
      const existing = existingById.get(value.id);

      return {
        id: value.id,
        attributes: {
          createdAt: existing?.attributes.createdAt ?? timestamp,
          updatedAt: timestamp,
          publishedAt: existing?.attributes.publishedAt ?? timestamp,
          title: value.title,
          body: value.bodyMarkdown,
          featured: existing?.attributes.featured ?? false,
          position: value.sortOrder,
        },
      };
    });

  return {
    data,
    meta: {
      pagination: {
        page: 1,
        pageCount: data.length > 0 ? 1 : 0,
        pageSize: Math.max(
          file.data.meta.pagination.pageSize,
          data.length || 1,
        ),
        total: data.length,
      },
    },
  };
};

export const upsertPoemEditorValue = (
  file: PoemsFile,
  value: PoemEditorValue,
  now = new Date(),
): PoemsFile => {
  const timestamp = now.toISOString();
  const currentValues = toPoemEditorValues(file);
  const nextId = value.id > 0 ? value.id : nextPoemId(file);
  const nextValue = { ...value, id: nextId };
  const withoutCurrent = currentValues.filter((item) => item.id !== nextId);

  return {
    ...file,
    timestamp: now.getTime(),
    data: buildStrapiPoemData(file, [...withoutCurrent, nextValue], timestamp),
  };
};

export const removePoemEditorValue = (
  file: PoemsFile,
  poemId: number,
  now = new Date(),
): PoemsFile => {
  const timestamp = now.toISOString();
  const currentValues = toPoemEditorValues(file);
  const remainingValues = currentValues.filter((item) => item.id !== poemId);

  return {
    ...file,
    timestamp: now.getTime(),
    data: buildStrapiPoemData(file, remainingValues, timestamp),
  };
};

type PoemItem = NonNullable<PoemsFile["data"]["data"]>[number];

const poemItemId = (item: PoemItem): number => {
  const raw: unknown = item.id;
  const id = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;

  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;
};

const findPoemItem = (
  file: PoemsFile,
  poemId: number,
): PoemItem | undefined => {
  const items = readItems(file);
  // `poems` is the only content key in this app, so a version key has no id part to read off its name. But
  // `restoreEntry` hands `entryId` through without knowing what an id means to a poems file, so a key of the
  // form `poems-27` is read here rather than guessed at by the seam.
  const keyId = Number(/^(?:.*\/)?poems-(\d+)$/.exec(file.name)?.[1]);
  const requested = Number.isInteger(keyId) && keyId > 0 ? keyId : poemId;

  const matched = items.find((item) => poemItemId(item) === requested);

  if (matched) return matched;

  // A requested id that is not in this version is a genuine miss. Answering a caller who named
  // no id with the version's first poem would restore a poem nobody asked for.
  if (requested > 0) return undefined;

  return items.find((item) => poemItemId(item) === 0);
};

const toPoemEditorEntry = (item: PoemItem): PoemEditorValue => ({
  id: poemItemId(item),
  title: item.attributes.title,
  bodyMarkdown: item.attributes.body,
  sortOrder: item.attributes.position,
});

export type RestorePoemEntryInput = {
  snapshotFile: PoemsFile;
  currentFile: PoemsFile;
  poemId: number;
  now?: Date;
};

export const restorePoemEntryFromSnapshot = ({
  snapshotFile,
  currentFile,
  poemId,
  now = new Date(),
}: RestorePoemEntryInput): PoemsFile => {
  const snapshotPoem = findPoemItem(snapshotFile, poemId);

  if (!snapshotPoem) {
    throw new Error(
      `Version ${snapshotFile.timestamp} of ${snapshotFile.name} holds no poem ${poemId} to restore.`,
    );
  }

  // A restore may not let the upsert hand out a fresh id: `poemItemId` answers "no id a restore
  // can use" with 0, and 0 here is a refusal, not a rename into a restored id.
  if (poemItemId(snapshotPoem) <= 0) {
    throw new Error(
      `Cannot restore poem ${poemId}: the saved copy carries no id this restore can trust.`,
    );
  }

  const merged = upsertPoemEditorValue(
    currentFile,
    toPoemEditorEntry(snapshotPoem),
    now,
  );

  // The reused upsert re-stamps `updatedAt` on every entry and re-sorts by `sortOrder`. A restore
  // of one poem may not do that to the others: every entry that is not the restored one is handed
  // back the item the current draft already held.
  const currentItems = readItems(currentFile);

  const data = (merged.data.data ?? []).map((item) => {
    if (item.id === poemId) {
      return { id: item.id, attributes: { ...snapshotPoem.attributes } };
    }

    return currentItems.find((held) => held.id === item.id) ?? item;
  });

  return {
    ...merged,
    data: { ...merged.data, data },
  };
};
