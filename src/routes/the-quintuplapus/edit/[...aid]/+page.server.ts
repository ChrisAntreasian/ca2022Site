import { error, fail, isHttpError, redirect } from "@sveltejs/kit";

import {
  isEditorUnlockedForRequest,
  requireEditorAccess,
} from "#lib/editing/core/session.server";
import { getFormDataString } from "#lib/form-data";
import {
  draftConflictMessage,
  readDraftGuard,
  refuseIfDraftChanged,
} from "#lib/editing/core/draftGuard.server";
import {
  mergeQuintuplapusEntry,
  parseQuintuplapusEditorParam,
  parseQuintuplapusForm,
  quintuplapusEditorPath,
  selectQuintuplapusEntry,
} from "#lib/editing/resources/quintuplapus/quintuplapus-editor";
import {
  toQuintuplapusEditorValue,
  type QuintuplapusEditorEntry,
  type QuintuplapusFile,
} from "#lib/editing/resources/quintuplapus/quintuplapus";
import {
  deleteQuintuplapusEntry,
  ensureQuintuplapusBaselineSnapshot,
  listQuintuplapusEditorHistoryVersions,
  persistQuintuplapusUpload,
  readQuintuplapusEditorSnapshotEntries,
  readQuintuplapusFile,
  replaceQuintuplapusEntryImage,
  restoreQuintuplapusEditorEntryFromSnapshot,
  saveQuintuplapusEditorValue,
  type RestoreQuintuplapusEditorEntryParams,
} from "#lib/editing/resources/quintuplapus/quintuplapus.server";

import type { SnapshotScope } from "#lib/dataStore.server";
import type { Actions, PageServerLoad } from "./$types";

const MAX_RESTORE_VERSIONS = 5;

const TIER_LABELS: Record<SnapshotScope, string> = {
  draft: "(draft)",
  live: "(published version)",
  legacy: "(pre-S3 copy)",
};

/** A version is named by a whole number of milliseconds - the same rule the stores name snapshot files by. */
const POSITIVE_INTEGER_RX = /^[1-9][0-9]*$/;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const parsePositiveInteger = (raw: string | null): number | null => {
  if (raw === null || !POSITIVE_INTEGER_RX.test(raw)) return null;

  const value = Number(raw);

  return Number.isSafeInteger(value) ? value : null;
};

const parseRestoreScope = (raw: string | null): SnapshotScope | null => {
  if (raw === "draft" || raw === "live" || raw === "legacy") return raw;

  return null;
};

const formatVersionLabel = (timestamp: number): string => {
  const stamp = new Date(timestamp);

  return `${stamp.getUTCDate()} ${MONTH_NAMES[stamp.getUTCMonth()]} ${stamp.getUTCFullYear()} at ${String(
    stamp.getUTCHours(),
  ).padStart(2, "0")}:${String(stamp.getUTCMinutes()).padStart(2, "0")}`;
};

/** The words a refusal is said in, whichever of the ways it failed. */
const RESTORE_REFUSAL_MESSAGE =
  "Nothing was restored: that version could not be read, or no longer holds that entry. Your current draft is unchanged.";

const RESTORE_READ_NOTE =
  "That version could not be read. Pick a version from the list below - nothing has been written to your draft.";

const RESTORE_NAME_NOTE =
  "A version to restore must be named by a timestamp and one of draft, live or legacy. Pick a version from the list below.";

const tierLabel = (scope: SnapshotScope) => TIER_LABELS[scope];

type RestoreVersionItem = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  href: string;
};

type RestoreEntryItem = {
  id: number;
  title: string;
  /** Whether the current draft still holds this entry (`will replace`) or lost it (`will bring back`). */
  willReplace: boolean;
};

type RestoreTarget = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  entries: RestoreEntryItem[];
};

type RestorePanel = {
  open: boolean;
  href: string;
  closeHref: string;
  versionsHref: string;
  actionHref: string;
  draftVersion: number;
  note: string | null;
  versions: RestoreVersionItem[];
  target: RestoreTarget | null;
};

type EditorStatus = { title: string; message: string };

const attemptQuintuplapusRestore = async (
  params: RestoreQuintuplapusEditorEntryParams,
): Promise<{ ok: true; file: QuintuplapusFile } | { ok: false }> => {
  try {
    return {
      ok: true,
      file: await restoreQuintuplapusEditorEntryFromSnapshot(params),
    };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `quintuplapus restore: ${params.scope} version refused`,
        err,
      );
    }

    return { ok: false };
  }
};

