import { getFormDataString } from "#lib/form-data";

import type {
  CloudMagicianPrelimEditorEntry,
  CloudMagicianPrelimsEditorValue,
} from "./cloud-magician-prelims";

export type {
  CloudMagicianPrelimEditorEntry,
  CloudMagicianPrelimsEditorValue,
} from "./cloud-magician-prelims";

export const cloudMagicianPrelimsEditorPath = (entryId: number) =>
  `/the-cloud-magician/prelims/edit/${entryId}`;

export const parseCloudMagicianPrelimsEditorParam = (param?: string) => {
  if (!param) {
    return null;
  }

  const [segment] = param.split("/");
  const entryId = Number(segment);

  return Number.isInteger(entryId) && entryId > 0 ? entryId : null;
};

export const parseCloudMagicianPrelimsForm = (formData: FormData) => {
  const rawSortOrder = formData.get("sortOrder");

  return {
    id: Number(getFormDataString(formData, "id") || "0"),
    description: getFormDataString(formData, "description"),
    // An empty field posts NaN, which the save action refuses - a position is required even when
    // the description is not.
    sortOrder:
      typeof rawSortOrder === "string" && rawSortOrder.trim() !== ""
        ? Number(rawSortOrder)
        : Number.NaN,
  };
};

export const mergeCloudMagicianPrelimsEntry = (
  current: CloudMagicianPrelimsEditorValue,
  formValue: ReturnType<typeof parseCloudMagicianPrelimsForm>,
): CloudMagicianPrelimsEditorValue => ({
  ...current,
  entries: current.entries.map((entry) =>
    entry.id === formValue.id
      ? ({
          ...entry,
          description: formValue.description,
          sortOrder: formValue.sortOrder,
        } satisfies CloudMagicianPrelimEditorEntry)
      : entry,
  ),
});

export const selectCloudMagicianPrelimsEntry = (
  entries: ReadonlyArray<CloudMagicianPrelimEditorEntry>,
  entryId: number,
) => entries.find((entry) => entry.id === entryId) ?? null;
