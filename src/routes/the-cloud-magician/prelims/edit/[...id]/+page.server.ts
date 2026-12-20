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
  cloudMagicianPrelimsEditorPath,
  mergeCloudMagicianPrelimsEntry,
  parseCloudMagicianPrelimsEditorParam,
  parseCloudMagicianPrelimsForm,
  selectCloudMagicianPrelimsEntry,
} from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims-editor";
import {
  cloudMagicianPrelimsEditorDefinition,
  toCloudMagicianPrelimsEditorValue,
  type CloudMagicianPrelimsFile,
} from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";
import {
  createCloudMagicianPrelimEntry,
  deleteCloudMagicianPrelimEntry,
  ensureCloudMagicianPrelimsBaselineSnapshot,
  listCloudMagicianPrelimsEditorHistoryVersions,
  persistCloudMagicianPrelimUpload,
  readCloudMagicianPrelimsDraftFile,
  readCloudMagicianPrelimsEditorSnapshotEntries,
  readCloudMagicianPrelimsFile,
  replaceCloudMagicianPrelimEntryImage,
  restoreCloudMagicianPrelimsEditorEntryFromSnapshot,
  saveCloudMagicianPrelimsEditorValue,
  type RestoreCloudMagicianPrelimsEditorEntryParams,
} from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims.server";

import {
  formatVersionLabel,
  MAX_RESTORE_VERSIONS,
  parsePositiveInteger,
  parseRestoreScope,
  RESTORE_NAME_NOTE,
  RESTORE_READ_NOTE,
  tierLabel,
} from "#lib/editing/core/restoreFormat";
import type { SnapshotScope } from "#lib/dataStore.server";
import type { Actions, PageServerLoad } from "./$types";

const RESTORE_REFUSAL_MESSAGE =
  "Nothing was restored: that version could not be read, or no longer holds that entry. Your current draft is unchanged.";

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

const attemptPrelimsRestore = async (
  params: RestoreCloudMagicianPrelimsEditorEntryParams,
): Promise<{ ok: true; file: CloudMagicianPrelimsFile } | { ok: false }> => {
  try {
    return {
      ok: true,
      file: await restoreCloudMagicianPrelimsEditorEntryFromSnapshot(params),
    };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `cloud-magician-prelims restore: ${params.scope} version refused`,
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
  entries: ReadonlyArray<{
    id: number;
    description: string;
  }>;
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

  if (!url.searchParams.has("restore")) return panel;

  panel.open = true;

  panel.versions = [
    ...(await listCloudMagicianPrelimsEditorHistoryVersions(
      MAX_RESTORE_VERSIONS,
    )),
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
    panel.note = RESTORE_NAME_NOTE;

    return panel;
  }

  try {
    const snapshotEntries = await readCloudMagicianPrelimsEditorSnapshotEntries(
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
        title: entry.description.trim() || `Prelim ${entry.id}`,
        willReplace: currentIds.has(entry.id),
      })),
    };

    return panel;
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `cloud-magician-prelims restore: could not read ${scope} version`,
        err,
      );
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const buildEditorStatus = (url: URL): EditorStatus | null => {
  if (url.searchParams.get("deleted") === "1") {
    return {
      title: "Prelim deleted",
      message: "Prelim deleted.",
    };
  }

  if (url.searchParams.get("saved") === "1") {
    return {
      title: "Prelim saved",
      message: "Prelim saved.",
    };
  }

  if (url.searchParams.has("restore-failed")) {
    return { title: "Nothing restored", message: RESTORE_REFUSAL_MESSAGE };
  }

  return buildRestoreStatus(url);
};

const buildRestoreStatus = (url: URL): EditorStatus | null => {
  const rawTimestamp = url.searchParams.get("restored");

  if (rawTimestamp === null) return null;

  const timestamp = parsePositiveInteger(rawTimestamp);
  const entryId = parsePositiveInteger(url.searchParams.get("entry"));

  if (timestamp === null || entryId === null) return null;

  const scope = parseRestoreScope(url.searchParams.get("scope"));
  const tier = scope === null ? "" : ` ${tierLabel(scope)}`;

  return {
    title: "Restore complete",
    message: `Restored a prelim from the version saved ${formatVersionLabel(
      timestamp,
    )}${tier}.`,
  };
};

export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  // Before this key's first write there is no draft record at all - on local disk an ENOENT, in the
  // bucket a NoSuchKey for a key never seeded: the editor opens on the empty skeleton the draft
  // reader returns, with the create control, not a 500.
  const file = await readCloudMagicianPrelimsDraftFile();
  await ensureCloudMagicianPrelimsBaselineSnapshot(file);
  const value = toCloudMagicianPrelimsEditorValue(file);
  const fallbackEntryId = value.entries[0]?.id ?? 0;
  const parsedEntryId = parseCloudMagicianPrelimsEditorParam(params.id);
  const entryId = parsedEntryId ?? fallbackEntryId;
  const selectedEntry = selectCloudMagicianPrelimsEntry(value.entries, entryId);

  if (!selectedEntry && value.entries.length > 0) {
    throw error(404, "Prelim not found.");
  }

  const status = buildEditorStatus(url);
  const restore = await buildRestorePanel({
    url,
    entries: value.entries,
    // The draft this restore would replace, and the number the guard compares the restore form's own
    // `draftVersion` against. A `0` is a legal value: it names a copy this key has never written.
    draftVersion: file.timestamp,
  });

  return {
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    restore,
    editor: {
      key: cloudMagicianPrelimsEditorDefinition.key,
      label: cloudMagicianPrelimsEditorDefinition.label,
    },
    entries: value.entries,
    selectedEntry,
  };
};

