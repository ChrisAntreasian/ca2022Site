import {
  formatVersionLabel,
  parsePositiveInteger,
  parseRestoreScope,
  tierLabel,
} from "./restoreFormat";

export type EditorStatus = { title: string; message: string };

export type EditorStatusDescriptor = {
  noun: string;
  deletable: boolean;
  saved?: { title: string; message: string };
  entryFallback?: string;
  refusalMessage: string;
  released?: { title: string; message: (version: string) => string };
  record?: { named: string; note: string };
};

export type EditorStatusContext = {
  recordTitle?: string;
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
    const rawReleased = url.searchParams.get("released");
    const released =
      rawReleased === null ? null : parsePositiveInteger(rawReleased);

    if (released !== null) {
      return {
        title: descriptor.released.title,
        message: descriptor.released.message(String(released)),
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
