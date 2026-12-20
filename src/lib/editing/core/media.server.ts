import { randomUUID } from "crypto";
import * as path from "path";

import { e400, e500 } from "#lib/error";

export type UploadedImageAsset = {
  name: string;
  mime: string;
  size: number;
  url: string;
};

type UploadFileFn = (
  key: string,
  bytes: Buffer,
) => Promise<{ Location?: string } | undefined>;
type DeleteFileFn = (key: string) => Promise<unknown>;

export type PersistUploadedMediaOptions = {
  file: File;
  prefix: string;
  uploadFile: UploadFileFn;
  errorMessage: string;
  now?: Date;
};

/** Upload extension allowlist: lowercased extension to the MIME it implies. Anything else is
 * refused before an S3 key is built; every editor upload input defaults to `accept="image/*"`. */
const ALLOWED_MEDIA_TYPES: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

const sanitizeFileStem = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "upload";

export const persistUploadedMedia = async ({
  file,
  prefix,
  uploadFile,
  errorMessage,
  now = new Date(),
}: PersistUploadedMediaOptions): Promise<UploadedImageAsset> => {
  const ext = path.extname(file.name || "").toLowerCase();
  const allowedMime = ALLOWED_MEDIA_TYPES[ext];

  if (!allowedMime) {
    throw e400(errorMessage);
  }

  const fileType = (file.type || "").toLowerCase();
  // A browser-reported type disagreeing with the validated extension is refused, not guessed:
  // only a file dialog filter bypassed with a non-image file reaches this branch.
  if (fileType && fileType !== allowedMime) {
    throw e400(errorMessage);
  }

  const fileName = `${now.getTime()}-${randomUUID()}-${sanitizeFileStem(file.name)}${ext}`;
  const key = `${prefix}/${fileName}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  const uploaded = await uploadFile(key, bytes);

  if (!uploaded?.Location) {
    throw e500(errorMessage);
  }

  return {
    name: file.name,
    mime: allowedMime,
    size: file.size,
    url: uploaded.Location,
  };
};

export const deleteMediaByUrl = async (
  url?: string | null,
  deleteFile?: DeleteFileFn,
) => {
  if (!url || !deleteFile) {
    return;
  }

  try {
    const parsed = new URL(url);
    const key = parsed.pathname.replace(/^\/+/, "");

    if (key) {
      await deleteFile(key);
    }
  } catch {
    return;
  }
};

export const replaceEntryImageMedia = async <TFile>({
  file,
  entryId,
  image,
  getOriginalMediaUrl,
  applyPatch,
  saveFile,
  deleteFile,
  now = new Date(),
}: {
  file: TFile;
  entryId: number;
  image: UploadedImageAsset;
  getOriginalMediaUrl: (file: TFile, entryId: number) => string | undefined;
  applyPatch: (
    file: TFile,
    entryId: number,
    image: UploadedImageAsset,
    now: Date,
  ) => TFile;
  saveFile: (file: TFile) => Promise<unknown> | unknown;
  deleteFile?: DeleteFileFn;
  now?: Date;
}) => {
  const originalUrl = getOriginalMediaUrl(file, entryId);
  const updated = applyPatch(file, entryId, image, now);

  await saveFile(updated);
  await deleteMediaByUrl(originalUrl, deleteFile);

  return updated;
};
