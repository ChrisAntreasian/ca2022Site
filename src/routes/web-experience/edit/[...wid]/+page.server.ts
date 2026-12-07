import { error, fail, isHttpError, redirect } from "@sveltejs/kit";

import {
  isEditorUnlockedForRequest,
  requireEditorAccess,
} from "#lib/editing/core/session.server";
import {
  applyWebExperienceMediaPatch,
  buildWebExperienceTarget,
  toWebExperienceEditorValue,
  webExperienceEditorDefinition,
  type WebExperienceEntry,
  type WebExperienceFile,
} from "#lib/editing/resources/web-experience/web-experience";
import {
  deleteWebExperienceEntry,
  deleteWebExperienceMedia,
  ensureWebExperienceBaselineSnapshot,
  listWebExperienceEditorHistoryVersions,
  persistWebExperienceUpload,
  readWebExperienceEditorSnapshotEntries,
  readWebExperienceFile,
  restoreWebExperienceEditorEntryFromSnapshot,
  saveWebExperienceEditorValue,
  writeWebExperienceFile,
  type RestoreWebExperienceEditorEntryParams,
} from "#lib/editing/resources/web-experience/web-experience.server";
import {
  mergeWebExperienceValue,
  parseWebExperienceEditorParam,
  parseWebExperienceForm,
  selectWebExperienceTarget,
  webExperienceEditorPath,
} from "#lib/editing/resources/web-experience/web-experience-editor";
import { getFormDataString } from "#lib/form-data";
import {
  draftConflictMessage,
  readDraftGuard,
  refuseIfDraftChanged,
} from "#lib/editing/core/draftGuard.server";

import type { SnapshotScope } from "#lib/dataStore.server";
import type { Actions, PageServerLoad } from "./$types";

const resolveSavedEntry = (
  entries: ReadonlyArray<WebExperienceEntry>,
  requestedEntryId: number,
) =>
  requestedEntryId > 0
    ? (entries.find((entry) => entry.id === requestedEntryId) ?? null)
    : ([...entries].sort((left, right) => right.id - left.id)[0] ?? null);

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