// A form-controlled redirect target may only send the editor somewhere on this site: a
// protocol-relative or absolute value would turn a save into an open redirect.
const savedDestination = (redirectTo: string, fallback: string) => {
  const target =
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/\\")
      ? redirectTo
      : fallback;

  return `${target}${target.includes("?") ? "&" : "?"}saved=1`;
};

export const actions: Actions = {
  create: async ({ cookies }) => {
    requireEditorAccess(cookies);

    const entryId = await createCloudMagicianPrelimEntry(new Date());

    if (!entryId) {
      throw error(500, "Could not create a prelim entry.");
    }

    throw redirect(303, `${cloudMagicianPrelimsEditorPath(entryId)}?saved=1`);
  },
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const file = await readCloudMagicianPrelimsFile();
    const current = toCloudMagicianPrelimsEditorValue(file);
    const formData = await request.formData();
    const formValue = parseCloudMagicianPrelimsForm(formData);
    const redirectTo = getFormDataString(formData, "redirectTo").trim();
    const candidate = mergeCloudMagicianPrelimsEntry(current, formValue);
    const submittedValues = selectCloudMagicianPrelimsEntry(
      candidate.entries,
      formValue.id,
    );

    // The description is optional; the position is the one field a prelim cannot be saved without.
    if (Number.isNaN(formValue.sortOrder)) {
      return fail(400, {
        action: "save",
        message: "Please provide a numeric position for the prelim.",
        values: submittedValues,
      });
    }

    // The draft this form was built from, against the draft this action found in the store. The comparison is
    // made before any upload or write, so a conflict costs nothing: nothing is persisted, filed or rewritten.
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

    const saved = await saveCloudMagicianPrelimsEditorValue(
      candidate,
      new Date(),
      file,
    );

    // One image per prelim: an uploaded file replaces the entry's current image, and nothing is
    // uploaded when the form carried no new file.
    const imageRaw = formData.get("imageFile");
    const imageFile =
      imageRaw instanceof File && imageRaw.size > 0 ? imageRaw : null;

    if (imageFile) {
      const uploaded = await persistCloudMagicianPrelimUpload(imageFile);
      await replaceCloudMagicianPrelimEntryImage(saved, formValue.id, uploaded);
    }

    throw redirect(
      303,
      savedDestination(
        redirectTo,
        cloudMagicianPrelimsEditorPath(formValue.id),
      ),
    );
  },
  delete: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const source = await readCloudMagicianPrelimsFile();
    const current = toCloudMagicianPrelimsEditorValue(source);
    const formData = await request.formData();
    const entryId = Number(getFormDataString(formData, "id") || "0");

    if (!Number.isInteger(entryId) || entryId <= 0) {
      return fail(400, {
        action: "delete",
        message: "Please select a saved entry before deleting.",
      });
    }

    if (!current.entries.some((entry) => entry.id === entryId)) {
      throw error(404, "Prelim not found.");
    }

    // The delete button sits inside the save form, so this post carries the page's draft stamp too:
    // compare it against the draft the store holds before any delete write, and refuse with the save
    // action's own 409 shape when they disagree.
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: source.timestamp,
      message: draftConflictMessage("delete"),
    });

    if (refusal) {
      return fail(refusal.status, {
        action: "delete",
        message: refusal.message,
        conflict: true,
      });
    }

    const updated = await deleteCloudMagicianPrelimEntry(
      entryId,
      new Date(),
      source,
    );
    const nextEntry = toCloudMagicianPrelimsEditorValue(updated).entries[0];

    if (!nextEntry) {
      // The last prelim can go: an empty gallery is a legal state this key was built to render.
      throw redirect(303, "/the-cloud-magician/prelims/edit?deleted=1");
    }

    throw redirect(
      303,
      `${cloudMagicianPrelimsEditorPath(nextEntry.id)}?deleted=1`,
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

    // The draft this restore was built from, against the draft the store holds now - read before anything is
    // written, so a refused restore writes and files nothing.
    let current: number;

    try {
      current = (await readCloudMagicianPrelimsFile()).timestamp;
    } catch (err) {
      console.error(
        `cloud-magician-prelims restore: no draft to compare the posted version with`,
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

    const restored = await attemptPrelimsRestore({
      scope,
      timestamp,
      entryId,
    });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const heldEntry = toCloudMagicianPrelimsEditorValue(
      restored.file,
    ).entries.find((entry) => entry.id === entryId);

    if (!heldEntry) {
      throw error(500, "Restored prelim not found.");
    }

    throw redirect(
      303,
      `${cloudMagicianPrelimsEditorPath(heldEntry.id)}?restored=${timestamp}&entry=${entryId}&scope=${scope}`,
    );
  },
};
