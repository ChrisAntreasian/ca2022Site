import type { UploadedImageAsset } from "./media.server";

const sanitizeMediaHash = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "asset";

const readFileExt = (name: string) => {
  const index = name.lastIndexOf(".");

  return index >= 0 ? name.slice(index).toLowerCase() : "";
};

const toKilobytes = (sizeInBytes: number) =>
  Math.round((sizeInBytes / 1024) * 100) / 100;

const toImageBase = (prefix: string, asset: UploadedImageAsset) => {
  const ext = readFileExt(asset.name) || ".bin";
  const hash = `${prefix}_${sanitizeMediaHash(asset.name)}`;

  return {
    name: `${prefix}_${asset.name}`,
    hash,
    ext,
    mime: asset.mime || "application/octet-stream",
    path: null,
    width: 0,
    height: 0,
    size: toKilobytes(asset.size),
    url: asset.url,
  };
};

export const strapiEntryId = (id: unknown): number =>
  typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;

export const findImagePatchTarget = (
  slots: ReadonlyArray<{ image: { data: unknown } }>,
  marker: { imageId: number | null; url: string | null },
): number => {
  let target = slots.findIndex((slot) =>
    marker.imageId !== null && marker.imageId !== undefined
      ? (slot.image.data as { id?: unknown } | null)?.id === marker.imageId
      : false,
  );

  if (target === -1 && marker.url) {
    target = slots.findIndex(
      (slot) =>
        (slot.image.data as { attributes?: { url?: unknown } } | null)
          ?.attributes?.url === marker.url,
    );
  }

  if (target === -1) {
    target = slots.findIndex((slot) => slot.image.data === null);
  }

  return target;
};

export const resolveImageAlt = (
  candidates: (string | null | undefined)[],
  fallback: string,
): string => {
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();

    if (trimmed) {
      return trimmed;
    }
  }

  return fallback;
};

export const toStrapiImageAttributes = (
  asset: UploadedImageAsset,
  timestamp: string,
) => {
  const fallbackName = asset.name || "upload";

  return {
    createdAt: timestamp,
    updatedAt: timestamp,
    alternativeText: fallbackName,
    caption: fallbackName,
    provider: "local",
    provider_metadata: null,
    previewUrl: null,
    url: asset.url,
    formats: {
      small: toImageBase("small", asset),
      thumbnail: toImageBase("thumbnail", asset),
    },
  };
};