const buildRestorePanel = async ({
  url,
  entries,
  draftVersion,
}: {
  url: URL;
  entries: ReadonlyArray<QuintuplapusEditorEntry>;
  draftVersion: number;
}): Promise<RestorePanel> => {
  const editorPath = url.pathname;
  const panel: RestorePanel = {
    open: false,
    href: `${editorPath}?restore=1`,
    closeHref: editorPath,
    versionsHref: `${editorPath}?restore=1`,
    actionHref: `${editorPath}?/restore`,
    draftVersion,
    note: null,
    versions: [],
    target: null,
  };

  // `?restore` is a sentinel meaning "this dialog is open", and its value is never read. Every control that
  // opens it writes `?restore=1`, so parsing the value as a version number is how a timestamp from 1970 would
  // arrive at a store - which is why the versions step 2 is named by its own `restoreVersion` parameter.
  if (!url.searchParams.has("restore")) return panel;

  panel.open = true;

  panel.versions = [
    ...(await listQuintuplapusEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
  ]
    .sort((left, right) => right.timestamp - left.timestamp)
    .slice(0, MAX_RESTORE_VERSIONS)
    .map((version) => ({
      timestamp: version.timestamp,
      scope: version.scope,
      dateLabel: formatVersionLabel(version.timestamp),
      tierLabel: tierLabel(version.scope),
      href: `${editorPath}?restore=1&restoreVersion=${version.timestamp}&restoreScope=${version.scope}`,
    }));

  const namedVersion =
    url.searchParams.has("restoreVersion") ||
    url.searchParams.has("restoreScope");

  if (!namedVersion) return panel;

  const timestamp = parsePositiveInteger(
    url.searchParams.get("restoreVersion"),
  );
  const scope = parseRestoreScope(url.searchParams.get("restoreScope"));

  if (timestamp === null || scope === null) {
    // Refused here, out loud: a version number that is not a whole number, or a tier that is not one of the
    // three, is never sent to the seam - and reading nothing is what keeps a hand-edited link harmless.
    panel.note = RESTORE_NAME_NOTE;

    return panel;
  }

  try {
    const snapshotEntries = await readQuintuplapusEditorSnapshotEntries(
      scope,
      timestamp,
    );
    const currentIds = new Set(entries.map((entry) => entry.id));

    panel.target = {
      timestamp,
      scope,
      dateLabel: formatVersionLabel(timestamp),
      tierLabel: tierLabel(scope),
      entries: snapshotEntries.map((entry) => ({
        id: entry.id,
        title: entry.title,
        willReplace: currentIds.has(entry.id),
      })),
    };

    return panel;
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `quintuplapus restore: could not read ${scope} version`,
        err,
      );
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const buildEditorStatus = (
  url: URL,
  entries: ReadonlyArray<QuintuplapusEditorEntry>,
): EditorStatus | null => {
  if (url.searchParams.get("deleted") === "1") {
    return {
      title: "Quintuplapus entry deleted",
      message: "Quintuplapus entry deleted.",
    };
  }

  if (url.searchParams.get("saved") === "1") {
    return {
      title: "Quintuplapus entry saved",
      message: "Quintuplapus entry saved.",
    };
  }

  if (url.searchParams.has("restore-failed")) {
    return { title: "Nothing restored", message: RESTORE_REFUSAL_MESSAGE };
  }

  return buildRestoreStatus(url, entries);
};

const buildRestoreStatus = (
  url: URL,
  entries: ReadonlyArray<QuintuplapusEditorEntry>,
): EditorStatus | null => {
  const rawTimestamp = url.searchParams.get("restored");

  if (rawTimestamp === null) return null;

  const timestamp = parsePositiveInteger(rawTimestamp);
  const entryId = parsePositiveInteger(url.searchParams.get("entry"));

  if (timestamp === null || entryId === null) return null;

  const scope = parseRestoreScope(url.searchParams.get("scope"));
  const title = entries.find((entry) => entry.id === entryId)?.title?.trim();
  const tier = scope === null ? "" : ` ${tierLabel(scope)}`;

  return {
    title: "Restore complete",
    message: `Restored ${
      title ? `"${title}"` : "a Quintuplapus entry"
    } from the version saved ${formatVersionLabel(timestamp)}${tier}.`,
  };
};
export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  const file = await readQuintuplapusFile();
  await ensureQuintuplapusBaselineSnapshot(file);
  const value = toQuintuplapusEditorValue(file);
  const fallbackEntryId = value.entries[0]?.id ?? 0;
  const parsedEntryId = parseQuintuplapusEditorParam(params.aid);
  const entryId = parsedEntryId ?? fallbackEntryId;
  const selectedEntry = selectQuintuplapusEntry(value.entries, entryId);

  if (!selectedEntry) {
    throw error(404, "Quintuplapus entry not found.");
  }

  const status = buildEditorStatus(url, value.entries);
  const restore = await buildRestorePanel({
    url,
    entries: value.entries,
    // The draft this restore would replace, and the number T9's guard compares the restore form's own
    // `draftVersion` against. A `0` is a legal value: it names a copy this key has never written.
    draftVersion: file.timestamp,
  });

  return {
    // T9: the copy this whole page was built from, named once here and carried by every form the page offers -
    // the save form, the delete control inside it, and both restore forms in the picker. An action handed back
    // unchanged is an action that has not been overtaken.
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    restore,
    editor: {
      key: "the-quintuplapus",
      label: "The Quintuplapus",
    },
    categoryTitle: value.categoryTitle,
    entries: value.entries,
    selectedEntry,
  };
};

export const actions: Actions = {
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const file = await readQuintuplapusFile();
    const current = toQuintuplapusEditorValue(file);
    const formData = await request.formData();
    const formValue = parseQuintuplapusForm(formData);
    const redirectTo = getFormDataString(formData, "redirectTo").trim();
    const candidate = mergeQuintuplapusEntry(current, formValue);
    // The editor's own text, named once so every failure this action can return hands it back - the draft
    // conflict below included.
    const submittedValues = {
      ...selectQuintuplapusEntry(candidate.entries, formValue.id),
      categoryTitle: candidate.categoryTitle,
    };

    if (
      !candidate.categoryTitle.trim() ||
      candidate.entries.some(
        (entry) =>
          !entry.title.trim() ||
          !entry.description.trim() ||
          !entry.createdDate.trim() ||
          !entry.medium.trim() ||
          Number.isNaN(entry.sortOrder),
      )
    ) {
      return fail(400, {
        action: "save",
        message:
          "Please provide category title, entry title, description, created date, medium, and numeric sort order.",
        values: submittedValues,
      });
    }

    // T9: the draft this form was built from, against the draft this action found in the store. The comparison
    // is made before any upload and before any write, so a conflict costs nothing: no image is persisted, no
    // baseline is filed, no draft is rewritten.
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: file.timestamp,
      message: draftConflictMessage("save"),
    });

    if (refusal) {
      return fail(refusal.status, {
        action: "save",
        message: refusal.message,
        values: submittedValues,
        conflict: true,
      });
    }

    const saved = await saveQuintuplapusEditorValue(
      candidate,
      new Date(),
      file,
    );

    const imageRaw = formData.get("imageFile");
    const imageFile =
      imageRaw instanceof File && imageRaw.size > 0 ? imageRaw : null;

    if (imageFile) {
      const uploaded = await persistQuintuplapusUpload(imageFile);
      await replaceQuintuplapusEntryImage(saved, formValue.id, uploaded);
    }

    const destination =
      redirectTo || quintuplapusEditorPath(formValue.id, formValue.title);

    throw redirect(303, `${destination}?saved=1`);
  },
  delete: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const source = await readQuintuplapusFile();
    const current = toQuintuplapusEditorValue(source);
    const formData = await request.formData();
    const entryId = Number(getFormDataString(formData, "id") || "0");

    if (!Number.isInteger(entryId) || entryId <= 0) {
      return fail(400, {
        action: "delete",
        message: "Please select a saved entry before deleting.",
      });
    }

    if (!current.entries.some((entry) => entry.id === entryId)) {
      throw error(404, "Quintuplapus entry not found.");
    }

    if (current.entries.length <= 1) {
      return fail(400, {
        action: "delete",
        message: "The final Quintuplapus entry cannot be deleted.",
      });
    }

    const updated = await deleteQuintuplapusEntry(entryId, new Date(), source);
    const nextEntry = toQuintuplapusEditorValue(updated).entries[0];

    if (!nextEntry) {
      throw error(500, "No Quintuplapus entries remain after delete.");
    }

    throw redirect(
      303,
      `${quintuplapusEditorPath(nextEntry.id, nextEntry.title)}?deleted=1`,
    );
  },
  restore: async ({ cookies, request, url }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const scope = parseRestoreScope(
      getFormDataString(formData, "scope").trim(),
    );
    const timestamp = parsePositiveInteger(
      getFormDataString(formData, "timestamp").trim(),
    );
    const entryId = parsePositiveInteger(
      getFormDataString(formData, "entryId").trim(),
    );
    if (scope === null || timestamp === null || entryId === null) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    // T9 guard: the draft this restore was built from, against the draft the store holds now -
    // read before anything is written, so a refused restore writes and files nothing.
    let current: number;

    try {
      current = (await readQuintuplapusFile()).timestamp;
    } catch (err) {
      console.error(
        `quintuplapus restore: no draft to compare the posted version with`,
        err,
      );
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current,
      message: draftConflictMessage("restore"),
    });

    if (refusal) {
      return fail(refusal.status, {
        action: "restore",
        message: refusal.message,
        conflict: true,
      });
    }

    const restored = await attemptQuintuplapusRestore({
      scope,
      timestamp,
      entryId,
    });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const heldEntry = toQuintuplapusEditorValue(restored.file).entries.find(
      (entry) => entry.id === entryId,
    );

    if (!heldEntry) {
      throw error(500, "Restored Quintuplapus entry not found.");
    }

    throw redirect(
      303,
      `${quintuplapusEditorPath(heldEntry.id, heldEntry.title)}?restored=${timestamp}&entry=${entryId}&scope=${scope}`,
    );
  },
};
