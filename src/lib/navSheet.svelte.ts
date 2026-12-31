import { onDestroy } from "svelte";
import { mqBreakPoint } from "#lib/spacing";

export function createNavSheet() {
  const sheet = $state({
    expanded: false,
    isAbsolute: false,
    footerVisibleHeight: 0,
    subnavHeight: 0,
    scrollRequestUpdate: false,
    windowHeight: 0,
    windowWidth: 0,
    scrollY: 0,
  });

  const refreshFooterVisibility = () => {
    if (typeof document === "undefined") return;

    const footer = document.querySelector("footer");
    if (!(footer instanceof HTMLElement)) {
      sheet.footerVisibleHeight = 0;
      return;
    }

    const rect = footer.getBoundingClientRect();
    const dockOffset =
      rect.top < sheet.windowHeight
        ? sheet.windowHeight - Math.max(0, rect.top)
        : 0;
    sheet.footerVisibleHeight = Math.max(0, dockOffset);
  };

  const checkIsAbsolute = () => {
    if (sheet.windowWidth > mqBreakPoint) {
      sheet.expanded = false;
      sheet.isAbsolute = false;
      sheet.footerVisibleHeight = 0;
      return;
    }
    if (!sheet.scrollRequestUpdate) sheet.scrollRequestUpdate = true;
    refreshFooterVisibility();
    sheet.isAbsolute = sheet.footerVisibleHeight > 0;
  };

  const refresh = () => checkIsAbsolute();

  const toggle = () => {
    sheet.expanded = !sheet.expanded;
  };

  $effect(() => {
    const lockBody = sheet.expanded && sheet.footerVisibleHeight === 0;
    document.body.classList.toggle("no-scroll", lockBody);
  });

  onDestroy(() => {
    if (typeof document !== "undefined") {
      document.body.classList.remove("no-scroll");
    }
  });

  return { sheet, refresh, toggle };
}
