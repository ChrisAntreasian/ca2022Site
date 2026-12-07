import { deleteS3File, getS3Client, uploadS3File } from "#lib/s3";

import {
  applyQuintuplapusImagePatch,
  quintuplapusFileC,
  removeQuintuplapusEntry,
  restoreQuintuplapusEntryFromSnapshot,
  toQuintuplapusEditorValue,
  upsertQuintuplapusEditorValue,
  type QuintuplapusEditorEntry,
  type QuintuplapusEditorValue,
  type QuintuplapusFile,
  type UploadedImageAsset,
} from "./quintuplapus";
import {
  persistUploadedMedia,
  replaceEntryImageMedia,
} from "../../core/media.server";
import { createJsonEditorStore } from "../../core/store.server";
import {
  contentDataStore,
  publicReadScope,
  requireReleasable,
  type ContentKey,
} from "#lib/content.server";
import type { SnapshotScope } from "#lib/dataStore.server";

const quintuplapusContentKey = "the-quintuplapus" satisfies ContentKey;
const quintuplapusUploadKeyPrefix = "the-quintuplapus";
const quintuplapusStore = createJsonEditorStore<QuintuplapusFile>({
  store: contentDataStore(),
  schema: quintuplapusFileC,
  contentKey: quintuplapusContentKey,
  invalidDataMessage: "Invalid Quintuplapus data file.",
});

export const readQuintuplapusFile = async (): Promise<QuintuplapusFile> =>
  quintuplapusStore.readFile();

/** What a public page reads: the tier `publicReadScope` selects for this key. */
export const readPublicQuintuplapusFile = async (): Promise<QuintuplapusFile> =>
  quintuplapusStore.readFile(publicReadScope(quintuplapusContentKey));

/** Publish the draft. Guarded so a bundled-tier configuration cannot reach it. */
export const releaseQuintuplapusFile = async () => {
  requireReleasable(quintuplapusContentKey);

  return quintuplapusStore.release();
};

export const ensureQuintuplapusBaselineSnapshot = async (
  file?: QuintuplapusFile,
) => quintuplapusStore.ensureBaselineSnapshot(file);

export const writeQuintuplapusFile = async (file: QuintuplapusFile) => {
  await quintuplapusStore.writeFile(file);
};

export const saveQuintuplapusEditorValue = async (
  value: QuintuplapusEditorValue,
  now = new Date(),
  sourceFile?: QuintuplapusFile,
) => {
  const current = sourceFile ?? (await readQuintuplapusFile());
  await ensureQuintuplapusBaselineSnapshot(current);
  const updated = upsertQuintuplapusEditorValue(current, value, now);

  await writeQuintuplapusFile(updated);

  return updated;
};

export const deleteQuintuplapusEntry = async (
  entryId: number,
  now = new Date(),
  sourceFile?: QuintuplapusFile,
) => {
  const current = sourceFile ?? (await readQuintuplapusFile());
  await ensureQuintuplapusBaselineSnapshot(current);
  const updated = removeQuintuplapusEntry(current, entryId, now);

  await writeQuintuplapusFile(updated);

  return updated;
};

export const persistQuintuplapusUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: quintuplapusUploadKeyPrefix,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload Quintuplapus media.",
    now,
  });
};

export const replaceQuintuplapusEntryImage = async (
  file: QuintuplapusFile,
  entryId: number,
  image: UploadedImageAsset,
  now = new Date(),
) => {
  return replaceEntryImageMedia({
    file,
    entryId,
    image,
    getOriginalMediaUrl: (current, targetEntryId) => {
      const category = current.data.data[0];

      return (category.attributes.art_pieces?.data ?? []).find(
        (entry) => entry.id === targetEntryId,
      )?.attributes.image.data?.attributes.url;
    },
    applyPatch: (current, targetEntryId, asset, patchNow) =>
      applyQuintuplapusImagePatch(current, targetEntryId, asset, patchNow),
    saveFile: writeQuintuplapusFile,
    deleteFile: (key) => deleteS3File(getS3Client())(key),
    now,
  });
};

export const listQuintuplapusEditorHistoryVersions = (limit?: number) =>
  quintuplapusStore.listHistoryVersions(limit);

export const readQuintuplapusEditorSnapshotEntries = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<ReadonlyArray<QuintuplapusEditorEntry>> =>
  toQuintuplapusEditorValue(
    await quintuplapusStore.readSnapshot(scope, timestamp),
  ).entries;

export type RestoreQuintuplapusEditorEntryParams = {
  /** The tier the version was found in, exactly as `listQuintuplapusEditorHistoryVersions` reported it. */
  scope: SnapshotScope;
  /** Which saved version to read, out of that tier. */
  timestamp: number;
  /** Which entry to put back. Every other current entry is left where it is. */
  entryId: number;
  now?: Date;
};

export const restoreQuintuplapusEditorEntryFromSnapshot = async ({
  scope,
  timestamp,
  entryId,
  now = new Date(),
}: RestoreQuintuplapusEditorEntryParams) =>
  quintuplapusStore.restoreEntry(
    scope,
    timestamp,
    entryId,
    ({ snapshotFile, currentFile, entryId: restoredEntryId }) =>
      restoreQuintuplapusEntryFromSnapshot({
        snapshotFile,
        currentFile,
        entryId: restoredEntryId,
        now,
      }),
    now,
  );
