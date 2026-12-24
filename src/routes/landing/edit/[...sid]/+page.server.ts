import { error, fail, isHttpError, redirect } from "@sveltejs/kit";
import { Result, Schema } from "effect";

import {
  isEditorUnlockedForRequest,
  requireEditorAccess,
} from "#lib/editing/core/session.server";
import {
  landingEditorDefinition,
  landingImageEnvelope,
  landingSectionC,
  toLandingEditorValue,
  type LandingEditorValue,
  type LandingFile,
  type LandingSection,
} from "#lib/editing/resources/landing/landing";
import {
  landingEditorPath,
  parseLandingEditorParam,
  parseLandingSectionForm,
  selectLandingSection,
} from "#lib/editing/resources/landing/landing-editor";
import {
  createLandingSectionEditorValue,
  ensureLandingBaselineSnapshot,
  LandingSectionNotFoundError,
  listLandingEditorHistoryVersions,
  listLandingSublinkCandidates,
  readLandingEditorSnapshotRecord,
  deleteLandingMedia,
  persistLandingUpload,
  readLandingFile,
  releaseLandingFile,
  restoreLandingRecordFromSnapshot,
  saveLandingSectionEditorValue,
  type RestoreLandingRecordParams,
} from "#lib/editing/resources/landing/landing.server";

import { getFormDataString } from "#lib/form-data";
import { isReleasable } from "#lib/content.server";
import { createReleaseAction } from "#lib/editing/core/releaseAction.server";
import {
  draftConflictMessage,
  readDraftGuard,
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

const sectionsIn = (file: LandingFile) => toLandingEditorValue(file).sections;

/** The words a refusal is said in, whichever of the ways it failed. */
const LANDING_REFUSAL_MESSAGE =
  "Nothing was restored: that version of the home page could not be read. Your current home page draft is unchanged.";

type RestoreVersionItem = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  href: string;
};

/** One section this version's record held, named by the id and title that record gives it. */
type RestoreRecordLine = {
  label: string;
  value: string;
};

type RestoreRecordTarget = {
  timestamp: number;
  scope: SnapshotScope;
  dateLabel: string;
  tierLabel: string;
  /** The version's own sections, listed in the order the version holds them. */
  items: RestoreRecordLine[];
  /** The plain-language comparison: this version's section count against the draft's own, both measured. */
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
  /** The whole home page record step 2 offers a restore of, or `null` while the picker is on step 1. */
  record: RestoreRecordTarget | null;
};

const attemptLandingRestore = async (
  params: RestoreLandingRecordParams,
): Promise<{ ok: true; file: LandingFile } | { ok: false }> => {
  try {
    return { ok: true, file: await restoreLandingRecordFromSnapshot(params) };
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(`landing restore: ${params.scope} version refused`, err);
    }

    return { ok: false };
  }
};

/** A version's sections, named the way the picker shows them. */
const recordLines = (
  sections: ReadonlyArray<LandingSection>,
): RestoreRecordLine[] =>
  sections.map((section, index) => ({
    label: `Section ${section.id} (${index + 1} of ${sections.length})`,
    value:
      section.title.trim() === ""
        ? "no title in this version"
        : `"${section.title}"`,
  }));

const buildRestorePanel = async ({
  url,
  landing,
  draftVersion,
}: {
  url: URL;
  landing: LandingEditorValue;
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
    ...(await listLandingEditorHistoryVersions(MAX_RESTORE_VERSIONS)),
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
    const snapshot = await readLandingEditorSnapshotRecord(scope, timestamp);
    const sections = sectionsIn(snapshot);
    const currentCount = landing.sections.length;

    panel.record = {
      timestamp,
      scope,
      dateLabel: formatVersionLabel(timestamp),
      tierLabel: tierLabel(scope),
      items: recordLines(sections),
      // Both counts are measured, not asserted: this version's own section count, and the draft's own, read
      // from the record the page is currently editing.
      comparison:
        `Restoring brings the whole home page back to the version saved ` +
        `${formatVersionLabel(timestamp)} ${tierLabel(scope)}, which held ` +
        `${sections.length} section${sections.length === 1 ? "" : "s"}. The home page you ` +
        `are editing now holds ${currentCount} section${currentCount === 1 ? "" : "s"}, and ` +
        `all ${currentCount} of them are replaced.`,
    };

    return panel;
  } catch (err) {
    if (!isHttpError(err)) {
      console.error(`landing restore: could not read ${scope} version`, err);
    }

    panel.note = RESTORE_READ_NOTE;

    return panel;
  }
};

