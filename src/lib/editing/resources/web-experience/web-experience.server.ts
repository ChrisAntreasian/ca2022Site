import { deleteS3File, getS3Client, uploadS3File } from "#lib/s3";

import {
  removeWebExperienceEntry,
  restoreWebExperienceEntryFromSnapshot,
  toWebExperienceEditorValue,
  upsertWebExperienceEditorValue,
  webExperienceFileC,
  type UploadedImageAsset,
  type WebExperienceEditorValue,
  type WebExperienceEntry,
  type WebExperienceFile,
} from "./web-experience";
import {
  deleteMediaByUrl,
  persistUploadedMedia,
} from "../../core/media.server";
import { createJsonEditorStore } from "../../core/store.server";
import {
  contentDataStore,
  publicReadScope,
  requireReleasable,
  type ContentKey,
} from "#lib/content.server";
import type { SnapshotScope } from "#lib/dataStore.server";

const webExperienceContentKey = "web-experience" satisfies ContentKey;
const webExperienceUploadKeyPrefix = "web-experience";
const webExperienceStore = createJsonEditorStore<WebExperienceFile>({
  store: contentDataStore(),
  schema: webExperienceFileC,
  contentKey: webExperienceContentKey,
  invalidDataMessage: "Invalid web experience data file.",
});

export const persistWebExperienceUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: webExperienceUploadKeyPrefix,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload web experience media.",
    now,
  });
};

export const deleteWebExperienceMedia = async (url?: string | null) => {
  await deleteMediaByUrl(url, (key) => deleteS3File(getS3Client())(key));
};

export const readWebExperienceFile = async (): Promise<WebExperienceFile> =>
  webExperienceStore.readFile();

/** What a public page reads: the tier `publicReadScope` selects for this key. */
export const readPublicWebExperienceFile =
  async (): Promise<WebExperienceFile> =>
    webExperienceStore.readFile(publicReadScope(webExperienceContentKey));

/** Publish the draft. Guarded so a bundled-tier configuration cannot reach it. */
export const releaseWebExperienceFile = async () => {
  requireReleasable(webExperienceContentKey);

  return webExperienceStore.release();
};

export const ensureWebExperienceBaselineSnapshot = async (
  file?: WebExperienceFile,
) => {
  return webExperienceStore.ensureBaselineSnapshot(file);
};

export const writeWebExperienceFile = async (file: WebExperienceFile) => {
  await webExperienceStore.writeFile(file);
};

export const saveWebExperienceEditorValue = async (
  value: WebExperienceEditorValue,
  now = new Date(),
  sourceFile?: WebExperienceFile,
) => {
  const current = sourceFile ?? (await readWebExperienceFile());
  await ensureWebExperienceBaselineSnapshot(current);
  const updated = upsertWebExperienceEditorValue(current, value, now);

  await writeWebExperienceFile(updated);

  return updated;
};

export const deleteWebExperienceEntry = async (
  entryId: number,
  now = new Date(),
  sourceFile?: WebExperienceFile,
) => {
  const current = sourceFile ?? (await readWebExperienceFile());
  await ensureWebExperienceBaselineSnapshot(current);
  const updated = removeWebExperienceEntry(current, entryId, now);

  await writeWebExperienceFile(updated);

  return updated;
};

export const listWebExperienceEditorHistoryVersions = (limit?: number) =>
  webExperienceStore.listHistoryVersions(limit);

export const readWebExperienceEditorSnapshotEntries = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<ReadonlyArray<WebExperienceEntry>> =>
  toWebExperienceEditorValue(
    await webExperienceStore.readSnapshot(scope, timestamp),
  ).entries;

export type RestoreWebExperienceEditorEntryParams = {
  /** The tier the version was found in, exactly as `listWebExperienceEditorHistoryVersions` reported it. */
  scope: SnapshotScope;
  /** Which saved version to read, out of that tier. */
  timestamp: number;
  /** Which entry to put back. Every other current entry is left where it is. */
  entryId: number;
  now?: Date;
};

export const restoreWebExperienceEditorEntryFromSnapshot = async ({
  scope,
  timestamp,
  entryId,
  now = new Date(),
}: RestoreWebExperienceEditorEntryParams) =>
  webExperienceStore.restoreEntry(
    scope,
    timestamp,
    entryId,
    ({ snapshotFile, currentFile, entryId: restoredEntryId }) =>
      restoreWebExperienceEntryFromSnapshot({
        snapshotFile,
        currentFile,
        entryId: restoredEntryId,
        now,
      }),
    now,
  );
