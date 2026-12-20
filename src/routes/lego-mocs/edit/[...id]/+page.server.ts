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
  legoMocsEditorPath,
  mergeLegoMocEntry,
  parseLegoMocsEditorParam,
  parseLegoMocsForm,
  selectLegoMocEntry,
} from "#lib/editing/resources/lego-mocs/lego-mocs-editor";
import {
  toLegoMocsEditorValue,
  type LegoMocsEditorEntry,
  type LegoMocsFile,
} from "#lib/editing/resources/lego-mocs/lego-mocs";
import {
  createLegoMocEntry,
  deleteLegoMocEntry,
  ensureLegoMocsBaselineSnapshot,
  fillLegoMocEntryImageSlot,
  listLegoMocsEditorHistoryVersions,
  persistLegoMocUpload,
  readLegoMocsDraftFile,
  readLegoMocsEditorSnapshotEntries,
  readLegoMocsFile,
  restoreLegoMocsEditorEntryFromSnapshot,
  saveLegoMocsEditorValue,
  type RestoreLegoMocsEditorEntryParams,
} from "#lib/editing/resources/lego-mocs/lego-mocs.server";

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

const isRealDate = (value: string) => {
  const exact = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (!exact) {
    return false;
  }

  const [, year, month, day] = exact;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));

  return (
    parsed.getFullYear() === Number(year) &&
    parsed.getMonth() === Number(month) - 1 &&
    parsed.getDate() === Number(day)
  );
};

