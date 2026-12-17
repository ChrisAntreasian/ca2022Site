import { isHttpError } from "@sveltejs/kit";

import { getS3Client, uploadS3File } from "#lib/s3";

import {
  addCloudMagicianEntry,
  applyCloudMagicianImagePatch,
  cloudMagicianFileC,
  makeCloudMagicianSkeleton,
  removeCloudMagicianEntry,
  restoreCloudMagicianEntryFromSnapshot,
  toCloudMagicianEditorValue,
  upsertCloudMagicianEditorValue,
  type CloudMagicianEditorEntry,
  type CloudMagicianEditorValue,
  type CloudMagicianFile,
  type CloudMagicianImageMarker,
  type UploadedImageAsset,
} from "./cloud-magician";
import { persistUploadedMedia } from "../../core/media.server";
import { createJsonEditorStore } from "../../core/store.server";
import {
  contentDataStore,
  publicReadScope,
  requireReleasable,
  type ContentKey,
} from "#lib/content.server";
import type { SnapshotScope } from "#lib/dataStore.server";

const cloudMagicianContentKey = "the-cloud-magician" satisfies ContentKey;
const cloudMagicianUploadKeyPrefix = "the-cloud-magician";
const cloudMagicianStore = createJsonEditorStore<CloudMagicianFile>({
  store: contentDataStore(),
  schema: cloudMagicianFileC,
  contentKey: cloudMagicianContentKey,
  invalidDataMessage: "Invalid Cloud Magician data file.",
});

export const readCloudMagicianFile = async (): Promise<CloudMagicianFile> =>
  cloudMagicianStore.readFile();

export const readPublicCloudMagicianFile =
  async (): Promise<CloudMagicianFile> =>
    cloudMagicianStore.readFile(publicReadScope(cloudMagicianContentKey));

export const releaseCloudMagicianFile = async () => {
  requireReleasable(cloudMagicianContentKey);

  return cloudMagicianStore.release();
};

export const ensureCloudMagicianBaselineSnapshot = async (
  file?: CloudMagicianFile,
) => cloudMagicianStore.ensureBaselineSnapshot(file);

export const writeCloudMagicianFile = async (file: CloudMagicianFile) => {
  await cloudMagicianStore.writeFile(file);
};

const isMissingDraftError = (err: unknown) => {
  if (isHttpError(err) && err.status === 404) {
    return true;
  }

  return (err as { code?: string } | null)?.code === "ENOENT";
};

export const readCloudMagicianDraftFile = async (
  now = new Date(),
): Promise<CloudMagicianFile> => {
  try {
    return await readCloudMagicianFile();
  } catch (err) {
    if (!isMissingDraftError(err)) {
      throw err;
    }

    return makeCloudMagicianSkeleton(now);
  }
};

export const saveCloudMagicianEditorValue = async (
  value: CloudMagicianEditorValue,
  now = new Date(),
  sourceFile?: CloudMagicianFile,
) => {
  const current = sourceFile ?? (await readCloudMagicianFile());
  await ensureCloudMagicianBaselineSnapshot(current);
  const updated = upsertCloudMagicianEditorValue(current, value, now);

  await writeCloudMagicianFile(updated);

  return updated;
};

export const createCloudMagicianEntry = async (
  now = new Date(),
  sourceFile?: CloudMagicianFile,
) => {
  const current = sourceFile ?? (await readCloudMagicianDraftFile(now));
  await ensureCloudMagicianBaselineSnapshot(current);
  const updated = addCloudMagicianEntry(current, now);

  await writeCloudMagicianFile(updated);

  return updated.data.data[updated.data.data.length - 1]?.id ?? 0;
};

export const deleteCloudMagicianEntry = async (
  entryId: number,
  now = new Date(),
  sourceFile?: CloudMagicianFile,
) => {
  const current = sourceFile ?? (await readCloudMagicianFile());
  await ensureCloudMagicianBaselineSnapshot(current);
  const updated = removeCloudMagicianEntry(current, entryId, now);

  await writeCloudMagicianFile(updated);

  return updated;
};

export const persistCloudMagicianUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: cloudMagicianUploadKeyPrefix,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload Cloud Magician media.",
    now,
  });
};

export const fillCloudMagicianEntryImageSlot = async (
  file: CloudMagicianFile,
  entryId: number,
  marker: CloudMagicianImageMarker,
  image: UploadedImageAsset,
  now = new Date(),
) => {
  const updated = applyCloudMagicianImagePatch(
    file,
    entryId,
    marker,
    image,
    now,
  );

  await writeCloudMagicianFile(updated);

  return updated;
};

export const listCloudMagicianEditorHistoryVersions = (limit?: number) =>
  cloudMagicianStore.listHistoryVersions(limit);

export const readCloudMagicianEditorSnapshotEntries = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<ReadonlyArray<CloudMagicianEditorEntry>> =>
  toCloudMagicianEditorValue(
    await cloudMagicianStore.readSnapshot(scope, timestamp),
  ).entries;

export type RestoreCloudMagicianEditorEntryParams = {
  scope: SnapshotScope;
  timestamp: number;
  entryId: number;
  now?: Date;
};

export const restoreCloudMagicianEditorEntryFromSnapshot = async ({
  scope,
  timestamp,
  entryId,
  now = new Date(),
}: RestoreCloudMagicianEditorEntryParams) =>
  cloudMagicianStore.restoreEntry(
    scope,
    timestamp,
    entryId,
    ({ snapshotFile, currentFile, entryId: restoredEntryId }) =>
      restoreCloudMagicianEntryFromSnapshot({
        snapshotFile,
        currentFile,
        entryId: restoredEntryId,
        now,
      }),
    now,
  );
