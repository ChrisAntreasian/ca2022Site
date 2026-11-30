<script lang="ts">
  import "../app.css";

  import { onMount } from "svelte";
  import { setContext } from "svelte";
  import { contextHeightKey } from "#lib/spacing";

  import Header from "./_modules/Header.svelte";
  import Footer from "./_modules/Footer.svelte";

  import type { LayoutServerData } from "./$types";
  import { initMixpanel } from "#lib/analytics";

  // `headerHeight` and `footerHeight` were never props: SvelteKit instantiates the root layout with `data` and
  // `children` and nothing else, and these two are written by `bind:clientHeight` on `<Header>` and `<Footer>` at
  // the bottom of this file, then handed to pages through the `contextHeightKey` context right below them. Being
  // declared in `interface Props` as `$bindable()` is what made `svelte/valid-prop-names-in-kit-pages` call a route
  // component's exports page-shaped. As `$state` locals the rule is satisfied without changing one binding.
  interface Props {
    data: LayoutServerData;
    children?: import("svelte").Snippet;
  }

  let headerHeight = $state(0);
  let footerHeight = $state(0);

  let { data, children }: Props = $props();

  onMount(() => {
    initMixpanel();
  });

  setContext(contextHeightKey, {
    getHeaderHeight: () => headerHeight,
    getFooterHeight: () => footerHeight,
  });
</script>

<Header
  logo={data.logo}
  title={data.title}
  mobileTitle={data.mobileTitle}
  editorEnabled={data.editorEnabled}
  bind:headerHeight
/>

<main>{@render children?.()}</main>

<Footer bind:footerHeight />

<style>
  main {
    position: relative;
    width: 100%;
    max-width: var(--wrapper-width);
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    box-sizing: border-box;
    margin: 0 auto;
    border-left: var(--space-md) solid var(--p-dk);
    border-right: var(--space-md) solid var(--b-dk);
    background: var(--w-xl);
  }

  main:before,
  main:after {
    content: "";
    display: block;
    position: absolute;
    height: 100%;
    width: 64rem;
    z-index: -99;
    opacity: 0.6;
    top: 0;
    background: repeating-conic-gradient(var(--b-dk) 0 2%, var(--b-lt) 0 4%) 80%;
    background-blend-mode: multiply;
    background-size: 64rem 64rem;
    background-color: transparent;
    background-position: top;
    mix-blend-mode: luminosity;
  }
  main:before {
    left: 0;
    margin-left: -30rem;
  }
  main:after {
    right: 0;
    margin-right: -30rem;
  }
  @media (max-width: 767.98px) {
    main {
      border: none;
    }
  }
</style>
