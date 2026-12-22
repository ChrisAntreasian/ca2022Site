<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import NumberInput from "#lib/form/NumberInput.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
  import ReleaseForm from "#lib/editing/core/ReleaseForm.svelte";
  import { legoMocImageAlt } from "#lib/editing/resources/lego-mocs/lego-mocs";

  import type { LegoMocsEditorEntry } from "#lib/editing/resources/lego-mocs/lego-mocs";

  interface Props {
    entry: LegoMocsEditorEntry;
    saveLabel: string;
    formElement?: HTMLFormElement | null;
    deleteSubmitElement?: HTMLButtonElement | null;
    showDeleteButton?: boolean;
    onRequestDelete?: () => void;
    submitFailed?: boolean;
    draftVersion: number;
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

  const titleError = $derived(
    submitFailed && !entry.title.trim() ? "Title is required." : undefined,
  );
  const sortOrderError = $derived(
    submitFailed && Number.isNaN(entry.sortOrder)
      ? "Position must be a number."
      : undefined,
  );

  const galleryImages = $derived(
    entry.images.map((image, index) => ({
      id: image.imageId ?? -index - 1,
      url: image.url ?? "",
      alt: legoMocImageAlt({
        imageDescription: image.description,
        entryTitle: entry.title,
        imageName: image.name,
      }),
      description: image.description,
    })),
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

  <section class="form-section" aria-label="Moc metadata">
    <TextInput
      id="title"
      name="title"
      label="Title"
      bind:value={entry.title}
      placeholder="the Millennium Falcon"
      required
      error={titleError}
    />

    <NumberInput
      id="sortOrder"
      name="sortOrder"
      label="Position"
      bind:value={entry.sortOrder}
      description="Lower numbers appear earlier on the page."
      required
      error={sortOrderError}
    />
  </section>

  <section class="form-section" aria-label="Moc images">
    {#if entry.images.length === 0}
      <p class="empty-images">
        This moc has no images yet. Add one for every iteration of the build.
      </p>
    {/if}

    <ImageUploadSection
      sectionTitle="Images"
      uploadInputId="imageFiles"
      uploadInputName="imageFiles"
      uploadDescription="Upload one or more images to append to this moc's gallery."
      multiple
      removeFieldName="removeImageIds"
      imageDescriptions
      {galleryImages}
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
  <ReleaseForm
    {draftVersion}
    {releaseConflict}
    label="Release Lego Mocs to live"
  />
{/if}

<style>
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

  .empty-images {
    margin: 0;
    font-family: "josefin-italic";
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
