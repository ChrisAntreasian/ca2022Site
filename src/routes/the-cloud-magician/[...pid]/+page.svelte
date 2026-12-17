<script lang="ts">
  import type { PageServerData } from "./$types";

  import ComicPage from "#lib/Comic/ComicPage.svelte";

  interface Props {
    data: PageServerData;
  }

  let { data }: Props = $props();
</script>

<svelte:head>
  <title>The Cloud Magician</title>
</svelte:head>

<ComicPage
  categoryTitle={data.categoryTitle}
  posts={data.posts}
  editorEnabled={data.editorEnabled}
/>
