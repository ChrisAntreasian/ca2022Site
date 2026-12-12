import type { SnapshotScope } from "#lib/dataStore.server";

export const MAX_RESTORE_VERSIONS = 5;

export const TIER_LABELS: Record<SnapshotScope, string> = {
  draft: "(draft)",
  live: "(published version)",
  legacy: "(pre-S3 copy)",
};

export const tierLabel = (scope: SnapshotScope) => TIER_LABELS[scope];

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

export const formatVersionLabel = (timestamp: number): string => {
  const stamp = new Date(timestamp);

  return `${stamp.getDate()} ${MONTH_NAMES[stamp.getMonth()]} ${stamp.getFullYear()} at ${String(
    stamp.getHours(),
  ).padStart(2, "0")}:${String(stamp.getMinutes()).padStart(2, "0")}`;
};

export const RESTORE_READ_NOTE =
  "That version could not be read. Pick a version from the list below - nothing has been written to your draft.";

export const RESTORE_NAME_NOTE =
  "A version to restore must be named by a timestamp and one of draft, live or legacy. Pick a version from the list below.";
