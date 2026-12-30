import { onDestroy } from "svelte";
import { mqBreakPoint } from "#lib/spacing";

const CLOSE_TRANSITION_MS = 350;

export function createNavSheet() {
  const sheet = $state({
    expanded: false,
    closing: false,
    sheetOffset: 0,
    subnavHeight: 0,
    scrollRequestUpdate: false,
    windowHeight: 0,
    windowWidth: 0,
    scrollY: 0,
  });

  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  const checkIsAbsolute = () => {
    if (sheet.windowWidth > mqBreakPoint) {
      sheet.expanded = false;
      return;
    }
    if (!sheet.scrollRequestUpdate) sheet.scrollRequestUpdate = true;
    if (!sheet.expanded && !sheet.closing) sheet.sheetOffset = computeOffset();
  };

  const refresh = () => checkIsAbsolute();

  const computeOffset = () => {
    if (typeof document === "undefined") return 0;
    const footer = document.querySelector("footer");
    if (!footer) return 0;
    const footerTopInView = footer.getBoundingClientRect().top;
    return Math.max(0, sheet.windowHeight - footerTopInView);
  };

  const toggle = () => {
    if (sheet.expanded) {
      sheet.expanded = false;
      return;
    }
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = undefined;
    }
    sheet.closing = false;
    sheet.sheetOffset = computeOffset();
    sheet.expanded = true;
  };

  let lastHandleHeight = 0;
  $effect(() => {
    const height = sheet.subnavHeight;
    if (height > 0 && !sheet.expanded && !sheet.closing) {
      lastHandleHeight = height;
    }
    if (
      (sheet.expanded || sheet.closing) &&
      lastHandleHeight > 0 &&
      height !== lastHandleHeight
    ) {
      sheet.subnavHeight = lastHandleHeight;
    }
  });

  let wasExpanded = false;
  $effect(() => {
    if (wasExpanded && !sheet.expanded && sheet.windowWidth <= mqBreakPoint) {
      sheet.closing = true;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        sheet.closing = false;
        closeTimer = undefined;
        sheet.sheetOffset = computeOffset();
      }, CLOSE_TRANSITION_MS);
    }
    wasExpanded = sheet.expanded;
  });

  $effect(() => {
    if (sheet.windowWidth > mqBreakPoint) return;
    if (sheet.expanded || sheet.closing) return;
    sheet.sheetOffset = computeOffset();
  });

  $effect(() => {
    document.body.classList.toggle("no-scroll", sheet.expanded);
  });

  onDestroy(() => {
    if (closeTimer) clearTimeout(closeTimer);
    if (typeof document !== "undefined") {
      document.body.classList.remove("no-scroll");
    }
  });

  return { sheet, refresh, toggle };
}
