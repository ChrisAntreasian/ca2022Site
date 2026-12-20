import { fail } from "@sveltejs/kit";
import { getFormDataString } from "#lib/form-data";

const DRAFT_VERSION_RX = /^(0|[1-9][0-9]*)$/;

export const OVERWRITE_FIELD = "overwrite";

const DRAFT_CONFLICT_MESSAGES: Record<
  "save" | "restore" | "delete" | "release",
  string
> = {
  save: "The draft this form was built from is no longer the draft the store holds: something else saved while this page was open. Nothing was saved, and the text you typed is still in this form. Reload this page, copy your work out of this form into the newer draft and save it there, or tick the box this page shows and save, which writes your copy over the newer draft on purpose.",
  restore:
    "The draft this page was built from is no longer the draft the store holds: something else saved while this page was open. Nothing was restored, and your current draft is unchanged. Reload this page, then open the version you want out of the newer draft's own saved-version list.",
  delete:
    "The draft this form was built from is no longer the draft the store holds: something else saved while this page was open. Nothing was deleted, and the entry is still in this list. Reload this page to see the newer draft, or tick the box this page shows and delete, which removes the entry from the newer draft on purpose.",
  release:
    "The draft this page was built from is no longer the draft the store holds: something else saved while this page was open. Nothing was released, and the live site still shows the version it had before. Reload this page to see the newer draft, or tick the box this page shows and release, which publishes the newer draft on purpose.",
};

export const draftConflictMessage = (
  kind: keyof typeof DRAFT_CONFLICT_MESSAGES,
): string => DRAFT_CONFLICT_MESSAGES[kind];

/** Read a `draftVersion` form value as the number the page that built the form was holding. */
export const parseDraftVersion = (raw: string | null): number | null => {
  if (raw === null || !DRAFT_VERSION_RX.test(raw)) return null;

  const value = Number(raw);

  return Number.isSafeInteger(value) ? value : null;
};

export const readDraftGuard = (
  formData: FormData,
): { submitted: number | null; overwrite: boolean } => ({
  submitted: parseDraftVersion(
    getFormDataString(formData, "draftVersion").trim() === ""
      ? null
      : getFormDataString(formData, "draftVersion").trim(),
  ),
  overwrite: getFormDataString(formData, OVERWRITE_FIELD) === "true",
});

export const draftChangedSince = (
  submittedVersion: number | null,
  currentVersion: number | null,
): boolean =>
  submittedVersion === null ||
  currentVersion === null ||
  submittedVersion !== currentVersion;

export type DraftGuardRefusal = { status: number; message: string };

export const refuseIfDraftChanged = ({
  submitted,
  current,
  overwrite,
  message,
}: {
  submitted: number | null;
  current: number | null;
  overwrite: boolean;
  message: string;
}): DraftGuardRefusal | null => {
  if (overwrite) return null;

  if (!draftChangedSince(submitted, current)) return null;

  return { status: 409, message };
};

export const refuseDraftGuard = ({
  formData,
  current,
  message,
  action,
}: {
  formData: FormData;
  current: number | null;
  message: string;
  action: string;
}) => {
  const refusal = refuseIfDraftChanged({
    ...readDraftGuard(formData),
    current,
    message,
  });

  return refusal
    ? fail(refusal.status, {
        action,
        message: refusal.message,
        conflict: true,
      })
    : null;
};
