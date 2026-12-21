<script lang="ts">
  import RecordSession from "#lib/editing/core/RecordSession.svelte";

  interface Props {
    incoming: string;
  }

  let { incoming }: Props = $props();

  let value = $state("initial");
</script>

<RecordSession bind:value={value} {incoming}>
  <span data-testid="current">{value}</span>
</RecordSession>