// The status line an editor page shows after a save, delete, release or restore, built from the
// redirect the action just issued. Ten editor pages carried a local copy of this pair of functions;
// the skeleton was identical everywhere and only the wording differed, so the wording moved into a
// per-key descriptor and the skeleton moved here. The rendered strings are pinned by the editor
// route tests - if a page's copy and this builder disagree, the pin is right and the descriptor is
// wrong.
import {
  formatVersionLabel,
  parsePositiveInteger,
  parseRestoreScope,
  tierLabel,
} from "./restoreFormat";

export type EditorStatus = { title: string; message: string };

export type EditorStatusDescriptor = {
  /** The key's noun - "Poem", "Quintuplapus entry" - drives the deleted/saved wording. */
  noun: string;
  /** The `?deleted=1` branch: entry-list editors have it, whole-record editors do not. */
  deletable: boolean;
  /** Overrides the `${noun} saved` pair when the page's wording is not the noun's. */
  saved?: { title: string; message: string };
  /** Entry-list keys: the phrase the restore line falls back to when the entry cannot be named; whole-record keys leave it out. */
  entryFallback?: string;
  /** The page's own refusal wording - each key names its content differently. */
  refusalMessage: string;
  /** The poems-only `?released=<version>` branch. */
  released?: { title: string; message: (version: string) => string };
  /** Whole-record keys: the record's base name and its scope note in the restore line. */
  record?: { named: string; note: string };
};

export type EditorStatusContext = {
  /** Whole-record keys: the record's own title, already trimmed, "" when it carries none. */
  recordTitle?: string;
  /** Entry-list keys: the current entries, so the restore line can name the restored entry. */
  entries?: ReadonlyArray<{ id: number; title?: string | null }>;
};

export const buildEditorStatus = (
  url: URL,
  descriptor: EditorStatusDescriptor,
  context: EditorStatusContext = {},
): EditorStatus | null => {
  if (descriptor.deletable && url.searchParams.get("deleted") === "1") {
    return {
      title: `${descriptor.noun} deleted`,
      message: `${descriptor.noun} deleted.`,
    };
  }

  if (url.searchParams.get("saved") === "1") {
    return (
      descriptor.saved ?? {
        title: `${descriptor.noun} saved`,
        message: `${descriptor.noun} saved.`,
      }
    );
  }

  if (descriptor.released) {
    const released = url.searchParams.get("released");

    if (released) {
      return {
        title: descriptor.released.title,
        message: descriptor.released.message(released),
      };
    }
  }

  if (url.searchParams.has("restore-failed")) {
    return {
      title: "Nothing restored",
      message: descriptor.refusalMessage,
    };
  }

  return buildRestoreStatus(url, descriptor, context);
};

const buildRestoreStatus = (
  url: URL,
  descriptor: EditorStatusDescriptor,
  context: EditorStatusContext,
): EditorStatus | null => {
  const rawTimestamp = url.searchParams.get("restored");

  if (rawTimestamp === null) return null;

  const timestamp = parsePositiveInteger(rawTimestamp);

  if (timestamp === null) return null;

  const scope = parseRestoreScope(url.searchParams.get("scope"));
  const tier = scope === null ? "" : ` ${tierLabel(scope)}`;

  if (descriptor.record) {
    // Whole record: the `entry` param plays no part - there is one record, and the line names
    // it and what the restore replaced.
    const title = context.recordTitle ?? "";
    const named =
      title === ""
        ? descriptor.record.named
        : `${descriptor.record.named} ("${title}")`;

    return {
      title: "Restore complete",
      message: `Restored ${named} - ${descriptor.record.note} - from the version saved ${formatVersionLabel(
        timestamp,
      )}${tier}.`,
    };
  }

  const entryId = parsePositiveInteger(url.searchParams.get("entry"));

  if (entryId === null) return null;

  const title = context.entries
    ?.find((entry) => entry.id === entryId)
    ?.title?.trim();

  return {
    title: "Restore complete",
    message: `Restored ${
      title ? `"${title}"` : (descriptor.entryFallback ?? "")
    } from the version saved ${formatVersionLabel(timestamp)}${tier}.`,
  };
};
