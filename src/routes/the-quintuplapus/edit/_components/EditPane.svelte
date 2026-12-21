<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import MarkdownEditor from "#lib/form/MarkdownEditor.svelte";
  import NumberInput from "#lib/form/NumberInput.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";

  import type { QuintuplapusEditorEntry } from "#lib/editing/resources/quintuplapus/quintuplapus";

  interface Props {
    categoryTitle: string;
    entry: QuintuplapusEditorEntry;
    saveLabel: string;
    formElement?: HTMLFormElement | null;
    deleteSubmitElement?: HTMLButtonElement | null;
    showDeleteButton?: boolean;
    onRequestDelete?: () => void;
    submitFailed?: boolean;
    /** The draft version this page was built from, posted back by this form for the save to compare. */
    draftVersion: number;
    /** Whether the save this page was last told about was refused because that draft had moved. */
    saveConflict?: boolean;
    showReleaseButton?: boolean;
    releaseConflict?: boolean;
  }

  let {
    categoryTitle = $bindable(),
    entry = $bindable(),
    saveLabel,
    formElement = $bindable(null),
    deleteSubmitElement = $bindable(null),
    showDeleteButton = false,
    onRequestDelete,
    submitFailed = false,
    draftVersion,
    saveConflict = false,
    showReleaseButton = false,
    releaseConflict = false,
  }: Props = $props();

  const categoryTitleError = $derived(
    submitFailed && !categoryTitle.trim()
      ? "Category title is required."
      : undefined,
  );
  const titleError = $derived(
    submitFailed && !entry.title.trim()
      ? "Entry title is required."
      : undefined,
  );
  const createdDateError = $derived(
    submitFailed && !entry.createdDate.trim()
      ? "Created date is required."
      : undefined,
  );
  const mediumError = $derived(
    submitFailed && !entry.medium.trim() ? "Medium is required." : undefined,
  );
  const sortOrderError = $derived(
    submitFailed && Number.isNaN(entry.sortOrder)
      ? "Sort order must be a number."
      : undefined,
  );
  const descriptionError = $derived(
    submitFailed && !entry.description.trim()
      ? "Description is required."
      : undefined,
  );
</script>

<form
  bind:this={formElement}
  class="editor-form"
  method="POST"
  action="?/save"
  enctype="multipart/form-data"
>
  <input name="id" type="hidden" value={entry.id} />
  <input name="redirectTo" type="hidden" value="" />

  <section class="form-section" aria-label="Category and entry metadata">
    <TextInput
      id="categoryTitle"
      name="categoryTitle"
      label="Category Title"
      bind:value={categoryTitle}
      placeholder="The Quintuplapus"
      required
      error={categoryTitleError}
    />

    <TextInput
      id="title"
      name="title"
      label="Entry Title"
      bind:value={entry.title}
      placeholder="Entry title"
      required
      error={titleError}
    />

    <TextInput
      id="createdDate"
      name="createdDate"
      label="Created Date"
      bind:value={entry.createdDate}
      placeholder="YYYY-MM-DD"
      required
      error={createdDateError}
    />

    <TextInput
      id="medium"
      name="medium"
      label="Medium"
      bind:value={entry.medium}
      placeholder="water color, color pencil"
      required
      error={mediumError}
    />

    <NumberInput
      id="sortOrder"
      name="sortOrder"
      label="Sort Order"
      bind:value={entry.sortOrder}
      description="Lower numbers appear earlier in the sequence."
      required
      error={sortOrderError}
    />
  </section>

  <section class="form-section" aria-label="Entry description">
    <MarkdownEditor
      id="description"
      name="description"
      label="Description"
      bind:value={entry.description}
      placeholder="Write the entry description"
      required
      rows={16}
      error={descriptionError}
    />
  </section>

  <section class="form-section" aria-label="Entry image">
    <ImageUploadSection
      sectionTitle="Entry Image"
      uploadInputId="imageFile"
      uploadInputName="imageFile"
      uploadDescription="Upload a new image to replace the current entry image."
      singleImage={entry.imageUrl
        ? {
            url: entry.imageUrl,
            alt: entry.title,
          }
        : null}
    />
  </section>

  <div class="actions">
    {#if showDeleteButton}
      <Button type="button" variant="warning" onclick={onRequestDelete}>
        Delete entry
      </Button>
    {/if}
    <Button type="submit">{saveLabel}</Button>
    <button
      type="submit"
      formaction="?/delete"
      class="hidden-submit"
      bind:this={deleteSubmitElement}
    >
      Delete
    </button>
  </div>

  <DraftGuard {draftVersion} draftConflict={saveConflict} />
</form>

{#if showReleaseButton}
  <form class="release-form" method="POST" action="?/release">
    <p class="release-note">
      Publishing sends the entire working draft to the live site. The copy
      visitors were seeing is kept in history so this release can be undone.
    </p>
    <Button type="submit" variant="action">Release Quintuplapus to live</Button>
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
  .editor-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .form-section {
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

  .hidden-submit {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    border: 0;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (max-width: 767.98px) {
    .actions {
      justify-content: stretch;
    }
  }
</style>
