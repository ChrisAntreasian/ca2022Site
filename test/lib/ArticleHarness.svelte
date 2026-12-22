<script lang="ts">
  import { createRawSnippet, setContext } from "svelte";
  import { contextHeightKey, type LayoutElemH } from "#lib/spacing";
  import Article from "#lib/Article/index.svelte";
  import type { Item } from "#lib/Article/types";

  interface Props {
    item: Item;
    items: ReadonlyArray<Item>;
    analyticsKey?: string;
    parentRoute?: string;
    defaultHeadline?: string;
    wrapBasis?: number;
    withMain?: boolean;
  }

  let {
    item,
    items,
    analyticsKey = "test-article",
    parentRoute = "articles",
    defaultHeadline = "Articles",
    wrapBasis = 100,
    withMain = false,
  }: Props = $props();

  const heights: LayoutElemH = {
    getHeaderHeight: () => 60,
    getFooterHeight: () => 60,
  };

  setContext(contextHeightKey, heights);

  const overrideMain = createRawSnippet(() => ({
    render: () => `<p data-testid="main-override">custom main content</p>`,
  }));
</script>

{#if withMain}
  <Article
    {item}
    {items}
    {analyticsKey}
    {parentRoute}
    {defaultHeadline}
    {wrapBasis}
    main={overrideMain}
  />
{:else}
  <Article
    {item}
    {items}
    {analyticsKey}
    {parentRoute}
    {defaultHeadline}
    {wrapBasis}
  />
{/if}
