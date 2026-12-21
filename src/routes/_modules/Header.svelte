<script lang="ts">
  import "hamburgers/dist/hamburgers.css";
  import { page } from "$app/state";

  import { fade } from "svelte/transition";
  import { safeImageString } from "#lib/image";
  import { headlineForPathname } from "#lib/headline";
  import { captureBehavior } from "#lib/analytics";
  import { noScroll } from "#lib/body";

  import NavLink from "./NavLink.svelte";
  import NavMenu from "./NavMenu.svelte";
  import { headerNavLinks, type NavLinkData } from "./navLinks";

  // `logo` is `readPublicLayoutFile()`'s `attributes.image` - the Strapi media envelope `safeImageString` takes.
  // Naming the type (instead of `any`) is what lets `@typescript-eslint/no-explicit-any` stay on for this file.
  import type { StrapiImageData } from "#lib/typing/art";

  interface Props {
    logo: StrapiImageData;
    title: string;
    mobileTitle: string;
    editorEnabled: boolean;
    headerHeight: number;
  }

  let {
    logo,
    title,
    mobileTitle,
    editorEnabled,
    headerHeight = $bindable(),
  }: Props = $props();

  let toggleMenuActive = $state(false);

  let windowWidth: number | undefined = $state(undefined);

  let hamburgerButton = $state<HTMLButtonElement | undefined>(undefined);

  const dropdownMode = $derived((windowWidth ?? 1024) > 767.98);

  const editLayoutLink: NavLinkData = {
    label: "Edit layout",
    href: "/layout/edit",
    activePrefixes: ["/layout/edit"],
  };

  const dropdownItems = $derived<NavLinkData[]>(
    editorEnabled ? [...headerNavLinks, editLayoutLink] : headerNavLinks,
  );

  let headlineBit = $derived(headlineForPathname(page.url.pathname));

  const resetMenu = () => {
    toggleMenuActive = false;
  };

  const headlineClick = () => {
    resetMenu();
    captureBehavior("click header headline");
  };

  const logoClick = () => {
    resetMenu();
    captureBehavior("click header logo");
  };

  const clickNav = (elem: string) => {
    resetMenu();
    captureBehavior(`click header nav ${elem}`);
    if (dropdownMode) hamburgerButton?.focus();
  };

  const hamburgerClick = () => {
    toggleMenuActive = !toggleMenuActive;
    captureBehavior(`click mobile hamburger ${toggleMenuActive}`);
  };

  const windowKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      resetMenu();
      if (dropdownMode) hamburgerButton?.focus();
    }
  };
</script>

<svelte:window bind:innerWidth={windowWidth} onkeydown={windowKeydown} />
<svelte:body use:noScroll={toggleMenuActive} />