/** The page title the restored record carries, for the line the editor is shown after it. */
const landingRecordTitle = (file: LandingFile): string => {
  const title = file.data?.data?.[0]?.attributes?.title?.trim();

  return title === undefined || title === "" ? "" : title;
};

const LANDING_EDITOR_STATUS: EditorStatusDescriptor = {
  noun: "Section",
  deletable: false,
  saved: { title: "Section saved", message: "Home page section saved." },
  refusalMessage: LANDING_REFUSAL_MESSAGE,
  record: { named: "the home page", note: "whole record, every section" },
  released: {
    title: "Home page released",
    message: (version) =>
      `The working draft was published to live (version ${version}).`,
  },
};

export const load: PageServerLoad = async ({ cookies, params, url }) => {
  requireEditorAccess(cookies);

  const file = await readLandingFile();
  await ensureLandingBaselineSnapshot(file);
  const landing = toLandingEditorValue(file);
  const fallbackSectionId = landing.sections[0]?.id ?? 0;
  const parsedSectionId = params.sid
    ? parseLandingEditorParam(params.sid)
    : null;
  const sectionId = parsedSectionId ?? fallbackSectionId;

  if (parsedSectionId === null && params.sid) {
    throw error(404, "Home page editor route not found.");
  }

  const selectedSection = selectLandingSection(landing, sectionId);

  if (!selectedSection) {
    throw error(404, "Home page section not found.");
  }

  const status = buildEditorStatus(url, LANDING_EDITOR_STATUS, {
    recordTitle: landingRecordTitle(file),
  });
  const restore = await buildRestorePanel({
    url,
    landing,
    draftVersion: file.timestamp,
  });

  return {
    // The copy this whole page was built from, named once here and carried by every form the page offers - the
    // save form and both restore forms in the picker.
    draftVersion: file.timestamp,
    editorEnabled: isEditorUnlockedForRequest(cookies),
    savedTitle: status?.title ?? null,
    savedMessage: status?.message ?? null,
    releaseAvailable: isReleasable("landing"),
    restore,
    editor: {
      key: landingEditorDefinition.key,
      label: landingEditorDefinition.label,
      fields: landingEditorDefinition.fields,
    },
    landing,
    selectedSection,
  };
};

