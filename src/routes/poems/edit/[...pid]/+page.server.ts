import { error, fail, isHttpError, redirect } from "@sveltejs/kit";
import { Result, Schema } from "effect";

import {
  isEditorUnlockedForRequest,
  requireEditorAccess,
} from "#lib/editing/core/session.server";
import {
  poemEditorDefinition,
  toPoemEditorValues,
  type PoemEditorValue,
  type PoemsFile,
} from "#lib/editing/resources/poems/poems";
import {
  deletePoemEditorValue,
  ensurePoemsBaselineSnapshot,
  listPoemEditorHistoryVersions,
  readPoemEditorSnapshotEntries,
  readPoemsFile,
  releasePoemsFile,
  restorePoemEditorEntryFromSnapshot,
  savePoemEditorValue,
  type RestorePoemEditorEntryParams,
} from "#lib/editing/resources/poems/poems.server";
import {
  parsePoemEditorParam,
  parsePoemForm,
  poemEditorPath,
  selectPoem,
} from "#lib/editing/resources/poems/poems-editor";
import {
  draftConflictMessage,
  readDraftGuard,
  refuseIfDraftChanged,
} from "#lib/editing/core/draftGuard.server";
import { getFormDataString } from "#lib/form-data";
import { isReleasable } from "#lib/content.server";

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

/** The words a refusal is said in, whichever of the four ways it failed. */
const RESTORE_REFUSAL_MESSAGE =
  "Nothing was restored: that version could not be read, or no longer holds that poem. Your current draft is unchanged.";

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
  /** Whether the current draft still holds this poem (`will replace`) or lost it (`will bring back`). */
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

const attemptPoemRestore = async (
  params: RestorePoemEditorEntryParams,
): Promise<{ ok: true; file: PoemsFile } | { ok: false }> => {
  try {
    return { ok: true, file: await restorePoemEditorEntryFromSnapshot(params) };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(`poems restore: ${params.scope} version refused`, err);
    }

    return { ok: false };
  }
};

