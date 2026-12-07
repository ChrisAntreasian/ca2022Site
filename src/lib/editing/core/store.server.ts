import { Result, Schema } from "effect";

import { e500 } from "#lib/error";
import { isMissingSnapshot } from "#lib/dataStore.server";
import type {
  DataScope,
  DataStore,
  HistoryEntry,
  ReadScope,
  SnapshotScope,
} from "#lib/dataStore.server";

const DEFAULT_VERSION_PREVIEW = 5;

type SnapshotMerge<FileValue, EntryId> = (input: {
  snapshotFile: FileValue;
  currentFile: FileValue;
  entryId: EntryId;
}) => FileValue;

type JsonEditorStoreOptions<
  FileValue extends { name: string; timestamp: number; data: unknown },
> = {
  store: DataStore;
  schema: Schema.Codec<FileValue, unknown>;
  contentKey: string;
  invalidDataMessage: string;
};

export const createJsonEditorStore = <
  FileValue extends { name: string; timestamp: number; data: unknown },
>({
  store,
  schema,
  contentKey,
  invalidDataMessage,
}: JsonEditorStoreOptions<FileValue>) => {
  const readFile = async (scope: ReadScope = "draft"): Promise<FileValue> => {
    const source = await store.readFile(contentKey, scope);
    const parsed = JSON.parse(source) as unknown;
    const decoded = Schema.decodeUnknownResult(schema)(parsed);

    if (Result.isFailure(decoded)) {
      throw e500(invalidDataMessage);
    }

    return Result.getOrThrow(decoded);
  };

  const liveReadFile = () => readFile("live");

  const ensureBaselineSnapshot = async (
    file?: FileValue,
    scope: DataScope = "draft",
  ) => store.ensureBaselineSnapshot(file?.name ?? contentKey, scope);

  const writeFile = async (file: FileValue, scope: DataScope = "draft") => {
    await store.writeFile(file.name || contentKey, file, scope);
  };

  /** Publish this resource's draft to live. Returns the timestamp the released version carries. */
  const release = () => store.release(contentKey);

  const snapshotCurrentDraft = (scope: DataScope = "draft") =>
    store.ensureBaselineSnapshot(contentKey, scope);

  const listHistoryVersions = (
    limit = DEFAULT_VERSION_PREVIEW,
  ): Promise<HistoryEntry[]> =>
    store.listHistory(contentKey, { scope: "all", limit });

  const readSnapshot = async (
    scope: SnapshotScope,
    timestamp: number,
  ): Promise<FileValue> => {
    let raw: string;

    try {
      raw = await store.readHistory(contentKey, timestamp, scope);
    } catch (err) {
      if (isMissingSnapshot(err)) {
        throw e500(
          `Cannot restore ${contentKey}: version ${timestamp} is not held in ${scope} history.`,
        );
      }

      throw err;
    }

    // `readFile` can let a body it cannot parse stay raw - it is the read a page renders from. A snapshot read
    // is the step *before a write*, so every failure of it must refuse the write with the resource's own message.
    let parsed: unknown;

    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      throw e500(invalidDataMessage);
    }

    const decoded = Schema.decodeUnknownResult(schema)(parsed);

    if (Result.isFailure(decoded)) {
      throw e500(invalidDataMessage);
    }

    return Result.getOrThrow(decoded);
  };

  const restoreWholeRecord = async (
    scope: SnapshotScope,
    timestamp: number,
    now = new Date(),
  ): Promise<FileValue> => {
    const snapshotFile = await readSnapshot(scope, timestamp);

    await snapshotCurrentDraft();

    const restored: FileValue = {
      ...snapshotFile,
      name: contentKey,
      timestamp: now.getTime(),
    };

    await writeFile(restored, "draft");

    return restored;
  };

  const restoreEntry = async <EntryId>(
    scope: SnapshotScope,
    timestamp: number,
    entryId: EntryId,
    merge: SnapshotMerge<FileValue, EntryId>,
    now = new Date(),
  ): Promise<FileValue> => {
    // A per-entry restore needs a draft to restore *into*: if this key has no draft yet, this read fails before
    // anything is written, since a draft assembled from one entry would be a whole-record replacement in disguise.
    const currentFile = await readFile("draft");
    const snapshotFile = await readSnapshot(scope, timestamp);

    await ensureBaselineSnapshot(currentFile, "draft");

    const merged = merge({ snapshotFile, currentFile, entryId });

    const restored: FileValue = {
      ...merged,
      name: contentKey,
      timestamp: now.getTime(),
    };

    await writeFile(restored, "draft");

    return restored;
  };

  return {
    readFile,
    liveReadFile,
    ensureBaselineSnapshot,
    writeFile,
    release,
    listHistoryVersions,
    readSnapshot,
    restoreWholeRecord,
    restoreEntry,
  };
};
