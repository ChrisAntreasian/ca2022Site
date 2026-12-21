import { fail, isHttpError, redirect } from "@sveltejs/kit";
import { Result, Schema } from "effect";

import {
  isEditorUnlockedForRequest,
  requireEditorAccess,
} from "#lib/editing/core/session.server";
import {
  layoutEditorDefinition,
  toLayoutEditorValue,
  type LayoutFile,
} from "#lib/editing/resources/layout/layout";
import {
  layoutEditorPath,
  parseLayoutForm,
} from "#lib/editing/resources/layout/layout-editor";
import {
  ensureLayoutBaselineSnapshot,
  listLayoutEditorHistoryVersions,
  readLayoutEditorSnapshotRecord,
  readLayoutFile,
  releaseLayoutFile,
  restoreLayoutRecordFromSnapshot,
  saveLayoutEditorValue,
  type RestoreLayoutRecordParams,
} from "#lib/editing/resources/layout/layout.server";

import { getFormDataString } from "#lib/form-data";
import { isReleasable } from "#lib/content.server";
import {
  draftConflictMessage,
  readDraftGuard,
  refuseDraftGuard,
  refuseIfDraftChanged,
} from "#lib/editing/core/draftGuard.server";
import {
  buildEditorStatus,
  type EditorStatusDescriptor,
} from "#lib/editing/core/editorStatus";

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

/** The header records one layout file holds - for this key, always at most one, and the count says so. */
const headersIn = (file: LayoutFile): LayoutFile["data"]["data"] =>
  file.data.data ?? [];

const quotedTitle = (title: string): string =>
  title.trim() === "" ? "no title in this version" : `"${title.trim()}"`;

/** The words a refusal is said in, whichever of the ways it failed. */
const LAYOUT_REFUSAL_MESSAGE =
  "Nothing was restored: that version of the site layout could not be read. Your current site layout draft is unchanged.";

type RestoreVersionItem = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  href: string;
};

/** One field of the header this version's record holds, named in the editor's own words. */
type RestoreRecordLine = {
  label: string;
  value: string;
};

type RestoreRecordTarget = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  items: RestoreRecordLine[];
  /** What this version's header compares to the one under edit now, both counts measured here. */
  comparison: string;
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
  /** The whole header record step 2 offers a restore of, or `null` while the picker is on step 1. */
  record: RestoreRecordTarget | null;
};

const attemptLayoutRestore = async (
  params: RestoreLayoutRecordParams,
): Promise<{ ok: true; file: LayoutFile } | { ok: false }> => {
  try {
    return { ok: true, file: await restoreLayoutRecordFromSnapshot(params) };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(`layout restore: ${params.scope} version refused`, err);
    }

    return { ok: false };
  }
};

const recordLines = (file: LayoutFile): RestoreRecordLine[] => {
  const entry = file.data.data?.[0];

  if (!entry) return [];

  return [
    { label: "Header title", value: quotedTitle(entry.attributes.title) },
    {
      label: "Logo",
      value:
        entry.attributes.image?.data?.attributes?.url?.trim() ||
        "no logo url in this version",
    },
  ];
};

