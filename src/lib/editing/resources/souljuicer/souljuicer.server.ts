import { deleteS3File, getS3Client, uploadS3File } from "#lib/s3";

import {
  applySouljuicerImagePatch,
  removeSouljuicerEntry,
  restoreSouljuicerEntryFromSnapshot,
  souljuicerFileC,
  toSouljuicerEditorValue,
  upsertSouljuicerEditorValue,
  type SouljuicerEditorEntry,
  type SouljuicerEditorValue,
  type SouljuicerFile,
  type UploadedImageAsset,
} from "./souljuicer";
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

const souljuicerContentKey = "the-souljuicer" satisfies ContentKey;
const souljuicerUploadKeyPrefix = "the-souljuicer";
const souljuicerStore = createJsonEditorStore<SouljuicerFile>({
  store: contentDataStore(),
  schema: souljuicerFileC,
  contentKey: souljuicerContentKey,
  invalidDataMessage: "Invalid Souljuicer data file.",
});

export const readSouljuicerFile = async (): Promise<SouljuicerFile> =>
  souljuicerStore.readFile();

/** What a public page reads: the tier `publicReadScope` selects for this key. */
export const readPublicSouljuicerFile = async (): Promise<SouljuicerFile> =>
  souljuicerStore.readFile(publicReadScope(souljuicerContentKey));

/** Publish the draft. Guarded so a bundled-tier configuration cannot reach it. */
export const releaseSouljuicerFile = async () => {
  requireReleasable(souljuicerContentKey);

  return souljuicerStore.release();
};

export const ensureSouljuicerBaselineSnapshot = async (file?: SouljuicerFile) =>
  souljuicerStore.ensureBaselineSnapshot(file);

export const writeSouljuicerFile = async (file: SouljuicerFile) => {
  await souljuicerStore.writeFile(file);
};

export const saveSouljuicerEditorValue = async (
  value: SouljuicerEditorValue,
  now = new Date(),
  sourceFile?: SouljuicerFile,
) => {
  const current = sourceFile ?? (await readSouljuicerFile());
  await ensureSouljuicerBaselineSnapshot(current);
  const updated = upsertSouljuicerEditorValue(current, value, now);

  await writeSouljuicerFile(updated);

  return updated;
};

export const deleteSouljuicerEntry = async (
  entryId: number,
  now = new Date(),
  sourceFile?: SouljuicerFile,
) => {
  const current = sourceFile ?? (await readSouljuicerFile());
  await ensureSouljuicerBaselineSnapshot(current);
  const updated = removeSouljuicerEntry(current, entryId, now);

  await writeSouljuicerFile(updated);

  return updated;
};

export const persistSouljuicerUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: souljuicerUploadKeyPrefix,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload Souljuicer media.",
    now,
  });
};

export const replaceSouljuicerEntryImage = async (
  file: SouljuicerFile,
  entryId: number,
  image: UploadedImageAsset,
  now = new Date(),
) => {
  return replaceEntryImageMedia({
    file,
    entryId,
    image,
    getOriginalMediaUrl: (current, targetEntryId) =>
      current.data.data.find((entry) => entry.id === targetEntryId)?.attributes
        .image.data?.attributes.url,
    applyPatch: (current, targetEntryId, asset, patchNow) =>
      applySouljuicerImagePatch(current, targetEntryId, asset, patchNow),
    saveFile: writeSouljuicerFile,
    deleteFile: (key) => deleteS3File(getS3Client())(key),
    now,
  });
};

export const listSouljuicerEditorHistoryVersions = (limit?: number) =>
  souljuicerStore.listHistoryVersions(limit);

export const readSouljuicerEditorSnapshotEntries = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<ReadonlyArray<SouljuicerEditorEntry>> =>
  toSouljuicerEditorValue(await souljuicerStore.readSnapshot(scope, timestamp))
    .entries;

export type RestoreSouljuicerEditorEntryParams = {
  /** The tier the version was found in, exactly as `listSouljuicerEditorHistoryVersions` reported it. */
  scope: SnapshotScope;
  /** Which saved version to read, out of that tier. */
  timestamp: number;
  /** Which entry to put back. Every other current entry is left where it is. */
  entryId: number;
  now?: Date;
};

export const restoreSouljuicerEditorEntryFromSnapshot = async ({
  scope,
  timestamp,
  entryId,
  now = new Date(),
}: RestoreSouljuicerEditorEntryParams) =>
  souljuicerStore.restoreEntry(
    scope,
    timestamp,
    entryId,
    ({ snapshotFile, currentFile, entryId: restoredEntryId }) =>
      restoreSouljuicerEntryFromSnapshot({
        snapshotFile,
        currentFile,
        entryId: restoredEntryId,
        now,
      }),
    now,
  );