<header bind:clientHeight={headerHeight}>
  <div class="header-bg"></div>
  <div class="header-wrap">
    <div class="header-title">
      <a onclick={headlineClick} href="/" aria-label="Home">
        <h1>
          <span class="desktop-title">{title}</span><span class="mobile-title">
            {mobileTitle}
          </span>{headlineBit}
        </h1>
      </a>
    </div>
    <figure>
      <a onclick={logoClick} href="/" aria-label="Logo">
        <img src={`${safeImageString("thumbnail")(logo)}`} alt={title} />
      </a>
    </figure>
    <nav class:is-active={toggleMenuActive}>
      {#if toggleMenuActive}
        <div
          class="bg-overlay"
          role="button"
          tabindex="0"
          onclick={resetMenu}
          onkeypress={resetMenu}
          transition:fade|global={{ duration: 200 }}
        ></div>
      {/if}
      <ul class="header-links">
        {#each headerNavLinks as link (link.href)}
          <NavLink
            {link}
            variant="header"
            onclick={() => clickNav(link.label)}
          />
        {/each}
        {#if editorEnabled}
          <li class:active={page.url.pathname.startsWith("/layout/edit")}>
            <a onclick={() => clickNav("Edit layout")} href="/layout/edit">
              Edit layout
            </a>
          </li>
        {/if}
      </ul>
    </nav>
  </div>
  <div class="hamburger-wrap">
    <button
      bind:this={hamburgerButton}
      onclick={hamburgerClick}
      class="hamburger hamburger--spring"
      class:is-active={toggleMenuActive}
      type="button"
      aria-label="Toggle primary navigation"
      aria-expanded={toggleMenuActive}
      aria-controls={toggleMenuActive ? "header-nav-menu" : undefined}
    >
      <span class="hamburger-box">
        <span class="hamburger-inner"></span>
      </span>
    </button>
    {#if toggleMenuActive}
      <NavMenu
        bind:open={toggleMenuActive}
        items={dropdownItems}
        onSelect={clickNav}
      />
    {/if}
  </div>
</header>

<style>
  figure {
    height: 4rem;
    width: 4rem;
    position: absolute;
    left: 0;
    margin-left: -2rem;
    margin-top: 0.5rem;
    overflow: hidden;
    cursor: pointer;
    background: var(--b-lt);
    border: 0.33rem solid var(--b-md);
    border-radius: 50%;
  }
  img {
    height: 4rem;
    position: absolute;
  }
  header,
  .header-bg {
    width: 100%;
    height: var(--header-height);
  }
  header {
    display: flex;
    flex-grow: 1;
    justify-content: space-around;
    position: fixed;
    top: 0;
    z-index: 45;
  }
  .header-bg {
    max-width: none;
    position: absolute;
    border-bottom: var(--space-md) solid var(--p-dk);
    background-image: linear-gradient(var(--o-md) 75%, var(--o-dk));
  }
  h1 {
    font-size: 1.5rem;
    line-height: var(--header-height);
    white-space: nowrap;
  }
  h1 span {
    font-family: var(--font-th);
  }
  .mobile-title {
    display: none;
  }
  .desktop-title {
    display: inline;
  }

  nav {
    display: flex;
    justify-content: center;
  }
  ul {
    height: var(--header-height);
    display: none;
    justify-content: center;
    align-items: center;
    padding: 0;
    margin: 0;
    list-style: none;
    background: var(--background);
    background-size: contain;
  }

  .bg-overlay {
    display: none;
  }

  .hamburger-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  li {
    position: relative;
    height: 100%;
  }

  nav a {
    height: 100%;
    display: flex;
    align-items: center;
    padding: 0 1rem;
    letter-spacing: 0.1em;
    text-decoration: none;
    font-family: var(--font-th);
    font-size: 1.33rem;
    color: var(--b-dk);
    transition: transform 0.33s;
  }
  nav a:hover {
    transform: scale(1.15);
    color: var(--b-md);
  }

  .header-wrap {
    width: 100%;
    max-width: var(--wrapper-width);
    display: flex;
    justify-content: space-between;
    position: relative;
  }
  .header-title {
    height: 4rem;
    justify-self: flex-start;
    margin-left: 3rem;
  }
  .hamburger {
    padding: 0.333rem 1rem 0 0;
  }
  .hamburger-inner {
    transition: none;
  }
  .hamburger-inner,
  .hamburger-inner::before,
  .hamburger-inner::after {
    background-color: var(--b-dk);
  }
  .hamburger:hover .hamburger-inner,
  .hamburger:hover .hamburger-inner::before,
  .hamburger:hover .hamburger-inner::after {
    background-color: var(--b-md);
  }

  @media (min-width: 768px) {
    .hamburger-wrap {
      flex-shrink: 0;
    }
  }

  @media (max-width: 767.98px) {
    header {
      z-index: 55;
    }
    .hamburger {
      display: block;
      z-index: 120;
    }
    .bg-overlay {
      display: block;
    }
    .hamburger:hover,
    .hamburger.is-active {
      opacity: 1;
    }
    .header-bg {
      z-index: 115;
    }
    figure,
    .header-title {
      z-index: 120;
    }
    h1 {
      font-size: 1.2rem;
    }
    .mobile-title {
      display: inline;
    }
    .desktop-title {
      display: none;
    }
    ul {
      top: 0;
      display: flex;
      height: calc(100vh - var(--header-height) - 2rem - var(--space-md));
      width: 33.333%;
      margin-right: calc(-33.333% + -3.25rem);
      flex-direction: column;
      align-items: flex-start;
      justify-content: flex-start;
      position: fixed;
      right: 0;
      overflow-y: auto;
      z-index: 110;
      border-left: var(--space-md) solid var(--p-dk);
      padding: calc(var(--header-height) + 2rem + var(--space-md)) 2rem 0 1rem;
      transition: margin-right 0.5s ease-in-out;
      background-image: linear-gradient(var(--o-dk), var(--o-md) 20%);
    }
    .is-active ul {
      margin-right: 0;
    }

    li {
      height: auto;
    }
    li a {
      padding: 1rem 0;
    }
  }
</style>
