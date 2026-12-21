<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import NumberInput from "#lib/form/NumberInput.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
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
  const imagesError = $derived(
    submitFailed && entry.images.some((image) => !image.date.trim())
      ? "Every image needs a date (YYYY-MM-DD)."
      : undefined,
  );

  const addImage = () => {
    entry = {
      ...entry,
      images: [
        ...entry.images,
        { imageId: null, url: null, name: "", date: "", description: "" },
      ],
    };
  };

  const removeImage = (index: number) => {
    entry = {
      ...entry,
      images: entry.images.filter((_, i) => i !== index),
    };
  };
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
    {#if imagesError}
      <p class="field-error" role="alert">{imagesError}</p>
    {/if}

    {#if entry.images.length === 0}
      <p class="empty-images">
        This moc has no images yet. Add one for every iteration of the build.
      </p>
    {/if}

    {#each entry.images as image, index (index)}
      <div class="image-group">
        <input
          type="hidden"
          name="images[{index}].imageId"
          value={image.imageId ?? ""}
        />
        <input
          type="hidden"
          name="images[{index}].url"
          value={image.url ?? ""}
        />
        <input type="hidden" name="images[{index}].name" value={image.name} />

        <TextInput
          id="images-{index}-date"
          name="images[{index}].date"
          label="Image Date"
          bind:value={image.date}
          placeholder="2023-01-10"
          required
        />

        <TextInput
          id="images-{index}-description"
          name="images[{index}].description"
          label="Image Description"
          bind:value={image.description}
          placeholder="Optional: what changed in this iteration"
        />

        <ImageUploadSection
          sectionTitle="Image {index + 1}"
          uploadInputId="images-{index}-imageFile"
          uploadInputName="images[{index}].imageFile"
          uploadDescription="Upload a new image for this slot."
          singleImage={image.url
            ? {
                url: image.url,
                alt: legoMocImageAlt({
                  imageDescription: image.description,
                  entryTitle: entry.title,
                  imageName: image.name,
                }),
              }
            : null}
        />

        <Button
          type="button"
          variant="warning"
          onclick={() => removeImage(index)}
        >
          Remove image {index + 1}
        </Button>
      </div>
    {/each}

    <Button type="button" onclick={addImage}>Add image</Button>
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
    <Button type="submit" variant="action">Release Lego Mocs to live</Button>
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

  .image-group {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    border: 1px solid var(--off-bk);
    border-radius: var(--space-md);
    padding: 1rem;
  }

  .field-error,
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
