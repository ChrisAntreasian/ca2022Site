<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import MarkdownEditor from "#lib/form/MarkdownEditor.svelte";
  import NumberInput from "#lib/form/NumberInput.svelte";
  import Select from "#lib/form/Select.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
  import ReleaseForm from "#lib/editing/core/ReleaseForm.svelte";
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

  const SIDE_OPTIONS: ReadonlyArray<{
    value: CloudMagicianSide;
    label: string;
  }> = [
    { value: "left", label: "Left" },
    { value: "right", label: "Right" },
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

    <Select
      id="kind"
      name="kind"
      label="Kind"
      description="The kind decides how many images this post carries."
      value={entry.kind}
      options={KIND_OPTIONS}
      onchange={(next) => changeKind(next as CloudMagicianKind)}
    />

    {#if entry.kind === "single"}
      <Select
        id="side"
        name="side"
        label="Placement"
        description="Which half of the space the single image sits in."
        value={entry.side ?? "right"}
        options={SIDE_OPTIONS}
        onchange={(next) => changeSide(next as CloudMagicianSide)}
      />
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
  <ReleaseForm
    {draftVersion}
    {releaseConflict}
    label="Release Cloud Magician posts to live"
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
