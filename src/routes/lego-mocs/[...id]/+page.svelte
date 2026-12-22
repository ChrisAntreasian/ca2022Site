<script lang="ts">
  import type { PageServerData } from "./$types";
  import Article from "#lib/Article/index.svelte";
  import TextItem from "#lib/Article/TextItem.svelte";
  import type { Item as ArticleItem } from "#lib/Article/types";
  import { legoMocsEditorPath } from "#lib/editing/resources/lego-mocs/lego-mocs-editor";
  import type { LegoMocImage } from "./+page.server";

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

  let drilledOut = $state(false);
  let selectedImageKey: number | null = $state(null);

  const activeImage: LegoMocImage | null = $derived(
    data.creation
      ? (data.creation.images.find((image) => image.key === selectedImageKey) ??
          data.creation.images[0] ??
          null)
      : null,
  );

  const selectImage = (key: number) => {
    selectedImageKey = key;
  };

  const imageRowLabel = (image: LegoMocImage) =>
    image.dateLabel || image.url.split("?")[0].split("/").pop() || "image";
</script>

{#snippet imageNav()}
  <TextItem label="Back" onclick={() => (drilledOut = true)} />
  {#each data.creation?.images ?? [] as image (image.key)}
    <TextItem
      label={imageRowLabel(image)}
      active={activeImage?.key === image.key}
      onclick={() => selectImage(image.key)}
    />
  {/each}
{/snippet}

<svelte:head>
  <title>Lego Mocs</title>
</svelte:head>

{#if data.creation}
  {#key data.creation.id}
    <Article
      item={selectedItem}
      items={navItems}
      analyticsKey="lego moc"
      parentRoute="lego-mocs"
      defaultHeadline="Lego Mocs"
      actionHref={editHref}
      actionLabel="Edit mocs"
      navList={drilledOut ? undefined : imageNav}
    >
      {#snippet main()}
        <LegoMocsGallery
          creation={data.creation}
          selectedKey={activeImage?.key ?? null}
          onSelectImage={selectImage}
          actionHref={editHref}
          actionLabel="Edit mocs"
        />
      {/snippet}
    </Article>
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
