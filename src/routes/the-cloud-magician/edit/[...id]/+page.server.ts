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
  cloudMagicianEditorPath,
  mergeCloudMagicianEntry,
  parseCloudMagicianEditorParam,
  parseCloudMagicianForm,
  selectCloudMagicianEntry,
} from "#lib/editing/resources/cloud-magician/cloud-magician-editor";
import {
  cloudMagicianSlotCount,
  toCloudMagicianEditorValue,
  validateCloudMagicianEntry,
  type CloudMagicianEditorEntry,
  type CloudMagicianFile,
} from "#lib/editing/resources/cloud-magician/cloud-magician";
import {
  createCloudMagicianEntry,
  deleteCloudMagicianEntry,
  ensureCloudMagicianBaselineSnapshot,
  fillCloudMagicianEntryImageSlot,
  listCloudMagicianEditorHistoryVersions,
  persistCloudMagicianUpload,
  readCloudMagicianDraftFile,
  readCloudMagicianEditorSnapshotEntries,
  readCloudMagicianFile,
  restoreCloudMagicianEditorEntryFromSnapshot,
  saveCloudMagicianEditorValue,
  type RestoreCloudMagicianEditorEntryParams,
} from "#lib/editing/resources/cloud-magician/cloud-magician.server";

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
  "Nothing was restored: that version could not be read, or no longer holds that post. Your current draft is unchanged.";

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

const attemptCloudMagicianRestore = async (
  params: RestoreCloudMagicianEditorEntryParams,
): Promise<{ ok: true; file: CloudMagicianFile } | { ok: false }> => {
  try {
    return {
      ok: true,
      file: await restoreCloudMagicianEditorEntryFromSnapshot(params),
    };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `the-cloud-magician restore: ${params.scope} version refused`,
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
  entries: ReadonlyArray<CloudMagicianEditorEntry>;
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
    ...(await listCloudMagicianEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshotEntries = await readCloudMagicianEditorSnapshotEntries(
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
        `the-cloud-magician restore: could not read ${scope} version`,
        err,
      );
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const buildEditorStatus = (
  url: URL,
  entries: ReadonlyArray<CloudMagicianEditorEntry>,
): EditorStatus | null => {
  if (url.searchParams.get("deleted") === "1") {
    return {
      title: "Post deleted",
      message: "Post deleted.",
    };
  }

  if (url.searchParams.get("saved") === "1") {
    return {
      title: "Post saved",
      message: "Post saved.",
    };
  }

  if (url.searchParams.has("restore-failed")) {
    return { title: "Nothing restored", message: RESTORE_REFUSAL_MESSAGE };
  }

  return buildRestoreStatus(url, entries);
};

const buildRestoreStatus = (
  url: URL,
  entries: ReadonlyArray<CloudMagicianEditorEntry>,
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
      title ? `"${title}"` : "a post"
    } from the version saved ${formatVersionLabel(timestamp)}${tier}.`,
  };
};

export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  const file = await readCloudMagicianDraftFile();
  await ensureCloudMagicianBaselineSnapshot(file);
  const value = toCloudMagicianEditorValue(file);
  const fallbackEntryId = value.entries[0]?.id ?? 0;
  const parsedEntryId = parseCloudMagicianEditorParam(params.id);
  const entryId = parsedEntryId ?? fallbackEntryId;
  const selectedEntry = selectCloudMagicianEntry(value.entries, entryId);

  if (!selectedEntry && value.entries.length > 0) {
    throw error(404, "Post not found.");
  }

  const status = buildEditorStatus(url, value.entries);
  const restore = await buildRestorePanel({
    url,
    entries: value.entries,
    draftVersion: file.timestamp,
  });

  return {
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    restore,
    editor: {
      key: "the-cloud-magician",
      label: "The Cloud Magician",
    },
    entries: value.entries,
    selectedEntry,
  };
};

export const actions: Actions = {
  create: async ({ cookies }) => {
    requireEditorAccess(cookies);

    const entryId = await createCloudMagicianEntry(new Date());

    if (!entryId) {
      throw error(500, "Could not create a post.");
    }

    throw redirect(303, `${cloudMagicianEditorPath(entryId)}?saved=1`);
  },
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const file = await readCloudMagicianFile();
    const current = toCloudMagicianEditorValue(file);
    const formData = await request.formData();
    const formValue = parseCloudMagicianForm(formData);
    const redirectTo = getFormDataString(formData, "redirectTo").trim();
    const candidate = mergeCloudMagicianEntry(current, formValue);
    const submittedValues = selectCloudMagicianEntry(
      candidate.entries,
      formValue.id,
    );

    if (!submittedValues) {
      return fail(404, {
        action: "save",
        message: "That post no longer exists.",
      });
    }

    const problems = validateCloudMagicianEntry(submittedValues);
    const slotCount = cloudMagicianSlotCount(submittedValues.kind);

    if (problems.sortOrder || problems.images) {
      const details: string[] = [];

      if (problems.sortOrder) {
        details.push("a numeric position");
      }

      if (problems.images) {
        details.push(
          `exactly ${slotCount} image${slotCount === 1 ? "" : "s"} for a ${submittedValues.kind} post`,
        );
      }

      return fail(400, {
        action: "save",
        message: `Please provide ${details.join(" and ")}.`,
        values: submittedValues,
      });
    }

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

    let saved = await saveCloudMagicianEditorValue(candidate, new Date(), file);

    for (let index = 0; index < formValue.images.length; index += 1) {
      const rawFile = formData.get(`images[${index}].imageFile`);

      if (!(rawFile instanceof File) || rawFile.size === 0) {
        continue;
      }

      const uploaded = await persistCloudMagicianUpload(rawFile, new Date());

      saved = await fillCloudMagicianEntryImageSlot(
        saved,
        formValue.id,
        {
          imageId: formValue.images[index]?.imageId ?? null,
          url: formValue.images[index]?.url ?? null,
        },
        uploaded,
      );
    }

    const destination = redirectTo || cloudMagicianEditorPath(formValue.id);

    throw redirect(303, `${destination}?saved=1`);
  },
  delete: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const source = await readCloudMagicianFile();
    const current = toCloudMagicianEditorValue(source);
    const formData = await request.formData();
    const entryId = Number(getFormDataString(formData, "id") || "0");

    if (!Number.isInteger(entryId) || entryId <= 0) {
      return fail(400, {
        action: "delete",
        message: "Please select a saved post before deleting.",
      });
    }

    if (!current.entries.some((entry) => entry.id === entryId)) {
      throw error(404, "Post not found.");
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

    const updated = await deleteCloudMagicianEntry(entryId, new Date(), source);
    const nextEntry = toCloudMagicianEditorValue(updated).entries[0];

    if (!nextEntry) {
      throw redirect(303, "/the-cloud-magician/edit?deleted=1");
    }

    throw redirect(303, `${cloudMagicianEditorPath(nextEntry.id)}?deleted=1`);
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

    let current: number;

    try {
      current = (await readCloudMagicianFile()).timestamp;
    } catch (err) {
      console.error(
        `the-cloud-magician restore: no draft to compare the posted version with`,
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

    const restored = await attemptCloudMagicianRestore({
      scope,
      timestamp,
      entryId,
    });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const heldEntry = toCloudMagicianEditorValue(restored.file).entries.find(
      (entry) => entry.id === entryId,
    );

    if (!heldEntry) {
      throw error(500, "Restored post not found.");
    }

    throw redirect(
      303,
      `${cloudMagicianEditorPath(heldEntry.id)}?restored=${timestamp}&entry=${entryId}&scope=${scope}`,
    );
  },
};