export const actions: Actions = {
  save: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const candidate = parseLandingSectionForm(formData);
    const decoded = Schema.decodeUnknownResult(landingSectionC)(candidate);

    if (Result.isFailure(decoded) || !candidate.title.trim()) {
      return fail(400, {
        action: "save",
        message: "Please provide a section title before saving.",
        values: candidate,
      });
    }

    const section = decoded.success;

    // The draft this form was built from, against the draft the store holds now. The comparison is made
    // before anything is written - a refused save files no baseline snapshot and rewrites no record.
    const refusal = refuseIfDraftChanged({
      ...readDraftGuard(formData),
      current: (await readLandingFile()).timestamp,
      message: draftConflictMessage("save"),
    });

    if (refusal) {
      // `values: candidate` is the editor's own text, returned: a refusal that threw their section away would
      // be a worse outcome than the one it refused.
      return fail(refusal.status, {
        action: "save",
        message: refusal.message,
        values: candidate,
        conflict: true,
      });
    }

    // The image the pane carried, in the three shapes the form can post it in: an uploaded file
    // (replace or first set), the remove flag (writes `{ data: null }`, never a silently dropped
    // key), or neither (the section's stored envelope stays untouched - `section.image` stays
    // undefined and the upsert's spread preserves it).
    const imageRaw = formData.get("imageFile");
    const imageFile =
      imageRaw instanceof File && imageRaw.size > 0 ? imageRaw : null;
    const removeImage = formData.has("removeImage");

    // The file this replace or remove displaces, read before the upload so it can be deleted from
    // storage after the save lands. Only read when media changed - a text-only save stays one read.
    let displacedSource: LandingFile | undefined;
    let displacedUrl: string | undefined;
    if (imageFile || removeImage) {
      displacedSource = await readLandingFile();
      displacedUrl =
        displacedSource.data.data?.[0]?.attributes.page_details?.data?.find(
          (candidate) => candidate.id === section.id,
        )?.attributes.image?.data?.attributes.url;
    }

    // Built, not mutated: the decoded section's fields are readonly, and a
    // save that posts no media keeps the parsed section exactly as it came.
    let sectionToSave = section;
    if (imageFile && displacedSource) {
      const asset = await persistLandingUpload(imageFile);
      sectionToSave = {
        ...section,
        image: landingImageEnvelope(displacedSource, asset),
      };
    } else if (removeImage) {
      sectionToSave = { ...section, image: { data: null } };
    }

    try {
      await saveLandingSectionEditorValue(sectionToSave);
    } catch (err) {
      // The section is not in the draft the store holds - a stale or malformed POST. A 404, not a
      // "Section saved" redirect: nothing was saved, and saying it was would be a lie the editor
      // would act on.
      if (err instanceof LandingSectionNotFoundError) {
        return fail(404, {
          action: "save",
          message:
            "That section is no longer in the draft. Reload the page before editing again.",
          values: candidate,
        });
      }

      throw err;
    }

    // Best-effort cleanup of the displaced file: `deleteMediaByUrl` swallows storage errors, so a
    // failed delete never turns a saved section back into an error.
    if (imageFile || removeImage) {
      await deleteLandingMedia(displacedUrl);
    }

    throw redirect(303, `${landingEditorPath(section.id)}?saved=1`);
  },
  create: async ({ cookies }) => {
    requireEditorAccess(cookies);

    const section = await createLandingSectionEditorValue();

    throw redirect(303, `${landingEditorPath(section.id)}?saved=1`);
  },
  // The sublink picker's feed (ticket 056): the pane posts the post type it
  // selected and gets that key's live posts back. Kit refuses a `json()`
  // response from a form action and devalue-encodes action results, so the
  // list rides as a JSON string the pane parses itself. Unknown or empty
  // types answer with an empty list, never an error.
  candidates: async ({ cookies, request }) => {
    requireEditorAccess(cookies);

    const formData = await request.formData();
    const postType = getFormDataString(formData, "post_type").trim();

    return {
      candidatesJson: JSON.stringify(
        await listLandingSublinkCandidates(postType),
      ),
    };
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
      current = (await readLandingFile()).timestamp;
    } catch (err) {
      console.error(
        `landing restore: no draft to compare the posted version with`,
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

    const restored = await attemptLandingRestore({ scope, timestamp });

    if (!restored.ok) {
      throw redirect(303, `${url.pathname}?restore-failed=1`);
    }

    // A whole-record restore lands on the home page editor, named by a section this restored record actually
    // holds: the section a hand-typed URL was pointing at may not be in the version that just got restored,
    // and a redirect to a section the editor no longer contains is a 404 disguised as a success.
    const landing = toLandingEditorValue(restored.file);

    throw redirect(
      303,
      `${landingEditorPath(landing.sections[0]?.id ?? 0)}?restored=${timestamp}&scope=${scope}`,
    );
  },
  release: createReleaseAction(
    "landing",
    () => readLandingFile(),
    () => releaseLandingFile(),
  ),
};
