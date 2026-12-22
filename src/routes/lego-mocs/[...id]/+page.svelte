<script lang="ts">
  import type { PageServerData } from "./$types";
  import Article from "#lib/Article/index.svelte";
  import type { Item as ArticleItem } from "#lib/Article/types";
  import { legoMocsEditorPath } from "#lib/editing/resources/lego-mocs/lego-mocs-editor";

  import LegoMocsGallery from "../_components/LegoMocsGallery.svelte";

  interface Props {
    data: PageServerData;
  }

  let { data }: Props = $props();

  const editHref = $derived(
    data.editorEnabled && data.creation
      ? legoMocsEditorPath(data.creation.id)
      : null,
  );

  const navItems: ReadonlyArray<ArticleItem> = $derived(
    data.creations.map((creation) => ({
      id: creation.id,
      title: creation.title,
      body: "",
    })),
  );

  const selectedItem: ArticleItem = $derived(
    data.creation
      ? { id: data.creation.id, title: data.creation.title, body: "" }
      : { id: 0, title: "", body: "" },
  );
</script>

<svelte:head>
  <title>Lego Mocs</title>
</svelte:head>

{#if data.creation}
  <Article
    item={selectedItem}
    items={navItems}
    analyticsKey="lego moc"
    parentRoute="lego-mocs"
    defaultHeadline="Lego Mocs"
    actionHref={editHref}
    actionLabel="Edit mocs"
  >
    {#snippet main()}
      <LegoMocsGallery
        creation={data.creation}
        actionHref={editHref}
        actionLabel="Edit mocs"
      />
    {/snippet}
  </Article>
{:else}
  <section class="lego-mocs-empty">
    <p>No mocs on the page yet. Check back soon.</p>
  </section>
{/if}

<style>
  .lego-mocs-empty {
    display: flex;
    justify-content: center;
    padding: calc(var(--space-md) + 1rem) 1rem 3rem;
  }

  .lego-mocs-empty p {
    font-family: "josefin-italic";
  }
</style>
