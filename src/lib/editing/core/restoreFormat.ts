import type { SnapshotScope } from "#lib/dataStore.server";

/**
 * The restore panel's shared plumbing, lifted out of the seven editor route
 * files (each `+page.server.ts` under `src/routes` that carries an edit
 * panel) where each carried its own byte-identical copy. Pure module: no
 * server state, so it is not a `.server.ts` module and tests import it
 * directly.
 */

/** How many of the newest versions the restore panel offers. */
export const MAX_RESTORE_VERSIONS = 5;

export const TIER_LABELS: Record<SnapshotScope, string> = {
  draft: "(draft)",
  live: "(published version)",
  legacy: "(pre-S3 copy)",
};

export const tierLabel = (scope: SnapshotScope) => TIER_LABELS[scope];

/** A version is named by a whole number of milliseconds - the same rule the stores name snapshot files by. */
const POSITIVE_INTEGER_RX = /^[1-9][0-9]*$/;

export const parsePositiveInteger = (raw: string | null): number | null => {
  if (raw === null || !POSITIVE_INTEGER_RX.test(raw)) return null;

  const value = Number(raw);

  return Number.isSafeInteger(value) ? value : null;
};

export const parseRestoreScope = (raw: string | null): SnapshotScope | null => {
  if (raw === "draft" || raw === "live" || raw === "legacy") return raw;

  return null;
};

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

/**
 * The version's local wall-clock label: "D Month YYYY at HH:MM" in the viewer's
 * own timezone. The getters are the local variants on purpose - ticket 018's
 * bug was a version stamped 7:03 PM Eastern rendered as "00:03" because every
 * getter here was the UTC one. The stored stamp stays an epoch millisecond;
 * only the rendering is timezone-relative.
 */
export const formatVersionLabel = (timestamp: number): string => {
  const stamp = new Date(timestamp);

  return `${stamp.getDate()} ${MONTH_NAMES[stamp.getMonth()]} ${stamp.getFullYear()} at ${String(
    stamp.getHours(),
  ).padStart(2, "0")}:${String(stamp.getMinutes()).padStart(2, "0")}`;
};

/**
 * The two notes the restore panel says when a restore cannot go ahead. Their
 * wording is generic - it names no resource - and was byte-identical in all
 * seven editor route files. The per-resource `RESTORE_REFUSAL_MESSAGE` stays
 * in each route file: those name their own resource and are not duplicates.
 */
export const RESTORE_READ_NOTE =
  "That version could not be read. Pick a version from the list below - nothing has been written to your draft.";

export const RESTORE_NAME_NOTE =
  "A version to restore must be named by a timestamp and one of draft, live or legacy. Pick a version from the list below.";
