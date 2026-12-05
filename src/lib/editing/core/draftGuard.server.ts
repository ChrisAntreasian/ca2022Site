import { getFormDataString } from "#lib/form-data";

/**
 * Card T9 - the draft a form was built from, and the draft the store holds now.
 *
 * Every editor page is built out of one draft file, and the page knows that file's own `timestamp`. It hands
 * that number to every form on the page in a hidden field named `draftVersion`, and every form that writes the
 * draft has to name it back. An editor who loads the page and then lets somebody else save - another tab,
 * another laptop, a deploy that re-seeded the drafts - is holding a form built from a copy the store does not
 * hold any more. Saving from that form overwrites the copy that won, and the editor's own text is the thing
 * that lands there.
 *
 * The rule is therefore a comparison of two numbers, and it lives here rather than in the restore seam or in
 * each route: the seam's job is to protect what a write replaces, and the seam stays generic. This module is
 * what decides whether a write is *allowed to be attempted at all*, and it decides it before a route touches a
 * store - which is also why a refused action files no baseline snapshot and writes nothing anywhere.
 *
 * A `draftVersion` this module cannot read is a mismatch, not a pass: a form that never named the draft it was
 * built from is exactly the case this guard exists for, and refusing it is the honest answer. The opt-in is the
 * only way through it, and `overwrite` is honoured only when the form's own `overwrite` field is the literal
 * word `true` - a ticked checkbox, not a truthy value, and not something a link or a query string can carry
 * because the guard only ever reads the posted form.
 *
 * Which writes this guard stands over is the same list the card named: the seven save actions and the seven
 * restore actions. Two draft-adjacent writes are not among them, and they are named here rather than hidden:
 * a `?/delete` button sits inside the same form this guard's field is carried through, so it posts a
 * `draftVersion` this guard never compares, and the poems editor's `?/release` button posts a form of its own
 * that carries no `draftVersion` at all. A delete writes a draft the entry was taken out of, and it refuses an
 * id that is not a whole number or not in the draft, but it never asks which draft it was called from. A
 * release writes live rather than the draft, and its only pre-write check is `requireReleasable`, which asks
 * whether the key has a live tier to overwrite and whether live content comes from S3 at all - never which copy
 * the editor was looking at. What neither of them asks is the question this guard exists to ask, so an editor
 * deleting the last entry out of a copy of the draft somebody else has since saved over is refused by nothing,
 * and a release publishing a draft the editor was not shown is refused by nothing. That is a hole this card
 * does not close.
 */

/**
 * A draft version is a whole number of milliseconds, or `0` for a copy that has never been stamped. `0` is a
 * legal value and not a failure: the bundled copies a key falls back to before its first write carry their
 * build-time stamp, and a draft this key has never written has no stamp to compare with. Everything else -
 * empty, negative, `12.5`, `abc`, a leading zero - is unparseable.
 */
const DRAFT_VERSION_RX = /^(0|[1-9][0-9]*)$/;

export const OVERWRITE_FIELD = "overwrite";

/** The words a refusal is said in, in the two shapes an editor can be refused in. */
export const draftConflictMessage = (kind: "save" | "restore"): string =>
  kind === "save"
    ? "The draft this form was built from is no longer the draft the store holds: something else saved while this page was open. Nothing was saved, and the text you typed is still in this form. Reload this page, copy your work out of this form into the newer draft and save it there, or tick the box this page shows and save, which writes your copy over the newer draft on purpose."
    : "The draft this page was built from is no longer the draft the store holds: something else saved while this page was open. Nothing was restored, and your current draft is unchanged. Reload this page, then open the version you want out of the newer draft's own saved-version list.";

/** Read a `draftVersion` form value as the number the page that built the form was holding. */
export const parseDraftVersion = (raw: string | null): number | null => {
  if (raw === null || !DRAFT_VERSION_RX.test(raw)) return null;

  const value = Number(raw);

  return Number.isSafeInteger(value) ? value : null;
};

/**
 * Both fields the guard needs, read out of one form.
 *
 * They arrive together because the form carries them together: the draft the page was built from, and the
 * editor's second, deliberate act of naming the overwrite. A form that carries neither reads as a stale page
 * that is not allowed to overwrite anything, which is the default state and the whole point of the guard.
 *
 * `draftVersion` is trimmed before it is read because a text field is what carries it; `overwrite` is not, and
 * is matched against the one string a checkbox posts. The guard does not decide that ` true` or `TRUE` is a
 * well-enough-formed way to name an overwrite: it is looking for the field the form itself set.
 */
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

/**
 * Has the draft moved since the page was built?
 *
 * `null` on either side means the comparison cannot be made, and a comparison that cannot be made is refused:
 * a form that did not name its draft was built by a page that never saw the current one, and a current draft
 * with no stamp is a copy this module has no way to match a submitted version against.
 */
export const draftChangedSince = (
  submittedVersion: number | null,
  currentVersion: number | null,
): boolean =>
  submittedVersion === null ||
  currentVersion === null ||
  submittedVersion !== currentVersion;

export type DraftGuardRefusal = { status: number; message: string };

/**
 * The helper every save and restore action calls.
 *
 * It answers `null` when the action may go on - either the draft still is the copy the form was built from, or
 * the editor named the overwrite with the field the guard itself set - and otherwise the refusal the action is
 * obliged to return. The refusal carries its own status and its own sentence, and nothing else: no write, no
 * baseline, no store call. A route returns it through `fail(...)` with the form's values so the text an editor
 * typed is not the price of the refusal.
 */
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
