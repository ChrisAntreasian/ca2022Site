<script lang="ts">
  interface Props {
    draftVersion: number;
    draftConflict?: boolean;
  }

  let { draftVersion, draftConflict = false }: Props = $props();
</script>

{#if draftConflict}
  <div class="draft-conflict">
    <label class="draft-conflict-optin">
      <input
        class="draft-conflict-optin__field"
        type="checkbox"
        name="overwrite"
        value="true"
      />
      <span>Overwrite the newer draft, on purpose</span>
    </label>
  </div>
{/if}

<input type="hidden" name="draftVersion" value={draftVersion} />

<style>
  .draft-conflict {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem;
    border: 0.15rem solid var(--o-dk);
    border-radius: 0.5rem;
  }

  .draft-conflict-optin {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-family: "josefin-bold";
    font-size: 1.1rem;
    cursor: pointer;
  }

  .draft-conflict-optin__field {
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
