<script lang="ts">
  import type { CloudMagicianPublicPost } from "../[...pid]/+page.server";
  import { cloudMagicianSlotCount } from "#lib/editing/resources/cloud-magician/cloud-magician";
  import { cloudMagicianEditorPath } from "#lib/editing/resources/cloud-magician/cloud-magician-editor";

  import { comicPlacementClass } from "./placement";

  interface Props {
    post: CloudMagicianPublicPost;
    editorEnabled?: boolean;
  }

  let { post, editorEnabled = false }: Props = $props();

  const placementClass = $derived(comicPlacementClass(post.kind, post.side));
  const slotCount = $derived(cloudMagicianSlotCount(post.kind));
  const editHref = $derived(
    editorEnabled ? cloudMagicianEditorPath(post.id) : null,
  );
</script>

<article class="comic-post {placementClass}">
  <header class="comic-post__header">
    <span class="comic-post__page-number">Page {post.pageNumber}</span>
    {#if post.title}
      <h2 class="comic-post__title">{post.title}</h2>
    {/if}
    {#if editHref}
      <a class="comic-post__edit-link" href={editHref}>Edit post</a>
    {/if}
  </header>

  <div
    class="comic-post__images comic-post__images--{slotCount}"
    data-placement={placementClass}
  >
    {#each post.images as image (image.key)}
      <div class="comic-post__image-box">
        <img src={image.url} alt={image.alt} />
      </div>
    {/each}
  </div>

  {#if post.copy}
    <div class="comic-post__copy">{post.copy}</div>
  {/if}
</article>

<style>
  .comic-post {
    margin-bottom: 3rem;
  }

  .comic-post__header {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.75rem;
  }

  .comic-post__page-number {
    font-family: var(--font-jsf);
    font-size: 1rem;
  }

  .comic-post__title {
    font-family: var(--font-jsf);
    font-size: 1.25rem;
    margin: 0;
  }

  .comic-post__edit-link {
    margin-left: auto;
    color: var(--bg-dk);
    text-decoration: none;
    font-family: var(--font-jsf);
    font-size: 0.9rem;
  }

  .comic-post__edit-link:hover {
    color: var(--bg-lt);
  }

  .comic-post__images {
    display: flex;
    gap: 0.5rem;
    width: 100%;
  }

  .comic-post__image-box img {
    display: block;
    width: 100%;
    height: auto;
  }

  .comic-post--single-left .comic-post__images,
  .comic-post--single-right .comic-post__images,
  .comic-post--spread .comic-post__images {
    flex-wrap: wrap;
  }

  .comic-post__images--1 .comic-post__image-box {
    flex: 1 1 100%;
  }

  .comic-post--single-left .comic-post__images {
    width: 50%;
    margin-right: auto;
  }

  .comic-post--single-right .comic-post__images {
    width: 50%;
    margin-left: auto;
  }

  .comic-post--spread .comic-post__images {
    width: 100%;
  }

  .comic-post--double .comic-post__images .comic-post__image-box {
    flex: 1 1 50%;
    min-width: 0;
    aspect-ratio: 4 / 5;
    overflow: hidden;
  }

  .comic-post--double .comic-post__image-box img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .comic-post__copy {
    margin-top: 0.75rem;
    white-space: pre-line;
    font-family: var(--font-jsf);
    max-width: 40rem;
  }

  @media (max-width: 640px) {
    .comic-post--double .comic-post__images {
      flex-direction: column;
    }

    .comic-post--single-left .comic-post__images,
    .comic-post--single-right .comic-post__images {
      width: 100%;
    }
  }
</style>
