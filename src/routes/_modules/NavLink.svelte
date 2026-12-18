<script lang="ts">
  import { page } from "$app/state";

  import { navLinkActive, type NavLinkData } from "./navLinks";

  interface Props {
    link: NavLinkData;
    variant: "header" | "footer";
    onclick?: (event: MouseEvent) => void;
    onkeypress?: (event: KeyboardEvent) => void;
  }

  let { link, variant, onclick, onkeypress }: Props = $props();
</script>

<li
  class={variant === "header" ? "nav-header-link" : "nav-footer-link"}
  class:active={navLinkActive(link, page.url.pathname)}
>
  <a href={link.href} {onclick} {onkeypress}>{link.label}</a>
</li>

<style>
  li {
    position: relative;
  }
  .nav-header-link {
    height: 100%;
  }
  .nav-header-link a {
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
  .nav-header-link a:hover {
    transform: scale(1.15);
    color: var(--b-md);
  }
  .nav-footer-link {
    display: flex;
    align-items: center;
    padding: 0.25rem 0;
  }
  .nav-footer-link a {
    color: var(--off-bk);
    font-size: 1rem;
    letter-spacing: 0.05em;
    text-decoration: none;
    transition: color 0.2s linear;
    transition: transform 0.1s linear;
    color: var(--b-dk);
    font-family: "josefin-bold";
  }
  .nav-footer-link a:hover {
    transform: scale(1.15);
    color: var(--b-md);
  }
  @media (max-width: 767.98px) {
    .nav-header-link {
      height: auto;
    }
    .nav-header-link a {
      padding: 1rem 0;
    }
  }
</style>
