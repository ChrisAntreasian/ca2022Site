<script lang="ts">
  import type { PageServerData } from "./$types";
  import { cloudMagicianPrelimsEditorPath } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims-editor";

  import PrelimsGallery from "./_components/PrelimsGallery.svelte";

  interface Props {
    data: PageServerData;
  }

  let { data }: Props = $props();

  const editHref = $derived(
    data.editorEnabled
      ? data.prelims[0]
        ? cloudMagicianPrelimsEditorPath(data.prelims[0].id)
        : "/the-cloud-magician/prelims/edit"
      : null,
  );
</script>

<svelte:head>
  <title>Cloud Magician Prelims</title>
</svelte:head>

<PrelimsGallery
  prelims={data.prelims}
  categoryTitle="Cloud Magician Prelims"
  actionHref={editHref}
  actionLabel="Edit prelims"
/>
