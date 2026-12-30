import { onDestroy } from "svelte";
import { mqBreakPoint } from "#lib/spacing";

export function createNavSheet(measure: () => number) {
  const sheet = $state({
    expanded: false,
    isAbsolute: false,
    subnavHeight: 0,
    scrollRequestUpdate: false,
    windowHeight: 0,
    windowWidth: 0,
    scrollY: 0,
  });

  const checkIsAbsolute = () => {
    if (sheet.windowWidth > mqBreakPoint) {
      sheet.expanded = false;
      return;
    }
    if (!sheet.scrollRequestUpdate) sheet.scrollRequestUpdate = true;
    sheet.isAbsolute =
      sheet.scrollY + sheet.windowHeight - sheet.subnavHeight > measure();
  };

  const refresh = () => checkIsAbsolute();

  const toggle = () => {
    sheet.expanded = !sheet.expanded;
  };

  $effect(() => {
    document.body.classList.toggle("no-scroll", sheet.expanded);
  });

  onDestroy(() => {
    if (typeof document !== "undefined") {
      document.body.classList.remove("no-scroll");
    }
  });

  return { sheet, refresh, toggle };
}
