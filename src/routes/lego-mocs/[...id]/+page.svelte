<script lang="ts">
  import type { PageServerData } from "./$types";
  import type { Item as ArticleItem } from "#lib/Article/types";
  import { legoMocsEditorPath } from "#lib/editing/resources/lego-mocs/lego-mocs-editor";

  import PostView from "../_components/PostView.svelte";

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
    data.creations.map((creation, index) => ({
      id: creation.id,
      title: `Moc ${index + 1}`,
      slug: creation.title,
      body: "",
    })),
  );
</script>

<svelte:head>
  <title>Lego Mocs</title>
</svelte:head>

{#if data.creation}
  {#key data.creation.id}
    <PostView creation={data.creation} {navItems} {editHref} />
  {/key}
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
