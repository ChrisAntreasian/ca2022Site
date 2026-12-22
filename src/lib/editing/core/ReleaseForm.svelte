<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";

  interface Props {
    draftVersion: number;
    releaseConflict?: boolean;
    label: string;
  }

  let { draftVersion, releaseConflict = false, label }: Props = $props();
</script>

<form class="release-form" method="POST" action="?/release">
  <p class="release-note">
    Publishing sends the entire working draft to the live site. The copy
    visitors were seeing is kept in history so this release can be undone.
  </p>
  <Button type="submit" variant="action">{label}</Button>
  <DraftGuard {draftVersion} draftConflict={releaseConflict} />
</form>

<style>
  .release-form {
    margin-top: 2rem;
    padding-top: 1.5rem;
    border-top: 1px solid currentColor;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    align-items: flex-end;
  }

  .release-note {
    font-family: "josefin-regular";
    margin: 0;
  }
</style>
