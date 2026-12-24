<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
  import ReleaseForm from "#lib/editing/core/ReleaseForm.svelte";

  import type { LandingSection } from "#lib/editing/resources/landing/landing";

  /** The layout names RichLink renders (`src/routes/_modules/RichLink.svelte`);
   * the empty option leaves `style` unset so the layout is inferred from the
   * section's data. */
  const STYLE_OPTIONS = [
    { value: "", label: "Default (inferred from the section)" },
    { value: "text", label: "Text" },
    { value: "text-image", label: "Text with image" },
    { value: "text-list", label: "Text with list" },
  ] as const;

  interface Props {
    section: LandingSection;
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
    section = $bindable(),
    saveLabel,
    formElement = $bindable(null),
    submitFailed = false,
    draftVersion,
    saveConflict = false,
    showReleaseButton = false,
    releaseConflict = false,
  }: Props = $props();

  const titleError = $derived(
    submitFailed && !section.title.trim()
      ? "Section title is required."
      : undefined,
  );

  /** The current image as the upload control's preview: the Strapi envelope's
   * URL and alt text, with the remove flag the pane posts as `removeImage`. */
  const sectionImage = $derived.by(() => {
    const data = section.image?.data;

    if (!data) return null;

    const attributes = data.attributes;

    return {
      url: attributes.url,
      alt:
        attributes.alternativeText?.trim() || section.title || "Section image",
      removeFieldName: "removeImage",
    };
  });
</script>

<form
  bind:this={formElement}
  class="section-form"
  method="POST"
  action="?/save"
  enctype="multipart/form-data"
>
  <input name="id" type="hidden" value={section.id} />

  <TextInput
    id="title"
    name="title"
    label="Section title"
    bind:value={section.title}
    placeholder="Home page section title"
    required
    error={titleError}
  />

  <textarea
    id="description"
    name="description"
    class="field-textarea"
    rows={8}
    bind:value={section.description}
    placeholder="Intro text or link caption"></textarea>

  <label class="form-field" for="style">
    <span class="form-field__label">Layout style</span>
    <span class="form-field__description">
      How the sidebar renders this section. Default infers the layout from the
      section's image and list content.
    </span>
    <select
      id="style"
      name="style"
      value={section.style ?? ""}
      onchange={(event) =>
        (section = {
          ...section,
          style: (event.currentTarget as HTMLSelectElement).value,
        })}
    >
      {#each STYLE_OPTIONS as option (option.value)}
        <option value={option.value}>{option.label}</option>
      {/each}
    </select>
  </label>

  <TextInput
    id="link"
    name="link"
    label="Link"
    bind:value={section.link}
    description="Optional. A section with no link renders its title as plain text with no anchor - the Welcome! section works this way."
    placeholder="/some-path (optional)"
  />

  <section class="form-section" aria-label="Section image">
    <ImageUploadSection
      sectionTitle="Section image"
      uploadInputId="imageFile"
      uploadInputName="imageFile"
      uploadDescription="Shown beside the section's text when the layout style is text with image."
      singleImage={sectionImage}
    />
  </section>

  <div class="actions">
    <Button type="submit">{saveLabel}</Button>
  </div>

  <DraftGuard {draftVersion} draftConflict={saveConflict} />
</form>

{#if showReleaseButton}
  <ReleaseForm
    {draftVersion}
    {releaseConflict}
    label="Release home page to live"
  />
{/if}

<style>
  .section-form {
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

  .field-textarea {
    width: 100%;
    font-family: inherit;
    padding: 0.5rem;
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
