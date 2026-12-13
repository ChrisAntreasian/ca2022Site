import { isHttpError } from "@sveltejs/kit";

import { getS3Client, uploadS3File } from "#lib/s3";

import {
  addLegoMocEntry,
  applyLegoMocImagePatch,
  legoMocsFileC,
  makeLegoMocsSkeleton,
  removeLegoMocEntry,
  restoreLegoMocEntryFromSnapshot,
  toLegoMocsEditorValue,
  upsertLegoMocsEditorValue,
  type LegoMocsEditorEntry,
  type LegoMocsEditorValue,
  type LegoMocsFile,
  type LegoMocsImageMarker,
  type UploadedImageAsset,
} from "./lego-mocs";
import { persistUploadedMedia } from "../../core/media.server";
import { createJsonEditorStore } from "../../core/store.server";
import {
  contentDataStore,
  publicReadScope,
  requireReleasable,
  type ContentKey,
} from "#lib/content.server";
import type { SnapshotScope } from "#lib/dataStore.server";

const legoMocsContentKey = "lego-mocs" satisfies ContentKey;
const legoMocsUploadKeyPrefix = "lego-mocs";
const legoMocsStore = createJsonEditorStore<LegoMocsFile>({
  store: contentDataStore(),
  schema: legoMocsFileC,
  contentKey: legoMocsContentKey,
  invalidDataMessage: "Invalid Lego Mocs data file.",
});

export const readLegoMocsFile = async (): Promise<LegoMocsFile> =>
  legoMocsStore.readFile();

/** What a public page reads: the tier `publicReadScope` selects for this key. */
export const readPublicLegoMocsFile = async (): Promise<LegoMocsFile> =>
  legoMocsStore.readFile(publicReadScope(legoMocsContentKey));

/** Publish the draft. Guarded so a bundled-tier configuration cannot reach it. */
export const releaseLegoMocsFile = async () => {
  requireReleasable(legoMocsContentKey);

  return legoMocsStore.release();
};

export const ensureLegoMocsBaselineSnapshot = async (file?: LegoMocsFile) =>
  legoMocsStore.ensureBaselineSnapshot(file);

export const writeLegoMocsFile = async (file: LegoMocsFile) => {
  await legoMocsStore.writeFile(file);
};

/** The error shapes a store answers with when this key has no draft record at all yet. */
const isMissingDraftError = (err: unknown) => {
  if (isHttpError(err) && err.status === 404) {
    return true;
  }

  return (err as { code?: string } | null)?.code === "ENOENT";
};

/**
 * The draft the editor works from: the draft on disk, or - before this key's first write - the empty
 * skeleton the bundled fallback carries, so the editor opens on a create screen instead of a 500.
 */
export const readLegoMocsDraftFile = async (
  now = new Date(),
): Promise<LegoMocsFile> => {
  try {
    return await readLegoMocsFile();
  } catch (err) {
    if (!isMissingDraftError(err)) {
      throw err;
    }

    return makeLegoMocsSkeleton(now);
  }
};

export const saveLegoMocsEditorValue = async (
  value: LegoMocsEditorValue,
  now = new Date(),
  sourceFile?: LegoMocsFile,
) => {
  const current = sourceFile ?? (await readLegoMocsFile());
  await ensureLegoMocsBaselineSnapshot(current);
  const updated = upsertLegoMocsEditorValue(current, value, now);

  await writeLegoMocsFile(updated);

  return updated;
};

/** Files the empty creation the editor's create control asks for, and reports the id it gave it. */
export const createLegoMocEntry = async (
  now = new Date(),
  sourceFile?: LegoMocsFile,
) => {
  const current = sourceFile ?? (await readLegoMocsDraftFile(now));
  await ensureLegoMocsBaselineSnapshot(current);
  const updated = addLegoMocEntry(current, now);

  await writeLegoMocsFile(updated);

  return updated.data.data[updated.data.data.length - 1]?.id ?? 0;
};

export const deleteLegoMocEntry = async (
  entryId: number,
  now = new Date(),
  sourceFile?: LegoMocsFile,
) => {
  const current = sourceFile ?? (await readLegoMocsFile());
  await ensureLegoMocsBaselineSnapshot(current);
  const updated = removeLegoMocEntry(current, entryId, now);

  await writeLegoMocsFile(updated);

  return updated;
};

export const persistLegoMocUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: legoMocsUploadKeyPrefix,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload Lego Mocs media.",
    now,
  });
};

/** Puts one uploaded asset into the slot the marker names, then writes the file the patch produced. */
export const fillLegoMocEntryImageSlot = async (
  file: LegoMocsFile,
  entryId: number,
  marker: LegoMocsImageMarker,
  image: UploadedImageAsset,
  now = new Date(),
) => {
  const updated = applyLegoMocImagePatch(file, entryId, marker, image, now);

  await writeLegoMocsFile(updated);

  return updated;
};

export const listLegoMocsEditorHistoryVersions = (limit?: number) =>
  legoMocsStore.listHistoryVersions(limit);

export const readLegoMocsEditorSnapshotEntries = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<ReadonlyArray<LegoMocsEditorEntry>> =>
  toLegoMocsEditorValue(await legoMocsStore.readSnapshot(scope, timestamp))
    .entries;

export type RestoreLegoMocsEditorEntryParams = {
  /** The tier the version was found in, exactly as `listLegoMocsEditorHistoryVersions` reported it. */
  scope: SnapshotScope;
  /** Which saved version to read, out of that tier. */
  timestamp: number;
  /** Which entry to put back. Every other current entry is left where it is. */
  entryId: number;
  now?: Date;
};

export const restoreLegoMocsEditorEntryFromSnapshot = async ({
  scope,
  timestamp,
  entryId,
  now = new Date(),
}: RestoreLegoMocsEditorEntryParams) =>
  legoMocsStore.restoreEntry(
    scope,
    timestamp,
    entryId,
    ({ snapshotFile, currentFile, entryId: restoredEntryId }) =>
      restoreLegoMocEntryFromSnapshot({
        snapshotFile,
        currentFile,
        entryId: restoredEntryId,
        now,
      }),
    now,
  );