const buildRestorePanel = async ({
  url,
  poems,
  draftVersion,
}: {
  url: URL;
  poems: ReadonlyArray<PoemEditorValue>;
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
    ...(await listPoemEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshotEntries = await readPoemEditorSnapshotEntries(
      scope,
      timestamp,
    );
    const currentIds = new Set(poems.map((poem) => poem.id));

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
      console.error(`poems restore: could not read ${scope} version`, err);
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const buildEditorStatus = (
  url: URL,
  poems: ReadonlyArray<PoemEditorValue>,
): EditorStatus | null => {
  if (url.searchParams.get("deleted") === "1") {
    return { title: "Poem deleted", message: "Poem deleted." };
  }

  if (url.searchParams.get("saved") === "1") {
    return { title: "Poem saved", message: "Poem saved." };
  }

  const released = url.searchParams.get("released");

  if (released) {
    return {
      title: "Poems released",
      message: `The working draft was published to live (version ${released}).`,
    };
  }

  if (url.searchParams.has("restore-failed")) {
    return { title: "Nothing restored", message: RESTORE_REFUSAL_MESSAGE };
  }

  return buildRestoreStatus(url, poems);
};

const buildRestoreStatus = (
  url: URL,
  poems: ReadonlyArray<PoemEditorValue>,
): EditorStatus | null => {
  const rawTimestamp = url.searchParams.get("restored");

  if (rawTimestamp === null) return null;

  const timestamp = parsePositiveInteger(rawTimestamp);
  const entryId = parsePositiveInteger(url.searchParams.get("entry"));

  if (timestamp === null || entryId === null) return null;

  const scope = parseRestoreScope(url.searchParams.get("scope"));
  const title = poems.find((poem) => poem.id === entryId)?.title?.trim();
  const tier = scope === null ? "" : ` ${tierLabel(scope)}`;

  return {
    title: "Restore complete",
    message: `Restored ${
      title ? `"${title}"` : "a poem"
    } from the version saved ${formatVersionLabel(timestamp)}${tier}.`,
  };
};

export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  const poemsFile = await readPoemsFile();
  await ensurePoemsBaselineSnapshot(poemsFile);
  const poems = toPoemEditorValues(poemsFile);
  const fallbackPoemId = poems[0]?.id ?? 0;
  const parsedPoemId = params.pid ? parsePoemEditorParam(params.pid) : null;
  const poemId = parsedPoemId ?? fallbackPoemId;

  if (parsedPoemId === null && params.pid) {
    throw error(404, "Poem editor route not found.");
  }

  const selectedPoem = selectPoem(
    poems,
    poemId,
    poemEditorDefinition.createDefault,
  );

  if (!selectedPoem) {
    throw error(404, "Poem not found.");
  }

  const status = buildEditorStatus(url, poems);
  const restore = await buildRestorePanel({
    url,
    poems,
    draftVersion: poemsFile.timestamp,
  });

  return {
    // T9: the copy this whole page was built from, named once here and carried by every form the page offers -
    // the save form, the delete control inside it, and both restore forms in the picker. An action handed back
    // unchanged is an action that has not been overtaken.
    draftVersion: poemsFile.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    // Drives whether the release control appears at all, so the UI cannot offer an action the guard on
    // the server side would reject.
    releaseAvailable: isReleasable("poems"),
    restore,
    editor: {
      key: poemEditorDefinition.key,
      label: poemEditorDefinition.label,
      fields: poemEditorDefinition.fields,
      newPath: poemEditorPath("new"),
    },
    poems,
    selectedPoem,
  };
};

export const actions: Actions = {
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const candidate = parsePoemForm(formData);
    const redirectTo = getFormDataString(formData, "redirectTo").trim();
    const decoded = Schema.decodeUnknownResult(poemEditorDefinition.schema)(
      candidate,
    );

    if (Result.isFailure(decoded)) {
      return fail(400, {
        action: "save",
        message: "Please provide a title, body, and numeric sort order.",
        values: candidate,
      });
    }

    const poem = decoded.success;

    // T9 guard: the draft this form was built from, against the draft the store holds now, read
    // before anything is written - a refusal files no snapshot and calls no writer.
    const current = await readPoemsFile();
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: current.timestamp,
      message: draftConflictMessage("save"),
    });

    if (refusal) {
      // `values: poem` is the editor's own text, returned: a refusal that threw their draft away would be a
      // worse outcome than the one it refused.
      return fail(refusal.status, {
        action: "save",
        message: refusal.message,
        values: poem,
        conflict: true,
      });
    }

    const file = await savePoemEditorValue(poem);
    const savedItems = file.data.data ?? [];
    const savedId =
      poem.id > 0 ? poem.id : Math.max(...savedItems.map((item) => item.id));
    const savedItem = savedItems.find((item) => item.id === savedId);
    const destination =
      redirectTo ||
      poemEditorPath(savedId, savedItem?.attributes.title ?? poem.title);

    throw redirect(303, `${destination}?saved=1`);
  },
  delete: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const poemId = Number(getFormDataString(formData, "id") || "0");

    if (!Number.isInteger(poemId) || poemId <= 0) {
      return fail(400, {
        action: "delete",
        message: "Please select a saved poem before deleting.",
      });
    }

    const source = await readPoemsFile();
    const poems = toPoemEditorValues(source);

    if (!poems.some((poem) => poem.id === poemId)) {
      throw error(404, "Poem not found.");
    }

    const updated = await deletePoemEditorValue(poemId, new Date(), source);
    const remaining = toPoemEditorValues(updated);
    const nextPoem = remaining[0];
    const destination = nextPoem
      ? poemEditorPath(nextPoem.id, nextPoem.title)
      : poemEditorPath("new");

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
    // read here because an action is given no load data, and before anything is written.
    let current: number;

    try {
      current = (await readPoemsFile()).timestamp;
    } catch (err) {
      console.error(
        `poems restore: no draft to compare the posted version with`,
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

    const restored = await attemptPoemRestore({
      scope,
      timestamp,
      poemId: entryId,
    });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    const restoredItem = (restored.file.data.data ?? []).find(
      (item) => item.id === entryId,
    );
    const restoredTitle = restoredItem?.attributes.title?.trim();
    const destination = restoredTitle
      ? poemEditorPath(entryId, restoredTitle)
      : poemEditorPath(entryId);

    throw redirect(
      303,
      `${destination}?restored=${timestamp}&entry=${entryId}&scope=${scope}`,
    );
  },
  release: async ({ cookies }) => {
    requireEditorAccess(cookies);

    if (!isReleasable("poems")) {
      return fail(400, {
        action: "release",
        message:
          "Releases are not available yet: live content is still bundled. Set CONTENT_LIVE_SOURCE=s3 once the data has been seeded.",
      });
    }

    const timestamp = await releasePoemsFile();

    throw redirect(303, `/poems?released=${timestamp}`);
  },
};
