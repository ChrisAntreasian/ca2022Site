<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import NumberInput from "#lib/form/NumberInput.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";

  import {
    cloudMagicianPrelimImageAlt,
    type CloudMagicianPrelimEditorEntry,
  } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";

  interface Props {
    entry: CloudMagicianPrelimEditorEntry;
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

  const sortOrderError = $derived(
    submitFailed && Number.isNaN(entry.sortOrder)
      ? "Position must be a number."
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

  <section class="form-section" aria-label="Prelim metadata">
    <NumberInput
      id="sortOrder"
      name="sortOrder"
      label="Position"
      bind:value={entry.sortOrder}
      description="Lower numbers appear earlier in the sequence."
      required
      error={sortOrderError}
    />

    <TextInput
      id="description"
      name="description"
      label="Description"
      bind:value={entry.description}
      placeholder="What is this prelim of?"
      description="Optional. The description doubles as the image's alt text when there is one."
    />
  </section>

  <section class="form-section" aria-label="Prelim image">
    <ImageUploadSection
      sectionTitle="Prelim Image"
      uploadInputId="imageFile"
      uploadInputName="imageFile"
      uploadDescription="Upload a new image to replace the current prelim image."
      singleImage={entry.imageUrl
        ? {
            url: entry.imageUrl,
            alt: cloudMagicianPrelimImageAlt({
              description: entry.description,
            }),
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
    <Button type="submit" variant="action">Release prelims to live</Button>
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
