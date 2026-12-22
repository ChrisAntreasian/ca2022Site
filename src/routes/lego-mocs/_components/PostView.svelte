<script lang="ts">
  import Article from "#lib/Article/index.svelte";
  import type { Item as ArticleItem } from "#lib/Article/types";
  import type { LegoMocCreation } from "../[...id]/+page.server";

  import LegoMocsGallery from "./LegoMocsGallery.svelte";

  interface Props {
    creation: LegoMocCreation;
    navItems: ReadonlyArray<ArticleItem>;
    editHref: string | null;
  }

  let { creation, navItems, editHref }: Props = $props();

  const selectedItem: ArticleItem = $derived({
    id: creation.id,
    title: creation.title,
    body: "",
  });
</script>

<Article
  item={selectedItem}
  items={navItems}
  analyticsKey="lego moc"
  parentRoute="lego-mocs"
  defaultHeadline="Lego Mocs"
>
  {#snippet main()}
    <LegoMocsGallery {creation} actionHref={editHref} actionLabel="Edit mocs" />
  {/snippet}
</Article>
