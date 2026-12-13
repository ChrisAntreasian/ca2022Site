<script lang="ts">
  import type { PageServerData } from "./$types";
  import { legoMocsEditorPath } from "#lib/editing/resources/lego-mocs/lego-mocs-editor";

  import LegoMocsGallery from "../_components/LegoMocsGallery.svelte";

  interface Props {
    data: PageServerData;
  }

  let { data }: Props = $props();

  const editHref = (() =>
    data.editorEnabled && data.creation
      ? legoMocsEditorPath(data.creation.id)
      : null)();
</script>

<svelte:head>
  <title>Lego Mocs</title>
</svelte:head>

<LegoMocsGallery
  creations={data.creations}
  categoryTitle="Lego Mocs"
  actionHref={editHref}
  actionLabel="Edit mocs"
/>
