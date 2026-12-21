<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import MarkdownEditor from "#lib/form/MarkdownEditor.svelte";
  import NumberInput from "#lib/form/NumberInput.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
  import {
    cloudMagicianImageAlt,
    cloudMagicianSlotCount,
    type CloudMagicianEditorEntry,
    type CloudMagicianKind,
    type CloudMagicianSide,
  } from "#lib/editing/resources/cloud-magician/cloud-magician";
  import { resizeCloudMagicianImages } from "#lib/editing/resources/cloud-magician/cloud-magician-editor";

  interface Props {
    entry: CloudMagicianEditorEntry;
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

  const KIND_OPTIONS: ReadonlyArray<{
    value: CloudMagicianKind;
    label: string;
  }> = [
    { value: "single", label: "Single image (placed left or right)" },
    { value: "spread", label: "Spread (one image, full width)" },
    { value: "double", label: "Double (two images side by side)" },
  ];

  const sortOrderError = $derived(
    submitFailed && Number.isNaN(entry.sortOrder)
      ? "Position must be a number."
      : undefined,
  );
  const slotCount = $derived(cloudMagicianSlotCount(entry.kind));
  const filledImages = $derived(
    entry.images.filter(
      (image) => image.imageId !== null || (image.url ?? "") !== "",
    ).length,
  );
  const imagesError = $derived(
    submitFailed && filledImages !== slotCount
      ? `A ${entry.kind} post needs exactly ${slotCount} image${
          slotCount === 1 ? "" : "s"
        }.`
      : undefined,
  );

  const changeKind = (kind: CloudMagicianKind) => {
    entry = {
      ...entry,
      kind,
      side: kind === "single" ? (entry.side ?? "right") : entry.side,
      images: resizeCloudMagicianImages(entry.images, kind),
    };
  };

  const changeSide = (side: CloudMagicianSide) => {
    entry = { ...entry, side };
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

  <section class="form-section" aria-label="Post metadata">
    <TextInput
      id="title"
      name="title"
      label="Title"
      bind:value={entry.title}
      placeholder="Optional: the post's own title"
    />

    <label class="form-field" for="kind">
      <span class="form-field__label">Kind</span>
      <span class="form-field__description">
        The kind decides how many images this post carries.
      </span>
      <select
        id="kind"
        name="kind"
        value={entry.kind}
        onchange={(event) =>
          changeKind(
            (event.currentTarget as HTMLSelectElement)
              .value as CloudMagicianKind,
          )}
      >
        {#each KIND_OPTIONS as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    </label>

    {#if entry.kind === "single"}
      <label class="form-field" for="side">
        <span class="form-field__label">Placement</span>
        <span class="form-field__description">
          Which half of the space the single image sits in.
        </span>
        <select
          id="side"
          name="side"
          value={entry.side ?? "right"}
          onchange={(event) =>
            changeSide(
              (event.currentTarget as HTMLSelectElement)
                .value as CloudMagicianSide,
            )}
        >
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
      </label>
    {/if}

    <NumberInput
      id="sortOrder"
      name="sortOrder"
      label="Position"
      bind:value={entry.sortOrder}
      description="Lower numbers appear earlier in the comic. Page numbers derive from this order."
      required
      error={sortOrderError}
    />

    <MarkdownEditor
      id="copy"
      name="copy"
      label="Copy"
      bind:value={entry.copy}
      rows={6}
      description="Optional: the text shown under this post's images."
    />
  </section>

  {#if imagesError}
    <p class="field-error" role="alert">{imagesError}</p>
  {/if}

  {#each entry.images as image, index (index)}
    <div class="image-group">
      <input
        type="hidden"
        name="images[{index}].imageId"
        value={image.imageId ?? ""}
      />
      <input type="hidden" name="images[{index}].url" value={image.url ?? ""} />
      <input type="hidden" name="images[{index}].name" value={image.name} />

      <ImageUploadSection
        sectionTitle="Image {index + 1} of {slotCount}"
        uploadInputId="images-{index}-imageFile"
        uploadInputName="images[{index}].imageFile"
        uploadDescription="Upload the image for this slot."
        singleImage={image.url
          ? {
              url: image.url,
              alt: cloudMagicianImageAlt({
                imageAlt: image.name,
                entryTitle: entry.title,
                imageName: image.name,
              }),
            }
          : null}
      />
    </div>
  {/each}

  <div class="actions">
    {#if showDeleteButton}
      <Button type="button" variant="warning" onclick={onRequestDelete}>
        Delete post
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
    <Button type="submit" variant="action">
      Release Cloud Magician posts to live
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
  .editor-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .form-section {
    display: flex;
    flex-direction: column;
  }

  .form-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-bottom: 1rem;
  }

  .form-field__label {
    font-family: "josefin-bold";
  }

  .form-field__description {
    font-family: "josefin-italic";
    font-size: 0.85rem;
  }

  .form-field select {
    font: inherit;
    padding: 0.5rem;
    border: 1px solid var(--off-bk);
    border-radius: var(--space-md);
    background: transparent;
    color: inherit;
  }

  .image-group {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    border: 1px solid var(--off-bk);
    border-radius: var(--space-md);
    padding: 1rem;
  }

  .field-error {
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
