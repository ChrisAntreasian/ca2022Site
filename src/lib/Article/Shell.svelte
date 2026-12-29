<script lang="ts">
  import { mqBreakPoint } from "#lib/spacing";
  import { onMount, type Snippet } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { fade } from "svelte/transition";

  import Nav from "./Nav.svelte";
  type ShellProps = {
    activeTitle: string;
    defaultHeadline: string;
    wrapBasis?: number;
    expanded?: boolean;
    subnavHeight?: number;
    navContent?: Snippet;
    mainContent?: Snippet;
  };

  let {
    activeTitle,
    defaultHeadline,
    expanded = $bindable(false),
    // Bindable so a consumer outside the snippet (EditorShell) can read the live height of the
    // mobile bottom-sheet handle and reserve space for it; Nav keeps writing it.
    subnavHeight = $bindable(0),
    navContent,
    mainContent,
  }: ShellProps = $props();

  let contentHeight: number = $state(0);
  let measureHeight: number = $state(0);
  let scrollRequestUpdate: boolean = $state(false);

  let windowHeight: number = $state(0);
  let windowWidth: number = $state(0);
  let scrollY: number = $state(0);

  /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- assigned by the window onresize handler
  below and read nowhere in this component. Deleting that write is a layout change, not a lint fix. */
  let isAbsolute: boolean = $state(false);

  const checkIsAbsolute = () => {
    if (windowWidth > mqBreakPoint) return;
    if (!scrollRequestUpdate) scrollRequestUpdate = true;

    isAbsolute = scrollY + windowHeight - subnavHeight > measureHeight;
  };

  // `<svelte:window onresize=...>` is the v5 spelling of the special element; a raw `<window>` is the
  // deprecated v4 form. It points at the same `checkIsAbsolute` run on navigation and on mount.
  afterNavigate(checkIsAbsolute);
  onMount(checkIsAbsolute);

  $effect(() => {
    if (scrollY || windowWidth || contentHeight) checkIsAbsolute();
  });
</script>

<svelte:window onresize={checkIsAbsolute} />

<section
  class="w-sidebar"
  transition:fade|global={{ duration: 300 }}
  bind:clientHeight={contentHeight}
>
  {@render mainContent?.()}
  <Nav
    {activeTitle}
    {contentHeight}
    {measureHeight}
    {scrollRequestUpdate}
    bind:subnavHeight
    bind:expanded
    {defaultHeadline}
  >
    {@render navContent?.()}
  </Nav>
</section>
