import { deleteS3File, getS3Client, uploadS3File } from "#lib/s3";
import { isHttpError } from "@sveltejs/kit";

import {
  addCloudMagicianPrelimEntry,
  applyCloudMagicianPrelimImagePatch,
  cloudMagicianPrelimsFileC,
  makeCloudMagicianPrelimsSkeleton,
  removeCloudMagicianPrelimEntry,
  restoreCloudMagicianPrelimEntryFromSnapshot,
  toCloudMagicianPrelimsEditorValue,
  upsertCloudMagicianPrelimsEditorValue,
  type CloudMagicianPrelimEditorEntry,
  type CloudMagicianPrelimsEditorValue,
  type CloudMagicianPrelimsFile,
  type UploadedImageAsset,
} from "./cloud-magician-prelims";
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

const prelimsContentKey = "cloud-magician-prelims" satisfies ContentKey;
const prelimsStore = createJsonEditorStore<CloudMagicianPrelimsFile>({
  store: contentDataStore(),
  schema: cloudMagicianPrelimsFileC,
  contentKey: prelimsContentKey,
  invalidDataMessage: "Invalid Cloud Magician prelims data file.",
});

export const readCloudMagicianPrelimsFile =
  async (): Promise<CloudMagicianPrelimsFile> => prelimsStore.readFile();

/** What a public page reads: the tier `publicReadScope` selects for this key. */
export const readPublicCloudMagicianPrelimsFile =
  async (): Promise<CloudMagicianPrelimsFile> =>
    prelimsStore.readFile(publicReadScope(prelimsContentKey));

export const releaseCloudMagicianPrelimsFile = async () => {
  requireReleasable(prelimsContentKey);

  return prelimsStore.release();
};

export const ensureCloudMagicianPrelimsBaselineSnapshot = async (
  file?: CloudMagicianPrelimsFile,
) => prelimsStore.ensureBaselineSnapshot(file);

export const writeCloudMagicianPrelimsFile = async (
  file: CloudMagicianPrelimsFile,
) => {
  await prelimsStore.writeFile(file);
};

const isMissingDraftError = (err: unknown) => {
  if (isHttpError(err) && err.status === 404) {
    return true;
  }

  const code = (err as { code?: string } | null)?.code;

  // "ENOENT" is the local store's miss; "NoSuchKey" is the S3 store's, for a key never seeded.
  return code === "ENOENT" || code === "NoSuchKey";
};

export const readCloudMagicianPrelimsDraftFile = async (
  now = new Date(),
): Promise<CloudMagicianPrelimsFile> => {
  try {
    return await readCloudMagicianPrelimsFile();
  } catch (err) {
    if (!isMissingDraftError(err)) {
      throw err;
    }

    return makeCloudMagicianPrelimsSkeleton(now);
  }
};

export const saveCloudMagicianPrelimsEditorValue = async (
  value: CloudMagicianPrelimsEditorValue,
  now = new Date(),
  sourceFile?: CloudMagicianPrelimsFile,
) => {
  const current = sourceFile ?? (await readCloudMagicianPrelimsFile());
  await ensureCloudMagicianPrelimsBaselineSnapshot(current);
  const updated = upsertCloudMagicianPrelimsEditorValue(current, value, now);

  await writeCloudMagicianPrelimsFile(updated);

  return updated;
};

export const createCloudMagicianPrelimEntry = async (
  now = new Date(),
  sourceFile?: CloudMagicianPrelimsFile,
) => {
  const current = sourceFile ?? (await readCloudMagicianPrelimsDraftFile(now));
  await ensureCloudMagicianPrelimsBaselineSnapshot(current);
  const updated = addCloudMagicianPrelimEntry(current, now);

  await writeCloudMagicianPrelimsFile(updated);

  return updated.data.data[updated.data.data.length - 1]?.id ?? 0;
};

export const deleteCloudMagicianPrelimEntry = async (
  entryId: number,
  now = new Date(),
  sourceFile?: CloudMagicianPrelimsFile,
) => {
  const current = sourceFile ?? (await readCloudMagicianPrelimsFile());
  await ensureCloudMagicianPrelimsBaselineSnapshot(current);
  const updated = removeCloudMagicianPrelimEntry(current, entryId, now);

  await writeCloudMagicianPrelimsFile(updated);

  return updated;
};

export const persistCloudMagicianPrelimUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: prelimsContentKey,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload Cloud Magician prelims media.",
    now,
  });
};

export const replaceCloudMagicianPrelimEntryImage = async (
  file: CloudMagicianPrelimsFile,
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
      applyCloudMagicianPrelimImagePatch(
        current,
        targetEntryId,
        asset,
        patchNow,
      ),
    saveFile: writeCloudMagicianPrelimsFile,
    deleteFile: (key) => deleteS3File(getS3Client())(key),
    now,
  });
};

export const listCloudMagicianPrelimsEditorHistoryVersions = (limit?: number) =>
  prelimsStore.listHistoryVersions(limit);

export const readCloudMagicianPrelimsEditorSnapshotEntries = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<ReadonlyArray<CloudMagicianPrelimEditorEntry>> =>
  toCloudMagicianPrelimsEditorValue(
    await prelimsStore.readSnapshot(scope, timestamp),
  ).entries;

export type RestoreCloudMagicianPrelimsEditorEntryParams = {
  scope: SnapshotScope;
  timestamp: number;
  entryId: number;
  now?: Date;
};

export const restoreCloudMagicianPrelimsEditorEntryFromSnapshot = async ({
  scope,
  timestamp,
  entryId,
  now = new Date(),
}: RestoreCloudMagicianPrelimsEditorEntryParams) =>
  prelimsStore.restoreEntry(
    scope,
    timestamp,
    entryId,
    ({ snapshotFile, currentFile, entryId: restoredEntryId }) =>
      restoreCloudMagicianPrelimEntryFromSnapshot({
        snapshotFile,
        currentFile,
        entryId: restoredEntryId,
        now,
      }),
    now,
  );