const attemptLegoMocsRestore = async (
  params: RestoreLegoMocsEditorEntryParams,
): Promise<{ ok: true; file: LegoMocsFile } | { ok: false }> => {
  try {
    return {
      ok: true,
      file: await restoreLegoMocsEditorEntryFromSnapshot(params),
    };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(`lego-mocs restore: ${params.scope} version refused`, err);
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
  entries: ReadonlyArray<LegoMocsEditorEntry>;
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
    ...(await listLegoMocsEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshotEntries = await readLegoMocsEditorSnapshotEntries(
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
      console.error(`lego-mocs restore: could not read ${scope} version`, err);
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const buildEditorStatus = (
  url: URL,
  entries: ReadonlyArray<LegoMocsEditorEntry>,
): EditorStatus | null => {
  if (url.searchParams.get("deleted") === "1") {
    return {
      title: "Lego moc deleted",
      message: "Lego moc deleted.",
    };
  }

  if (url.searchParams.get("saved") === "1") {
    return {
      title: "Lego moc saved",
      message: "Lego moc saved.",
    };
  }

  if (url.searchParams.has("restore-failed")) {
    return { title: "Nothing restored", message: RESTORE_REFUSAL_MESSAGE };
  }

  return buildRestoreStatus(url, entries);
};

const buildRestoreStatus = (
  url: URL,
  entries: ReadonlyArray<LegoMocsEditorEntry>,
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
      title ? `"${title}"` : "a Lego moc"
    } from the version saved ${formatVersionLabel(timestamp)}${tier}.`,
  };
};

export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  // Before this key's first write there is no draft record at all: the editor opens on the skeleton the
  // bundled fallback carries, which is an empty entry list and the create control, not a 500.
  const file = await readLegoMocsDraftFile();
  await ensureLegoMocsBaselineSnapshot(file);
  const value = toLegoMocsEditorValue(file);
  const fallbackEntryId = value.entries[0]?.id ?? 0;
  const parsedEntryId = parseLegoMocsEditorParam(params.id);
  const entryId = parsedEntryId ?? fallbackEntryId;
  const selectedEntry = selectLegoMocEntry(value.entries, entryId);

  if (!selectedEntry && value.entries.length > 0) {
    throw error(404, "Lego moc not found.");
  }

  const status = buildEditorStatus(url, value.entries);
  const restore = await buildRestorePanel({
    url,
    entries: value.entries,
    // The draft this restore would replace, and the number the guard compares the restore form's own
    // `draftVersion` against. A `0` is a legal value: it names a copy this key has never written.
    draftVersion: file.timestamp,
  });

  return {
    // The copy this whole page was built from, named once here and carried by every form the page offers - the
    // save form, the delete control inside it, and both restore forms in the picker.
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    restore,
    editor: {
      key: "lego-mocs",
      label: "Lego Mocs",
    },
    entries: value.entries,
    selectedEntry,
  };
};

export const actions: Actions = {
  create: async ({ cookies }) => {
    requireEditorAccess(cookies);

    const entryId = await createLegoMocEntry(new Date());

    if (!entryId) {
      throw error(500, "Could not create a Lego moc entry.");
    }

    throw redirect(303, `${legoMocsEditorPath(entryId)}?saved=1`);
  },
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const file = await readLegoMocsFile();
    const current = toLegoMocsEditorValue(file);
    const formData = await request.formData();
    const formValue = parseLegoMocsForm(formData);
    const redirectTo = getFormDataString(formData, "redirectTo").trim();
    const candidate = mergeLegoMocEntry(current, formValue);
    // The editor's own text, named once so every failure this action can return hands it back - the draft
    // conflict below included.
    const submittedValues = selectLegoMocEntry(candidate.entries, formValue.id);

    if (
      candidate.entries.some(
        (entry) =>
          !entry.title.trim() ||
          Number.isNaN(entry.sortOrder) ||
          entry.images.some((image) => !isRealDate(image.date)),
      )
    ) {
      return fail(400, {
        action: "save",
        message:
          "Please provide a title, a numeric position, and a real YYYY-MM-DD date for every image.",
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

    let saved = await saveLegoMocsEditorValue(candidate, new Date(), file);

    // One upload per image group, each landing in the slot its own hidden fields name: an existing image
    // replaces its media, a new group fills the empty slot the save just wrote.
    for (let index = 0; index < formValue.images.length; index += 1) {
      const rawFile = formData.get(`images[${index}].imageFile`);

      if (!(rawFile instanceof File) || rawFile.size === 0) {
        continue;
      }

      const uploaded = await persistLegoMocUpload(rawFile, new Date());

      saved = await fillLegoMocEntryImageSlot(
        saved,
        formValue.id,
        {
          imageId: formValue.images[index]?.imageId ?? null,
          url: formValue.images[index]?.url ?? null,
        },
        uploaded,
      );
    }

    const destination = redirectTo || legoMocsEditorPath(formValue.id);

    throw redirect(303, `${destination}?saved=1`);
  },
  delete: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const source = await readLegoMocsFile();
    const current = toLegoMocsEditorValue(source);
    const formData = await request.formData();
    const entryId = Number(getFormDataString(formData, "id") || "0");

    if (!Number.isInteger(entryId) || entryId <= 0) {
      return fail(400, {
        action: "delete",
        message: "Please select a saved entry before deleting.",
      });
    }

    if (!current.entries.some((entry) => entry.id === entryId)) {
      throw error(404, "Lego moc not found.");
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

    const updated = await deleteLegoMocEntry(entryId, new Date(), source);
    const nextEntry = toLegoMocsEditorValue(updated).entries[0];

    if (!nextEntry) {
      // The last entry can go: an empty gallery is a legal state this key was built to render.
      throw redirect(303, "/lego-mocs/edit?deleted=1");
    }

    throw redirect(303, `${legoMocsEditorPath(nextEntry.id)}?deleted=1`);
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
      current = (await readLegoMocsFile()).timestamp;
    } catch (err) {
      console.error(
        `lego-mocs restore: no draft to compare the posted version with`,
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

    const restored = await attemptLegoMocsRestore({
      scope,
      timestamp,
      entryId,
    });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const heldEntry = toLegoMocsEditorValue(restored.file).entries.find(
      (entry) => entry.id === entryId,
    );

    if (!heldEntry) {
      throw error(500, "Restored Lego moc not found.");
    }

    throw redirect(
      303,
      `${legoMocsEditorPath(heldEntry.id)}?restored=${timestamp}&entry=${entryId}&scope=${scope}`,
    );
  },
};
