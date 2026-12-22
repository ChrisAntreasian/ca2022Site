<script lang="ts">
  import Article from "#lib/Article/index.svelte";
  import TextItem from "#lib/Article/TextItem.svelte";
  import type { Item as ArticleItem } from "#lib/Article/types";
  import type { LegoMocCreation, LegoMocImage } from "../[...id]/+page.server";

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

  let showPosts = $state(false);
  let selectedImageKey: number | null = $state(null);

  const activeImage: LegoMocImage | null = $derived(
    creation.images.find((image) => image.key === selectedImageKey) ??
      creation.images[0] ??
      null,
  );

  const selectImage = (key: number) => {
    selectedImageKey = key;
  };

  const imageRowLabel = (image: LegoMocImage) =>
    image.dateLabel || image.url.split("?")[0].split("/").pop() || "image";
</script>

{#snippet imageNav()}
  <TextItem label="Back" onclick={() => (showPosts = true)} />
  {#each creation.images as image (image.key)}
    <TextItem
      label={imageRowLabel(image)}
      active={activeImage?.key === image.key}
      onclick={() => selectImage(image.key)}
    />
  {/each}
{/snippet}

<Article
  item={selectedItem}
  items={navItems}
  analyticsKey="lego moc"
  parentRoute="lego-mocs"
  defaultHeadline="Lego Mocs"
  navList={showPosts ? undefined : imageNav}
>
  {#snippet main()}
    <LegoMocsGallery
      {creation}
      selectedKey={activeImage?.key ?? null}
      onSelectImage={selectImage}
      actionHref={editHref}
      actionLabel="Edit mocs"
    />
  {/snippet}
</Article>
