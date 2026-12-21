<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import MarkdownEditor from "#lib/form/MarkdownEditor.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";

  import type { TermsOfServiceEditorValue } from "#lib/editing/resources/terms-of-service/terms-of-service";

  interface Props {
    terms: TermsOfServiceEditorValue;
    saveLabel: string;
    formElement?: HTMLFormElement | null;
    submitFailed?: boolean;
    /** The draft version this page was built from, posted back by this form for the save to compare. */
    draftVersion: number;
    /** Whether the save this page was last told about was refused because that draft had moved. */
    saveConflict?: boolean;
    showReleaseButton?: boolean;
    releaseConflict?: boolean;
  }

  let {
    terms = $bindable(),
    saveLabel,
    formElement = $bindable(null),
    submitFailed = false,
    draftVersion,
    saveConflict = false,
    showReleaseButton = false,
    releaseConflict = false,
  }: Props = $props();

  const titleError = $derived(
    submitFailed && !terms.title.trim() ? "Title is required." : undefined,
  );
  const bodyError = $derived(
    submitFailed && !terms.bodyMarkdown.trim()
      ? "Body is required."
      : undefined,
  );
</script>

<form bind:this={formElement} class="terms-form" method="POST" action="?/save">
  <TextInput
    id="title"
    name="title"
    label="Title"
    bind:value={terms.title}
    placeholder="Terms page title"
    required
    error={titleError}
  />

  <MarkdownEditor
    id="bodyMarkdown"
    name="bodyMarkdown"
    label="Body"
    bind:value={terms.bodyMarkdown}
    placeholder="Write the terms in markdown"
    required
    rows={18}
    error={bodyError}
  />

  <div class="actions">
    <Button type="submit">{saveLabel}</Button>
  </div>

  <DraftGuard {draftVersion} draftConflict={saveConflict} />
</form>

{#if showReleaseButton}
  <form class="release-form" method="POST" action="?/release">
    <p class="release-note">
      Publishing sends the entire working draft to the live site. The copy
      visitors were seeing is kept in history so this release can be undone.
    </p>
    <Button type="submit" variant="action">
      Release terms of service to live
    </Button>
    <DraftGuard {draftVersion} draftConflict={releaseConflict} />
  </form>
{/if}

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
  .terms-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  @media (max-width: 767.98px) {
    .actions {
      justify-content: stretch;
    }
  }
</style>
