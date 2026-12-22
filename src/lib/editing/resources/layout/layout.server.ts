import {
  layoutFileC,
  upsertLayoutEditorValue,
  type LayoutEditorValue,
  type LayoutFile,
} from "./layout";
import { createJsonEditorStore } from "../../core/store.server";
import {
  contentDataStore,
  publicReadScope,
  requireReleasable,
  type ContentKey,
} from "#lib/content.server";
import type { SnapshotScope } from "#lib/dataStore.server";

const layoutContentKey = "layout" satisfies ContentKey;
const layoutStore = createJsonEditorStore<LayoutFile>({
  store: contentDataStore(),
  schema: layoutFileC,
  contentKey: layoutContentKey,
  invalidDataMessage: "Invalid layout data file.",
});

export const readLayoutFile = async (): Promise<LayoutFile> =>
  layoutStore.readFile();

/** What the public layout loader reads. Under S3 this resolves to the live version. */
export const readPublicLayoutFile = async (): Promise<LayoutFile> =>
  layoutStore.readFile(publicReadScope(layoutContentKey));

export const releaseLayoutFile = async () => {
  requireReleasable(layoutContentKey);

  return layoutStore.release();
};

export const ensureLayoutBaselineSnapshot = async (file?: LayoutFile) =>
  layoutStore.ensureBaselineSnapshot(file);

export const writeLayoutFile = async (file: LayoutFile) => {
  await layoutStore.writeFile(file);
};

export const saveLayoutEditorValue = async (
  value: LayoutEditorValue,
  now = new Date(),
) => {
  const current = await readLayoutFile();
  await ensureLayoutBaselineSnapshot(current);
  const updated = upsertLayoutEditorValue(current, value, now);

  await writeLayoutFile(updated);

  return updated;
};

export const listLayoutEditorHistoryVersions = (limit?: number) =>
  layoutStore.listHistoryVersions(limit);

export const readLayoutEditorSnapshotRecord = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<LayoutFile> => layoutStore.readSnapshot(scope, timestamp);

export type RestoreLayoutRecordParams = {
  /** The tier the version was found in, exactly as `listLayoutEditorHistoryVersions` reported it. */
  scope: SnapshotScope;
  /** Which saved version of the whole header record to read out of that tier. */
  timestamp: number;
  now?: Date;
};

export const restoreLayoutRecordFromSnapshot = async ({
  scope,
  timestamp,
  now = new Date(),
}: RestoreLayoutRecordParams) =>
  layoutStore.restoreWholeRecord(scope, timestamp, now);
