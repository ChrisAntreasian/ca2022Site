<script lang="ts">
  import { page } from "$app/state";

  import { navLinkActive, type NavLinkData } from "./navLinks";

  interface Props {
    items: NavLinkData[];
    open: boolean;
    onSelect?: (label: string) => void;
  }

  let { items, open = $bindable(false), onSelect }: Props = $props();

  const close = () => {
    open = false;
  };
</script>

<div
  class="nav-menu-scrim"
  role="button"
  tabindex="0"
  aria-label="Close menu"
  onclick={close}
  onkeypress={close}
></div>
<div class="nav-menu">
  <span class="nav-menu-caret"></span>
  <ul id="header-nav-menu" aria-label="Site sections">
    {#each items as item (item.href)}
      <li class:active={navLinkActive(item, page.url.pathname)}>
        <a href={item.href} onclick={() => onSelect?.(item.label)}>
          {item.label}
        </a>
      </li>
    {/each}
  </ul>
</div>

<style>
  .nav-menu-scrim {
    position: fixed;
    inset: 0;
    z-index: 50;
  }
  .nav-menu {
    position: absolute;
    top: calc(100% + 0.5rem);
    right: 0;
    z-index: 60;
    background: var(--w-xl);
    border: var(--space-md) solid var(--y-md);
    border-radius: 0.666rem;
  }
  .nav-menu-caret {
    position: absolute;
    top: -0.5rem;
    right: 1rem;
    width: 0;
    height: 0;
    border-left: 0.5rem solid transparent;
    border-right: 0.5rem solid transparent;
    border-bottom: 0.5rem solid var(--y-md);
  }
  .nav-menu ul {
    margin: 0;
    padding: 0.5rem 0;
    list-style: none;
  }
  .nav-menu li {
    position: relative;
  }
  .nav-menu a {
    display: flex;
    align-items: center;
    padding: 0.5rem 1.5rem 0.5rem 1rem;
    letter-spacing: 0.1em;
    text-decoration: none;
    font-family: var(--font-th);
    font-size: 1.33rem;
    color: var(--b-dk);
    white-space: nowrap;
  }
  .nav-menu a:hover {
    color: var(--b-md);
  }
  .nav-menu li.active a {
    color: var(--b-md);
  }
  @media (max-width: 767.98px) {
    .nav-menu-scrim,
    .nav-menu {
      display: none;
    }
  }
</style>
