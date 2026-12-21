import { fail, isHttpError, redirect } from "@sveltejs/kit";
import { Result, Schema } from "effect";

import {
  isEditorUnlockedForRequest,
  requireEditorAccess,
} from "#lib/editing/core/session.server";
import {
  termsOfServiceEditorDefinition,
  toTermsOfServiceEditorValue,
  type TermsOfServiceEditorValue,
  type TermsOfServiceFile,
} from "#lib/editing/resources/terms-of-service/terms-of-service";
import {
  termsOfServiceEditorPath,
  parseTermsOfServiceForm,
} from "#lib/editing/resources/terms-of-service/terms-of-service-editor";
import {
  ensureTermsOfServiceBaselineSnapshot,
  listTermsOfServiceEditorHistoryVersions,
  readTermsOfServiceEditorSnapshotRecord,
  readTermsOfServiceFile,
  releaseTermsOfServiceFile,
  restoreTermsOfServiceRecordFromSnapshot,
  saveTermsOfServiceEditorValue,
  type RestoreTermsOfServiceRecordParams,
} from "#lib/editing/resources/terms-of-service/terms-of-service.server";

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

const quotedTitle = (title: string): string =>
  title.trim() === "" ? "no title in this version" : `"${title.trim()}"`;

/** The words a refusal is said in, whichever of the ways it failed. */
const TERMS_REFUSAL_MESSAGE =
  "Nothing was restored: that version of the terms of service could not be read. Your current terms of service draft is unchanged.";

type RestoreVersionItem = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  href: string;
};

/** One field of the terms page this version's record holds, named in the editor's own words. */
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
  /** This version's title and body length against the draft's own, both measured here. */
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
  /** The whole terms page step 2 offers a restore of, or `null` while the picker is on step 1. */
  record: RestoreRecordTarget | null;
};

const attemptTermsOfServiceRestore = async (
  params: RestoreTermsOfServiceRecordParams,
): Promise<{ ok: true; file: TermsOfServiceFile } | { ok: false }> => {
  try {
    return {
      ok: true,
      file: await restoreTermsOfServiceRecordFromSnapshot(params),
    };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `terms-of-service restore: ${params.scope} version refused`,
        err,
      );
    }

    return { ok: false };
  }
};

/** What one version's terms page holds: its title, and how long its body runs to. */
const recordLines = (file: TermsOfServiceFile): RestoreRecordLine[] => [
  { label: "Title", value: quotedTitle(file.data.title) },
  {
    label: "Body",
    value: `${file.data.bodyMarkdown.length} characters of markdown`,
  },
];

const buildRestorePanel = async ({
  url,
  current,
  draftVersion,
}: {
  url: URL;
  current: TermsOfServiceEditorValue;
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
    ...(await listTermsOfServiceEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshot = await readTermsOfServiceEditorSnapshotRecord(
      scope,
      timestamp,
    );
    const heldLength = snapshot.data.bodyMarkdown.length;
    const currentLength = current.bodyMarkdown.length;

    panel.record = {
      timestamp,
      scope,
      dateLabel: formatVersionLabel(timestamp),
      tierLabel: tierLabel(scope),
      items: recordLines(snapshot),
      // Both lengths are counted here, out of the two records: what this version's body runs to, and what the
      // body under edit runs to. Neither is a guess about how long a terms page tends to be.
      comparison:
        `Restoring brings the terms of service back to the version saved ` +
        `${formatVersionLabel(timestamp)} ${tierLabel(scope)}: title ` +
        `${quotedTitle(snapshot.data.title)}, body ${heldLength} characters long. The ` +
        `terms of service you are editing now run ${currentLength} characters long, and ` +
        `restoring replaces the whole page - title and body, every paragraph of it.`,
    };

    return panel;
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(
        `terms-of-service restore: could not read ${scope} version`,
        err,
      );
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

const TERMS_EDITOR_STATUS: EditorStatusDescriptor = {
  noun: "Terms of service",
  deletable: false,
  refusalMessage: TERMS_REFUSAL_MESSAGE,
  record: {
    named: "the terms of service",
    note: "title and body, whole record",
  },
  released: {
    title: "Terms of service released",
    message: (version) =>
      `The working draft was published to live (version ${version}).`,
  },
};

export const load: PageServerLoad = async ({ cookies, url }) => {
  requireEditorAccess(cookies);

  const file = await readTermsOfServiceFile();
  await ensureTermsOfServiceBaselineSnapshot(file);
  const terms = toTermsOfServiceEditorValue(file);

  const status = buildEditorStatus(url, TERMS_EDITOR_STATUS, {
    recordTitle: terms.title.trim(),
  });
  const restore = await buildRestorePanel({
    url,
    current: terms,
    draftVersion: file.timestamp,
  });

  return {
    // The copy this whole page was built from, named once here and carried by every form the page offers - the
    // save form and both restore forms in the picker.
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    releaseAvailable: isReleasable("terms-of-service"),
    restore,
    editor: {
      key: termsOfServiceEditorDefinition.key,
      label: termsOfServiceEditorDefinition.label,
      path: termsOfServiceEditorPath(),
    },
    terms,
  };
};

export const actions: Actions = {
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const candidate = parseTermsOfServiceForm(formData);
    const decoded = Schema.decodeUnknownResult(
      termsOfServiceEditorDefinition.schema,
    )(candidate);

    if (
      Result.isFailure(decoded) ||
      !candidate.title.trim() ||
      !candidate.bodyMarkdown.trim()
    ) {
      return fail(400, {
        action: "save",
        message: "Please provide a title and body before saving.",
        values: candidate,
      });
    }

    // The draft this form was built from, against the draft the store holds now. The comparison is made
    // before anything is written - a refused save files no baseline snapshot and rewrites no record.
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: (await readTermsOfServiceFile()).timestamp,
      message: draftConflictMessage("save"),
    });

    if (refusal) {
      // `values: candidate` is the editor's own text, returned: a refusal that threw their page away would be a
      // worse outcome than the one it refused.
      return fail(refusal.status, {
        action: "save",
        message: refusal.message,
        values: candidate,
        conflict: true,
      });
    }

    await saveTermsOfServiceEditorValue(decoded.success);

    throw redirect(303, `${termsOfServiceEditorPath()}?saved=1`);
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
      current = (await readTermsOfServiceFile()).timestamp;
    } catch (err) {
      console.error(
        `terms-of-service restore: no draft to compare the posted version with`,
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

    const restored = await attemptTermsOfServiceRestore({ scope, timestamp });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    throw redirect(
      303,
      `${termsOfServiceEditorPath()}?restored=${timestamp}&scope=${scope}`,
    );
  },
  release: async ({ cookies, request, url }) => {
    requireEditorAccess(cookies);

    if (!isReleasable("terms-of-service")) {
      return fail(400, {
        action: "release",
        message:
          "Releases are not available yet: live content is still bundled. Set CONTENT_LIVE_SOURCE=s3 once the data has been seeded.",
      });
    }

    const formData = await request.formData();
    const current = await readTermsOfServiceFile();
    const conflict = refuseDraftGuard({
      formData,
      current: current.timestamp,
      message: draftConflictMessage("release"),
      action: "release",
    });

    if (conflict) return conflict;

    const timestamp = await releaseTermsOfServiceFile();

    throw redirect(303, `${url.pathname}?released=${timestamp}`);
  },
};
