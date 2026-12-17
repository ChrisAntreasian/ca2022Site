import { getFormDataString } from "#lib/form-data";

import {
  cloudMagicianSlotCount,
  type CloudMagicianEditorEntry,
  type CloudMagicianEditorImage,
  type CloudMagicianEditorValue,
  type CloudMagicianKind,
  type CloudMagicianSide,
} from "./cloud-magician";

const KINDS: ReadonlyArray<CloudMagicianKind> = ["single", "spread", "double"];

const SIDES: ReadonlyArray<CloudMagicianSide> = ["left", "right"];

export const cloudMagicianEditorPath = (entryId: number) =>
  `/the-cloud-magician/edit/${entryId}`;

export const parseCloudMagicianEditorParam = (param?: string) => {
  if (!param) {
    return null;
  }

  const [segment] = param.split("/");
  const entryId = Number(segment);

  return Number.isInteger(entryId) && entryId > 0 ? entryId : null;
};

export type CloudMagicianFormImage = CloudMagicianEditorImage;

export type CloudMagicianFormValue = {
  id: number;
  title: string;
  kind: CloudMagicianKind | "";
  side: CloudMagicianSide | "";
  sortOrder: number;
  copy: string;
  images: CloudMagicianFormImage[];
};

const imageGroupPosted = (formData: FormData, index: number) =>
  formData.has(`images[${index}].imageId`) ||
  formData.has(`images[${index}].url`) ||
  formData.has(`images[${index}].name`) ||
  formData.has(`images[${index}].imageFile`);

const parseKind = (value: string): CloudMagicianKind | "" =>
  (KINDS as ReadonlyArray<string>).includes(value)
    ? (value as CloudMagicianKind)
    : "";

const parseSide = (value: string): CloudMagicianSide | "" =>
  (SIDES as ReadonlyArray<string>).includes(value)
    ? (value as CloudMagicianSide)
    : "";

export const parseCloudMagicianForm = (
  formData: FormData,
): CloudMagicianFormValue => {
  const rawSortOrder = formData.get("sortOrder");
  const images: CloudMagicianFormImage[] = [];

  for (let index = 0; imageGroupPosted(formData, index); index += 1) {
    const rawImageId = getFormDataString(
      formData,
      `images[${index}].imageId`,
    ).trim();
    const rawUrl = getFormDataString(formData, `images[${index}].url`).trim();

    images.push({
      imageId: /^\d+$/.test(rawImageId) ? Number(rawImageId) : null,
      url: rawUrl === "" ? null : rawUrl,
      name: getFormDataString(formData, `images[${index}].name`).trim(),
    });
  }

  return {
    id: Number(getFormDataString(formData, "id") || "0"),
    title: getFormDataString(formData, "title"),
    kind: parseKind(getFormDataString(formData, "kind").trim()),
    side: parseSide(getFormDataString(formData, "side").trim()),
    sortOrder:
      typeof rawSortOrder === "string" && rawSortOrder.trim() !== ""
        ? Number(rawSortOrder)
        : Number.NaN,
    copy: getFormDataString(formData, "copy"),
    images,
  };
};

export const mergeCloudMagicianEntry = (
  current: CloudMagicianEditorValue,
  formValue: CloudMagicianFormValue,
): CloudMagicianEditorValue => ({
  ...current,
  entries: current.entries.map((entry) =>
    entry.id === formValue.id
      ? ({
          ...entry,
          title: formValue.title,
          kind: formValue.kind === "" ? entry.kind : formValue.kind,
          side: formValue.side === "" ? null : formValue.side,
          sortOrder: formValue.sortOrder,
          copy: formValue.copy,
          images: formValue.images,
        } satisfies CloudMagicianEditorEntry)
      : entry,
  ),
});

export const selectCloudMagicianEntry = (
  entries: ReadonlyArray<CloudMagicianEditorEntry>,
  entryId: number,
) => entries.find((entry) => entry.id === entryId) ?? null;

export const resizeCloudMagicianImages = (
  images: ReadonlyArray<CloudMagicianEditorImage>,
  kind: CloudMagicianKind,
): CloudMagicianEditorImage[] => {
  const wanted = cloudMagicianSlotCount(kind);
  const kept = images.slice(0, wanted);

  while (kept.length < wanted) {
    kept.push({ imageId: null, url: null, name: "" });
  }

  return kept;
};
