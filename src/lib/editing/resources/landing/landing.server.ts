import {
  landingFileC,
  toLandingEditorValue,
  upsertLandingEditorValue,
  type LandingEditorValue,
  type LandingFile,
  type LandingSection,
} from "./landing";
import { deleteS3File, getS3Client, uploadS3File } from "#lib/s3";
import { createJsonEditorStore } from "../../core/store.server";
import {
  deleteMediaByUrl,
  persistUploadedMedia,
} from "../../core/media.server";
import type { UploadedImageAsset } from "../../core/media.server";
import {
  contentDataStore,
  publicReadScope,
  requireReleasable,
  type ContentKey,
} from "#lib/content.server";
import type { SnapshotScope } from "#lib/dataStore.server";
import type { LandingSublink } from "#lib/typing/page";
import {
  enumerateLandingSublinkCandidates,
  isLandingPostType,
} from "./landing-sublinks";

const landingContentKey = "landing" satisfies ContentKey;
const landingUploadKeyPrefix = "landing";

export const persistLandingUpload = async (
  file: File,
  now = new Date(),
): Promise<UploadedImageAsset> => {
  return persistUploadedMedia({
    file,
    prefix: landingUploadKeyPrefix,
    uploadFile: uploadS3File(getS3Client()),
    errorMessage: "Failed to upload landing section media.",
    now,
  });
};

export const deleteLandingMedia = async (url?: string | null) => {
  await deleteMediaByUrl(url, (key) => deleteS3File(getS3Client())(key));
};
const landingStore = createJsonEditorStore<LandingFile>({
  store: contentDataStore(),
  schema: landingFileC,
  contentKey: landingContentKey,
  invalidDataMessage: "Invalid landing data file.",
});

export const readLandingFile = async (): Promise<LandingFile> =>
  landingStore.readFile();

/** What the public page loader reads. Under S3 this resolves to the live version. */
export const readPublicLandingFile = async (): Promise<LandingFile> =>
  landingStore.readFile(publicReadScope(landingContentKey));

export const releaseLandingFile = async () => {
  requireReleasable(landingContentKey);

  return landingStore.release();
};

export const ensureLandingBaselineSnapshot = async (file?: LandingFile) =>
  landingStore.ensureBaselineSnapshot(file);

export const writeLandingFile = async (file: LandingFile) => {
  await landingStore.writeFile(file);
};

/** The sublink picker's candidate list (ticket 056): the posts of one
 * post-type key, as `{ title, link }` pairs, read from that key's **live**
 * record - the picker must never offer an unpublished draft. A key that is
 * not a post type, a key with no live record, or a record that cannot be read
 * all answer with an empty list rather than an error. */
export const listLandingSublinkCandidates = async (
  postType: string,
): Promise<LandingSublink[]> => {
  if (!isLandingPostType(postType)) return [];

  let source: string;

  try {
    source = await contentDataStore().readFile(postType, "live");
  } catch {
    return [];
  }

  let json: unknown;

  try {
    json = JSON.parse(source);
  } catch {
    return [];
  }

  return enumerateLandingSublinkCandidates(postType, json);
};

export const saveLandingEditorValue = async (
  value: LandingEditorValue,
  now = new Date(),
) => {
  const current = await readLandingFile();
  await ensureLandingBaselineSnapshot(current);
  const updated = upsertLandingEditorValue(current, value, now);

  await writeLandingFile(updated);

  return updated;
};

/** The draft holds no section with this id - a stale or malformed POST. Thrown rather than returned
 * so no caller can mistake "nothing was saved" for success; the edit route turns it into a 404. */
export class LandingSectionNotFoundError extends Error {
  constructor(sectionId: number) {
    super(`The landing draft holds no section with id ${sectionId}.`);
    this.name = "LandingSectionNotFoundError";
  }
}

export const saveLandingSectionEditorValue = async (
  section: LandingSection,
  now = new Date(),
) => {
  const current = await readLandingFile();

  // Checked before any write, so a save for a section that is not in the draft files no baseline
  // snapshot and rewrites no record - the same rule the draft guard applies to a refused save.
  if (
    !current.data.data?.[0]?.attributes.page_details?.data?.some(
      (s) => s.id === section.id,
    )
  ) {
    throw new LandingSectionNotFoundError(section.id);
  }

  await ensureLandingBaselineSnapshot(current);

  const editorValue: LandingEditorValue = {
    sections: [section],
  };
  const updated = upsertLandingEditorValue(current, editorValue, now);

  await writeLandingFile(updated);

  return updated;
};

export const createLandingSectionEditorValue = async (
  now = new Date(),
): Promise<LandingSection> => {
  const current = await readLandingFile();
  const landing = toLandingEditorValue(current);
  const nextId =
    landing.sections.reduce((max, section) => Math.max(max, section.id), 0) + 1;
  const section: LandingSection = {
    id: nextId,
    title: "New link",
    description: "",
    link: "",
    style: "",
  };

  await ensureLandingBaselineSnapshot(current);
  await writeLandingFile(
    upsertLandingEditorValue(
      current,
      { sections: [...landing.sections, section] },
      now,
    ),
  );

  return section;
};

export const listLandingEditorHistoryVersions = (limit?: number) =>
  landingStore.listHistoryVersions(limit);

export const readLandingEditorSnapshotRecord = async (
  scope: SnapshotScope,
  timestamp: number,
): Promise<LandingFile> => landingStore.readSnapshot(scope, timestamp);

export type RestoreLandingRecordParams = {
  /** The tier the version was found in, exactly as `listLandingEditorHistoryVersions` reported it. */
  scope: SnapshotScope;
  /** Which saved version of the whole home page record to read out of that tier. */
  timestamp: number;
  now?: Date;
};

export const restoreLandingRecordFromSnapshot = async ({
  scope,
  timestamp,
  now = new Date(),
}: RestoreLandingRecordParams) =>
  landingStore.restoreWholeRecord(scope, timestamp, now);