const attemptWebExperienceRestore = async (
  params: RestoreWebExperienceEditorEntryParams,
): Promise<{ ok: true; file: WebExperienceFile } | { ok: false }> => {
  try {
    return {
      ok: true,
      file: await restoreWebExperienceEditorEntryFromSnapshot(params),
    };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `web experience restore: ${params.scope} version refused`,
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
  entries: ReadonlyArray<WebExperienceEntry>;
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
    ...(await listWebExperienceEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshotEntries = await readWebExperienceEditorSnapshotEntries(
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
        `web experience restore: could not read ${scope} version`,
        err,
      );
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const buildEditorStatus = (
  url: URL,
  entries: ReadonlyArray<WebExperienceEntry>,
): EditorStatus | null => {
  if (url.searchParams.get("deleted") === "1") {
    return {
      title: "Web experience entry deleted",
      message: "Web experience entry deleted.",
    };
  }

  if (url.searchParams.get("saved") === "1") {
    return {
      title: "Web experience entry saved",
      message: "Web experience entry saved.",
    };
  }

  if (url.searchParams.has("restore-failed")) {
    return { title: "Nothing restored", message: RESTORE_REFUSAL_MESSAGE };
  }

  return buildRestoreStatus(url, entries);
};

const buildRestoreStatus = (
  url: URL,
  entries: ReadonlyArray<WebExperienceEntry>,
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
      title ? `"${title}"` : "a web experience entry"
    } from the version saved ${formatVersionLabel(timestamp)}${tier}.`,
  };
};
export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  const requestedSelection = params.wid
    ? parseWebExperienceEditorParam(params.wid)
    : null;

  if (!requestedSelection && params.wid) {
    throw error(404, "Web experience editor route not found.");
  }

  const source = await readWebExperienceFile();
  await ensureWebExperienceBaselineSnapshot(source);
  const editorValue = toWebExperienceEditorValue(source);
  const selection =
    requestedSelection ??
    (editorValue.entries[0]
      ? ({ kind: "entry", id: editorValue.entries[0].id } as const)
      : ({ kind: "intro" } as const));
  const target = buildWebExperienceTarget(source, editorValue, selection);

  if (!target) {
    throw error(404, "Web experience target not found.");
  }

  const status = buildEditorStatus(url, editorValue.entries);
  const restore = await buildRestorePanel({
    url,
    entries: editorValue.entries,
    // The draft this restore would replace, and the number T9's guard compares the restore form's own
    // `draftVersion` against. A `0` is a legal value: it names a copy this key has never written.
    draftVersion: source.timestamp,
  });

  return {
    // T9: the copy this whole page was built from, named once here and carried by every form the page offers -
    // the save form, the delete control inside it, and both restore forms in the picker. An action handed back
    // unchanged is an action that has not been overtaken.
    draftVersion: source.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    restore,
    editor: {
      key: webExperienceEditorDefinition.key,
      label: webExperienceEditorDefinition.label,
      introPath: webExperienceEditorPath({ kind: "intro" }),
      newPath: webExperienceEditorPath({ kind: "new" }),
    },
    pageTitle: editorValue.pageTitle,
    entries: editorValue.entries,
    target,
  };
};

export const actions: Actions = {
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const source = await readWebExperienceFile();
    const formData = await request.formData();
    const parsedForm = parseWebExperienceForm(formData);
    const current = toWebExperienceEditorValue(source);
    const redirectTo = getFormDataString(formData, "redirectTo").trim();
    const merged = mergeWebExperienceValue(current, parsedForm);
    // The editor's own text, named once so every failure this action can return hands it back - the draft
    // conflict below included. A refusal that threw the typed text away would be a worse outcome than the one
    // it refused.
    const submittedValues =
      formData.get("kind") === "intro"
        ? {
            kind: "intro" as const,
            pageTitle: merged.pageTitle,
            title: merged.introTitle,
            bodyMarkdown: merged.introBodyMarkdown,
          }
        : selectWebExperienceTarget(merged, {
            kind: "entry" as const,
            id: Number(getFormDataString(formData, "id") || "0"),
          });

    if (
      !merged.pageTitle.trim() ||
      !merged.introTitle.trim() ||
      !merged.introBodyMarkdown.trim() ||
      merged.entries.some(
        (entry) =>
          !entry.title.trim() ||
          !entry.bodyMarkdown.trim() ||
          !entry.primaryLink.trim() ||
          Number.isNaN(entry.sortOrder),
      )
    ) {
      return fail(400, {
        action: "save",
        message: "Please complete the required fields before saving.",
        values: submittedValues,
      });
    }

    // T9: the draft this form was built from, against the draft this action found in the store. The comparison
    // is made before any upload and before any write, so a conflict costs nothing - no media is persisted, no
    // baseline is filed, no draft is rewritten.
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: source.timestamp,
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

    const removeLogo =
      parsedForm.kind === "entry" && formData.has("removeLogo");
    const removeImageIds =
      parsedForm.kind === "entry"
        ? formData
            .getAll("removeImageIds")
            .map((value) => Number(String(value)))
            .filter((value) => Number.isInteger(value) && value > 0)
        : [];

    const logoRaw = formData.get("logoFile");
    const logoFile =
      parsedForm.kind === "entry" && logoRaw instanceof File && logoRaw.size > 0
        ? logoRaw
        : null;
    const screenshotFiles =
      parsedForm.kind === "entry"
        ? formData
            .getAll("imageFiles")
            .filter(
              (candidate): candidate is File =>
                candidate instanceof File && candidate.size > 0,
            )
        : [];

    const uploadedLogo = logoFile
      ? await persistWebExperienceUpload(logoFile)
      : undefined;
    const uploadedScreenshots =
      screenshotFiles.length > 0
        ? await Promise.all(
            screenshotFiles.map((file) => persistWebExperienceUpload(file)),
          )
        : undefined;

    let saved = await saveWebExperienceEditorValue(merged, new Date(), source);
    const savedValue = toWebExperienceEditorValue(saved);
    const requestedEntryId = parsedForm.kind === "entry" ? parsedForm.id : 0;
    const selectedEntry =
      parsedForm.kind === "entry"
        ? resolveSavedEntry(savedValue.entries, requestedEntryId)
        : null;

    if (parsedForm.kind === "entry" && selectedEntry) {
      const shouldUpdateMedia =
        removeLogo ||
        removeImageIds.length > 0 ||
        uploadedLogo !== undefined ||
        uploadedScreenshots !== undefined;

      if (shouldUpdateMedia) {
        const originalEntry =
          source.data.data?.[0]?.attributes.rich_links?.data?.find(
            (entry) => entry.id === selectedEntry.id,
          );

        saved = applyWebExperienceMediaPatch(saved, {
          entryId: selectedEntry.id,
          removeLogo,
          logo: uploadedLogo,
          removeImageIds,
          images: uploadedScreenshots,
        });

        await writeWebExperienceFile(saved);

        const deleteTargets = [
          ...(removeLogo || uploadedLogo !== undefined
            ? [originalEntry?.attributes.logo.data?.attributes.url]
            : []),
          ...(removeImageIds.length > 0
            ? (originalEntry?.attributes.image.data ?? [])
                .filter((image) => removeImageIds.includes(image.id))
                .map((image) => image?.attributes.url)
            : []),
        ].filter((url): url is string => Boolean(url));

        await Promise.all(
          deleteTargets.map((url) => deleteWebExperienceMedia(url)),
        );

        // `saved` was already written above and nothing downstream re-reads
        // `savedValue`, so there is no re-derivation to assign here.
      }
    }

    const targetPath = redirectTo
      ? redirectTo
      : parsedForm.kind === "intro"
        ? webExperienceEditorPath({ kind: "intro" })
        : (() => {
            const selected = selectedEntry;

            if (!selected) {
              throw error(404, "Saved web experience entry not found.");
            }

            return webExperienceEditorPath(
              { kind: "entry", id: selected.id },
              selected.title,
            );
          })();

    throw redirect(303, `${targetPath}?saved=1`);
  },
  delete: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const source = await readWebExperienceFile();
    const current = toWebExperienceEditorValue(source);
    const formData = await request.formData();
    const parsedForm = parseWebExperienceForm(formData);

    if (parsedForm.kind !== "entry") {
      return fail(400, {
        action: "delete",
        message: "Only saved entries can be deleted.",
      });
    }

    if (parsedForm.id <= 0 || !Number.isInteger(parsedForm.id)) {
      return fail(400, {
        action: "delete",
        message: "Please select a saved entry before deleting.",
      });
    }

    if (!current.entries.some((entry) => entry.id === parsedForm.id)) {
      throw error(404, "Web experience entry not found.");
    }

    const updated = await deleteWebExperienceEntry(
      parsedForm.id,
      new Date(),
      source,
    );
    const remaining = toWebExperienceEditorValue(updated).entries[0];
    const destination = remaining
      ? webExperienceEditorPath(
          { kind: "entry", id: remaining.id },
          remaining.title,
        )
      : webExperienceEditorPath({ kind: "intro" });

    throw redirect(303, `${destination}?deleted=1`);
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
      current = (await readWebExperienceFile()).timestamp;
    } catch (err) {
      console.error(
        `web experience restore: no draft to compare the posted version with`,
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

    const restored = await attemptWebExperienceRestore({
      scope,
      timestamp,
      entryId,
    });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const heldEntry = toWebExperienceEditorValue(restored.file).entries.find(
      (entry) => entry.id === entryId,
    );

    if (!heldEntry) {
      throw error(500, "Restored web experience entry not found.");
    }

    throw redirect(
      303,
      `${webExperienceEditorPath(
        { kind: "entry", id: heldEntry.id },
        heldEntry.title,
      )}?restored=${timestamp}&entry=${entryId}&scope=${scope}`,
    );
  },
};
