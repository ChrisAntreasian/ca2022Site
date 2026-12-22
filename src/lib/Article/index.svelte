<script lang="ts">
  import { captureBehavior, captureDetails } from "#lib/analytics";
  import { type Snippet } from "svelte";
  import { clientNavigate } from "#lib/history";
  import Shell from "./Shell.svelte";
  import Article from "./Article.svelte";
  import Item from "./Item.svelte";

  import type { Item as ItemT } from "./types";

  type ArticleProps = {
    item: ItemT;
    items: ReadonlyArray<ItemT>;
    analyticsKey: string;
    parentRoute: string;
    defaultHeadline: string;
    wrapBasis?: number;
    actionHref?: string | null;
    actionLabel?: string;
    children?: Snippet;
    main?: Snippet;
    navList?: Snippet;
  };

  let {
    item,
    items,
    analyticsKey,
    parentRoute,
    defaultHeadline,
    wrapBasis = 100,
    actionHref = null,
    actionLabel = "Edit post",
    children,
    main,
    navList,
  }: ArticleProps = $props();

  let expanded = $state(false);

  const setItem = (id: number) => (e: Event) => {
    e.preventDefault();
    const nextItem = items.find((i) => i.id === id);

    if (!nextItem) return;

    item = nextItem;
    clientNavigate(true)(`/${parentRoute}/${item.id}`, item.title);
  };

  const handleLinkClick = (e: Event, i: ItemT) => {
    if (i.id === item.id) return;
    setItem(i.id)(e);
    expanded = false;
    captureBehavior(
      `click ${analyticsKey}`,
      captureDetails({ id: i.id, name: i.title }),
    );
  };
</script>

<Shell activeTitle={item.title} bind:expanded {defaultHeadline} {wrapBasis}>
  {#snippet mainContent()}
    {#if main}
      {@render main()}
    {:else}
      <Article
        {item}
        subnavHeight={0}
        scrollRequestUpdate={false}
        measureHeight={0}
        {analyticsKey}
        {wrapBasis}
        {actionHref}
        {actionLabel}
      />
    {/if}
  {/snippet}

  {#snippet navContent()}
    {#if navList}
      {@render navList()}
    {:else}
      {#each items as i (i.id)}
        <Item {item} currentItem={i} {parentRoute} {handleLinkClick} />
      {/each}
    {/if}
    {@render children?.()}
  {/snippet}
</Shell>
