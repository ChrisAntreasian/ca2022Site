import { getFormDataString } from "#lib/form-data";

import type {
  LegoMocsEditorEntry,
  LegoMocsEditorImage,
  LegoMocsEditorValue,
} from "./lego-mocs";

export const legoMocsEditorPath = (entryId: number) =>
  `/lego-mocs/edit/${entryId}`;

export const parseLegoMocsEditorParam = (param?: string) => {
  if (!param) {
    return null;
  }

  const [segment] = param.split("/");
  const entryId = Number(segment);

  return Number.isInteger(entryId) && entryId > 0 ? entryId : null;
};

export type LegoMocsFormImage = LegoMocsEditorImage;

export type LegoMocsFormValue = {
  id: number;
  title: string;
  sortOrder: number;
  images: LegoMocsFormImage[];
};

/** A group is in the form when any of its fields is; the loop stops at the first group that is wholly absent. */
const imageGroupPosted = (formData: FormData, index: number) =>
  formData.has(`images[${index}].date`) ||
  formData.has(`images[${index}].imageId`) ||
  formData.has(`images[${index}].url`) ||
  formData.has(`images[${index}].imageFile`);

export const parseLegoMocsForm = (formData: FormData): LegoMocsFormValue => {
  const rawSortOrder = formData.get("sortOrder");
  const images: LegoMocsFormImage[] = [];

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
      date: getFormDataString(formData, `images[${index}].date`).trim(),
      description: getFormDataString(
        formData,
        `images[${index}].description`,
      ).trim(),
    });
  }

  return {
    id: Number(getFormDataString(formData, "id") || "0"),
    title: getFormDataString(formData, "title"),
    sortOrder:
      typeof rawSortOrder === "string" && rawSortOrder.trim() !== ""
        ? Number(rawSortOrder)
        : Number.NaN,
    images,
  };
};

export const mergeLegoMocEntry = (
  current: LegoMocsEditorValue,
  formValue: LegoMocsFormValue,
): LegoMocsEditorValue => ({
  ...current,
  entries: current.entries.map((entry) =>
    entry.id === formValue.id
      ? ({
          ...entry,
          title: formValue.title,
          sortOrder: formValue.sortOrder,
          images: formValue.images,
        } satisfies LegoMocsEditorEntry)
      : entry,
  ),
});

export const selectLegoMocEntry = (
  entries: ReadonlyArray<LegoMocsEditorEntry>,
  entryId: number,
) => entries.find((entry) => entry.id === entryId) ?? null;
