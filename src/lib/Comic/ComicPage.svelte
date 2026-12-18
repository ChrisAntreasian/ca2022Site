<script lang="ts">
  import ComicPost from "./ComicPost.svelte";
  import type { ComicPublicPost } from "./types";

  interface Props {
    categoryTitle: string;
    posts: ComicPublicPost[];
    editorEnabled?: boolean;
  }

  let { categoryTitle, posts, editorEnabled = false }: Props = $props();
</script>

<section class="cloud-magician">
  <div class="wrap">
    <h1>{categoryTitle}</h1>

    {#if posts.length === 0}
      <p class="empty">No posts on the page yet. Check back soon.</p>
    {/if}

    {#each posts as post (post.id)}
      <ComicPost {post} {editorEnabled} />
    {/each}

    <nav class="prelims-nav" aria-label="Cloud Magician prelims">
      <a href="/the-cloud-magician/prelims">See the prelim sketches</a>
    </nav>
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

  .prelims-nav {
    margin-top: 2rem;
    display: flex;
    justify-content: center;
  }

  .prelims-nav a {
    font-family: var(--font-jsf);
    font-size: 1.15rem;
    color: var(--bg-dk);
    text-decoration: none;
  }

  .prelims-nav a:hover {
    color: var(--bg-lt);
  }
</style>
