<script lang="ts">
  import Arrow from "#lib/arrow/Arrow.svelte";
  import { toRem } from "#lib/spacing";
  import { captureBehavior } from "#lib/analytics";
  import { type Snippet } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { fade } from "svelte/transition";
  import { createNavSheet } from "#lib/navSheet.svelte";
  type NavProps = {
    activeTitle: string;
    contentHeight: number;
    measureHeight: number;
    scrollRequestUpdate: boolean;
    defaultHeadline: string;
    showMobileNav?: boolean;
    children?: Snippet;
    subnavHeight: number;
    expanded: boolean;
  };

  let {
    activeTitle,
    contentHeight,
    measureHeight,
    defaultHeadline,
    showMobileNav = true,
    subnavHeight = $bindable(),
    expanded = $bindable(false),
    children,
  }: NavProps = $props();

  const { sheet, refresh, toggle } = createNavSheet();

  let scrollLogged = false;
  let headerBottom = $state(0);
  let handleHeight = $state(48);

  $effect(() => {
    sheet.expanded = expanded;
  });
  $effect(() => {
    expanded = sheet.expanded;
    subnavHeight = sheet.subnavHeight;
  });

  const navHeight = $derived(
    Math.max(
      Math.min(
        sheet.windowHeight * 0.72,
        sheet.windowHeight -
          headerBottom -
          handleHeight -
          sheet.footerVisibleHeight,
      ),
      0,
    ),
  );

  const refreshLayout = () => {
    if (typeof document !== "undefined") {
      const header = document.querySelector("header");
      if (header instanceof HTMLElement) {
        headerBottom = header.getBoundingClientRect().bottom;
      }
    }

    refresh();
  };

  afterNavigate(refreshLayout);

  $effect(() => {
    if (
      sheet.scrollY ||
      sheet.windowWidth ||
      contentHeight ||
      measureHeight ||
      sheet.expanded
    ) {
      refreshLayout();
    }
  });

  const handleMNavHandle = () => {
    toggle();
    captureBehavior("click expand mobile nav", { expanded: sheet.expanded });
    scrollLogged = false;
  };

  const scrollMNav = () => {
    if (!scrollLogged) {
      captureBehavior("scroll mobile nav");
      scrollLogged = true;
    }
  };
</script>

<svelte:window
  bind:innerHeight={sheet.windowHeight}
  bind:innerWidth={sheet.windowWidth}
  bind:scrollY={sheet.scrollY}
  onresize={refreshLayout}
/>

{#if sheet.expanded}
  <div
    class="bg-overlay nav-sheet-overlay"
    style={`bottom: calc(${toRem(sheet.footerVisibleHeight)}rem + 1px);`}
    role="button"
    tabindex="0"
    onclick={handleMNavHandle}
    onkeypress={handleMNavHandle}
    transition:fade|global={{ duration: 200 }}
  ></div>
{/if}

<nav
  class="bnav bnav-aside subnav"
  class:absolute={sheet.isAbsolute}
  class:mobile-hidden={!showMobileNav}
  bind:clientHeight={sheet.subnavHeight}
  style={`--footer-offset: ${toRem(sheet.footerVisibleHeight)}rem`}
>
  <div class="subnav-wrap">
    <button
      class="subnav-handle"
      bind:clientHeight={handleHeight}
      onclick={handleMNavHandle}
      onkeypress={handleMNavHandle}
    >
      <h3>{sheet.expanded ? defaultHeadline : activeTitle}</h3>
      <div class="subnav-action">
        <Arrow
          direction={sheet.expanded ? "bottom" : "top"}
          color="white"
          size="medium"
        />
      </div>
    </button>
    <div class="subnav-content">
      <ul
        onscroll={scrollMNav}
        class:expanded={sheet.expanded}
        style="--nav-height: {toRem(navHeight)}rem"
      >
        {@render children?.()}
      </ul>
    </div>
  </div>
</nav>

<style>
  ul {
    line-height: 2rem;
    letter-spacing: 0.01rem;
    padding: 1rem 2rem 2rem;
  }
  @media (max-width: 767.98px) {
    nav.mobile-hidden {
      display: none;
    }
    nav {
      z-index: 50;
    }
    ul {
      padding: 0;
    }
  }
</style>
