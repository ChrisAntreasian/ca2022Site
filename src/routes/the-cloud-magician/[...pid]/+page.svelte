<script lang="ts">
  import type { PageServerData } from "./$types";

  import ComicPost from "../_components/ComicPost.svelte";

  interface Props {
    data: PageServerData;
  }

  let { data }: Props = $props();
</script>

<svelte:head>
  <title>The Cloud Magician</title>
</svelte:head>

<section class="cloud-magician">
  <div class="wrap">
    <h1>{data.categoryTitle}</h1>

    {#if data.posts.length === 0}
      <p class="empty">No posts on the page yet. Check back soon.</p>
    {/if}

    {#each data.posts as post (post.id)}
      <ComicPost {post} editorEnabled={data.editorEnabled} />
    {/each}
  </div>
</section>

<style>
  .cloud-magician {
    width: 100%;
    display: flex;
    justify-content: center;
    padding: calc(var(--space-md) + 1rem) 1rem 3rem;
  }

  .wrap {
    width: 100%;
    max-width: var(--wrapper-width, 60rem);
  }

  h1 {
    font-family: var(--font-jsf);
    margin-bottom: 2rem;
  }

  .empty {
    font-family: "josefin-italic";
  }
</style>
