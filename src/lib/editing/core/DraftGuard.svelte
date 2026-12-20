<script lang="ts">
  /**
   * The two pieces of markup every draft-writing form needs: a hidden `draftVersion` field the guard
   * compares, and an `overwrite=true` checkbox that only renders after the action was refused for a moved draft.
   */
  interface Props {
    /** The draft version this page was built from: the same number the restore picker is given. */
    draftVersion: number;
    /**
     * Whether the last action this form posted was refused because the draft had moved. The opt-in only
     * ever appears after such a refusal.
     */
    draftConflict?: boolean;
  }

  let { draftVersion, draftConflict = false }: Props = $props();
</script>

{#if draftConflict}
  <div class="draft-conflict">
    <p class="draft-conflict-notice" role="status">
      The draft this form was built from was saved over by somebody else while
      this page was open. Nothing from this form was written, and the text you
      typed is still here. Reload this page, copy your work into the newer
      draft, and submit it there - or tick the box below and submit again, which
      writes this form over that draft on purpose.
    </p>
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

  .draft-conflict-notice {
    margin: 0;
    font-family: "arial-serif";
    font-size: 0.95rem;
    line-height: 1.5;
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
