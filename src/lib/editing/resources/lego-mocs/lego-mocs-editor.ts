import { getFormDataString } from "#lib/form-data";

import type { LegoMocsEditorEntry, LegoMocsEditorValue } from "./lego-mocs";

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

export type LegoMocsFormValue = {
  id: number;
  title: string;
  sortOrder: number;
};

export const parseLegoMocsForm = (formData: FormData): LegoMocsFormValue => {
  const rawSortOrder = formData.get("sortOrder");

  return {
    id: Number(getFormDataString(formData, "id") || "0"),
    title: getFormDataString(formData, "title"),
    sortOrder:
      typeof rawSortOrder === "string" && rawSortOrder.trim() !== ""
        ? Number(rawSortOrder)
        : Number.NaN,
  };
};

export type LegoMocImageDescriptionsForm = {
  byImageId: Array<{ imageId: number; description: string }>;
  stagedDescriptions: string[];
};

export const parseLegoMocImageDescriptions = (
  formData: FormData,
): LegoMocImageDescriptionsForm => {
  const byImageId: Array<{ imageId: number; description: string }> = [];
  const staged: Array<{ index: number; description: string }> = [];

  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("imageDescriptions[")) {
      continue;
    }

    const inner = key.slice("imageDescriptions[".length, -1).trim();
    const description = String(value).trim();

    if (/^\d+$/.test(inner)) {
      byImageId.push({ imageId: Number(inner), description });
      continue;
    }

    const stagedMatch = /^staged-(\d+)$/.exec(inner);

    if (stagedMatch) {
      staged.push({ index: Number(stagedMatch[1]), description });
    }
  }

  staged.sort((left, right) => left.index - right.index);

  return {
    byImageId,
    stagedDescriptions: staged.map((entry) => entry.description),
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
        } satisfies LegoMocsEditorEntry)
      : entry,
  ),
});

export const selectLegoMocEntry = (
  entries: ReadonlyArray<LegoMocsEditorEntry>,
  entryId: number,
) => entries.find((entry) => entry.id === entryId) ?? null;