const buildRestorePanel = async ({
  url,
  currentFile,
  draftVersion,
}: {
  url: URL;
  currentFile: LayoutFile;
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
    record: null,
  };

  // `?restore` is a sentinel meaning "this dialog is open"; its value is never read, so parsing it as a version
  // number is how a 1970 timestamp would reach a store - hence the separate `restoreVersion` parameter.
  if (!url.searchParams.has("restore")) return panel;

  panel.open = true;

  panel.versions = [
    ...(await listLayoutEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshot = await readLayoutEditorSnapshotRecord(scope, timestamp);
    const heldCount = headersIn(snapshot).length;
    const currentCount = headersIn(currentFile).length;

    panel.record = {
      timestamp,
      scope,
      dateLabel: formatVersionLabel(timestamp),
      tierLabel: tierLabel(scope),
      items: recordLines(snapshot),
      // Both counts are measured out of the two records themselves: this version's header entries, and the
      // draft's. A header record this version does not hold is not promised as a restoration.
      comparison:
        `Restoring brings the site layout back to the version saved ` +
        `${formatVersionLabel(timestamp)} ${tierLabel(scope)}, which held ` +
        `${heldCount} header record${heldCount === 1 ? "" : "s"}. The site layout ` +
        `you are editing now holds ${currentCount} header record${currentCount === 1 ? "" : "s"}, ` +
        `and ${currentCount === 1 ? "it" : "each of them"} is replaced whole - header title ` +
        `and logo both.`,
    };

    return panel;
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(`layout restore: could not read ${scope} version`, err);
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const LAYOUT_EDITOR_STATUS: EditorStatusDescriptor = {
  noun: "Layout",
  deletable: false,
  saved: { title: "Layout saved", message: "Site layout saved." },
  refusalMessage: LAYOUT_REFUSAL_MESSAGE,
  record: {
    named: "the site layout",
    note: "header title and logo, whole record",
  },
  released: {
    title: "Site layout released",
    message: (version) =>
      `The working draft was published to live (version ${version}).`,
  },
};

export const load: PageServerLoad = async ({ cookies, url }) => {
  requireEditorAccess(cookies);

  const file = await readLayoutFile();
  await ensureLayoutBaselineSnapshot(file);
  const layout = toLayoutEditorValue(file);

  const status = buildEditorStatus(url, LAYOUT_EDITOR_STATUS, {
    recordTitle: layout.title.trim(),
  });
  const restore = await buildRestorePanel({
    url,
    currentFile: file,
    draftVersion: file.timestamp,
  });

  return {
    // The copy this whole page was built from, named once here and carried by every form the page offers - the
    // save form and both restore forms in the picker.
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    releaseAvailable: isReleasable("layout"),
    restore,
    editor: {
      key: layoutEditorDefinition.key,
      label: layoutEditorDefinition.label,
      path: layoutEditorPath(),
    },
    layout,
  };
};

export const actions: Actions = {
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const candidate = parseLayoutForm(formData);
    const decoded = Schema.decodeUnknownResult(layoutEditorDefinition.schema)(
      candidate,
    );

    if (Result.isFailure(decoded) || !candidate.title.trim()) {
      return fail(400, {
        action: "save",
        message: "Please provide a header title before saving.",
        values: candidate,
      });
    }

    // The draft this form was built from, against the draft the store holds now. The comparison is made
    // before anything is written - a refused save files no baseline snapshot and rewrites no record.
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: (await readLayoutFile()).timestamp,
      message: draftConflictMessage("save"),
    });

    if (refusal) {
      // `values: candidate` is the editor's own text, returned: a refusal that threw their header away would be
      // a worse outcome than the one it refused.
      return fail(refusal.status, {
        action: "save",
        message: refusal.message,
        values: candidate,
        conflict: true,
      });
    }

    await saveLayoutEditorValue(decoded.success);

    throw redirect(303, `${layoutEditorPath()}?saved=1`);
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
    if (scope === null || timestamp === null) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    // The draft this restore was built from, against the draft the store holds now - read before anything is
    // written, so a refused restore writes and files nothing.
    let current: number;

    try {
      current = (await readLayoutFile()).timestamp;
    } catch (err) {
      console.error(
        `layout restore: no draft to compare the posted version with`,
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

    const restored = await attemptLayoutRestore({ scope, timestamp });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    // A whole-record restore lands on the record's own page, which for this key is the page the editor was
    // already on - one header, one route, no entry id to land on.
    throw redirect(
      303,
      `${layoutEditorPath()}?restored=${timestamp}&scope=${scope}`,
    );
  },
  release: async ({ cookies, request, url }) => {
    requireEditorAccess(cookies);

    if (!isReleasable("layout")) {
      return fail(400, {
        action: "release",
        message:
          "Releases are not available yet: live content is still bundled. Set CONTENT_LIVE_SOURCE=s3 once the data has been seeded.",
      });
    }

    const formData = await request.formData();
    const current = await readLayoutFile();
    const conflict = refuseDraftGuard({
      formData,
      current: current.timestamp,
      message: draftConflictMessage("release"),
      action: "release",
    });

    if (conflict) return conflict;

    const timestamp = await releaseLayoutFile();

    throw redirect(303, `${url.pathname}?released=${timestamp}`);
  },
};
