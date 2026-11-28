<script lang="ts">
  /**
   * Card T9 - the two pieces of markup every draft-writing form needs.
   *
   * The hidden field names the draft this page was built from, and every action that writes the draft has to be
   * handed it back unchanged before it writes: `#lib/editing/core/draftGuard.server.ts` says what happens when
   * the number does not match what the store holds. Putting the field here rather than in each of the seven
   * screens is what keeps the two ends of the arrangement honest - the page builds one number, the form posts
   * that number, and the action compares them.
   *
   * The opt-in is a checkbox named `overwrite` with the value `true`, and it is only rendered after a save has
   * already been refused. Two things follow from that, and both are the design:
   *
   * - An ordinary save does not carry it. A form's implicit submission (a keyboard's Enter) and
   *   `formElement.requestSubmit()` - which is what `EditorShell.svelte` calls to save and then navigate - pick
   *   the form's first submit button, and this component renders no submit button at all. A checkbox only
   *   contributes a field when it is ticked, and a fresh render starts unticked: naming the overwrite is
   *   therefore something the editor does on purpose, never what a save does by default.
   *
   * - It cannot arrive from a link. Every one of these forms is a `POST`, and the guard reads the field out of
   *   the posted form data; a `?overwrite=1` typed into a URL is not in that data, so a GET-style link cannot
   *   carry the opt-in anywhere.
   */
  interface Props {
    /** The draft version this page was built from: the same number the restore picker is given. */
    draftVersion: number;
    /**
     * Whether the save this form was last told about was refused because the draft had moved. The opt-in only
     * ever appears after such a refusal, and it disappears with the refusal's message.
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
      draft, and save it there - or tick the box below and save, which writes
      this form over that draft on purpose.
    </p>
    <label class="draft-conflict-optin">
      <input
        class="draft-conflict-optin__field"
        type="checkbox"
        name="overwrite"
        value="true"
      />
      <span>Save over the newer draft, on purpose</span>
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
