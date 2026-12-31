<script lang="ts">
  import { unflatten } from "devalue";

  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
  import Select from "#lib/form/Select.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
  import ReleaseForm from "#lib/editing/core/ReleaseForm.svelte";

  import type { LandingSection } from "#lib/editing/resources/landing/landing";
  import { landingEditorPath } from "#lib/editing/resources/landing/landing-editor";
  import {
    LANDING_POST_TYPES,
    LANDING_POST_TYPE_LABELS,
  } from "#lib/editing/resources/landing/landing-sublinks";
  import type { LandingSublink } from "#lib/typing/page";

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
  const showImagePositionControls = $derived(
    (section.style ?? "") === "text-image" && Boolean(section.image?.data),
  );

  let sublinkRows = $state<LandingSublink[]>(
    (section.sublinks ?? []).map((row) => ({ ...row })),
  );
  let sublinkCandidates = $state<LandingSublink[]>([]);
  let sublinkPicks = $state<Record<number, string>>({});
  let sublinksOpen = $state(false);

  const hasSublinkData = $derived(
    (section.sublinks?.length ?? 0) > 0 || (section.post_type ?? "") !== "",
  );
  const showSublinkControls = $derived(hasSublinkData || sublinksOpen);
  const selectedPostType = $derived(section.post_type ?? "");

  const postTypeOptions = $derived([
    { value: "", label: "None" },
    ...LANDING_POST_TYPES.map((postType) => ({
      value: postType,
      label: LANDING_POST_TYPE_LABELS[postType],
    })),
  ]);

  const sublinkPickerOptions = $derived([
    {
      value: "",
      label:
        sublinkCandidates.length === 0
          ? "No published posts to pick from"
          : "Pick a post…",
    },
    ...sublinkCandidates.map((candidate) => ({
      value: candidate.link,
      label: candidate.title,
    })),
  ]);

  $effect(() => {
    sublinkRows = (section.sublinks ?? []).map((row) => ({ ...row }));

    const postType = section.post_type ?? "";

    if (!postType) {
      sublinkCandidates = [];

      return;
    }

    void loadSublinkCandidates(postType);
  });

  const loadSublinkCandidates = async (postType: string) => {
    try {
      const body = new FormData();

      body.set("post_type", postType);

      const response = await fetch(
        `${landingEditorPath(section.id)}?/candidates`,
        { method: "POST", body },
      );

      if (!response.ok) {
        sublinkCandidates = [];

        return;
      }

      const envelope = (await response.json()) as { data?: string };
      const result = envelope.data
        ? (unflatten(JSON.parse(envelope.data)) as { candidatesJson?: string })
        : {};

      if ((section.post_type ?? "") !== postType) return;

      const parsed: unknown = result.candidatesJson
        ? JSON.parse(result.candidatesJson)
        : [];

      sublinkCandidates = Array.isArray(parsed)
        ? (parsed as LandingSublink[])
        : [];
    } catch {
      sublinkCandidates = [];
    }
  };

  const syncSublinks = () => {
    section = {
      ...section,
      sublinks: sublinkRows.map((row) => ({
        title: row.title,
        link: row.link,
      })),
    };
  };

  const addSublinkRow = () => {
    sublinksOpen = true;
    sublinkRows = [...sublinkRows, { title: "", link: "" }];
    syncSublinks();
  };

  const removeSublinkRow = (index: number) => {
    sublinkRows = sublinkRows.filter((_, rowIndex) => rowIndex !== index);
    syncSublinks();
  };

  const pickSublinkFromPost = (index: number, link: string) => {
    const candidate = sublinkCandidates.find((item) => item.link === link);

    if (candidate) {
      if (sublinkRows[index]) {
        sublinkRows[index] = { title: candidate.title, link: candidate.link };

        syncSublinks();
      }
    }

    sublinkPicks[index] = "";
  };

  const onPostTypeChange = (value: string) => {
    section = { ...section, post_type: value };
  };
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

  <label class="form-field" for="description">
    <span class="form-field__label">Section description</span>
    <textarea
      id="description"
      name="description"
      class="form-control form-control--textarea"
      rows={8}
      bind:value={section.description}
      placeholder="Intro text or link caption"></textarea>
  </label>

  <Select
    id="style"
    name="style"
    label="Layout style"
    description="How the sidebar renders this section. Default infers the layout from the section's image and list content."
    value={section.style ?? ""}
    options={STYLE_OPTIONS}
    onchange={(next) => (section = { ...section, style: next })}
  />

  <TextInput
    id="link"
    name="link"
    label="Link"
    bind:value={section.link}
    description="Optional. A section with no link renders its title as plain text with no anchor - the Welcome! section works this way."
    placeholder="/some-path (optional)"
  />

  <section class="form-section" aria-label="Sublinks">
    <span class="form-field__label">Sublinks</span>
    <span class="form-field__description">
      Optional rows of links shown under the section. Pick each row's title and
      URL from the posts of one content type, or type them by hand.
    </span>

    {#if showSublinkControls}
      <Select
        id="post_type"
        name="post_type"
        label="Post type"
        value={selectedPostType}
        options={postTypeOptions}
        onchange={onPostTypeChange}
      />

      {#if sublinkRows.length === 0}
        <p class="form-field__description">No sublink rows yet.</p>
      {/if}

      {#each sublinkRows as row, index (index)}
        <div class="sublink-row">
          <label class="form-field">
            <span class="form-field__label">Title</span>
            <input
              type="text"
              name="sublinkTitle"
              class="form-control"
              bind:value={row.title}
              onchange={syncSublinks}
              placeholder="Row title"
            />
          </label>
          <label class="form-field">
            <span class="form-field__label">Link</span>
            <input
              type="text"
              name="sublinkLink"
              class="form-control"
              bind:value={row.link}
              onchange={syncSublinks}
              placeholder="/some-path"
            />
          </label>
          {#if selectedPostType !== ""}
            <Select
              id={`sublink-pick-${index}`}
              label="Pick from posts"
              bind:value={sublinkPicks[index]}
              options={sublinkPickerOptions}
              onchange={(next) => pickSublinkFromPost(index, next)}
            />
          {/if}
          <Button type="button" onclick={() => removeSublinkRow(index)}>
            Remove row
          </Button>
        </div>
      {/each}

      <div class="sublink-actions">
        <Button type="button" onclick={addSublinkRow}>+ Add sublink row</Button>
      </div>
    {:else}
      <div class="sublink-actions">
        <Button type="button" onclick={addSublinkRow}>+ Add sublink row</Button>
      </div>
    {/if}
  </section>

  <section class="form-section" aria-label="Section image">
    <ImageUploadSection
      sectionTitle="Section image"
      uploadInputId="imageFile"
      uploadInputName="imageFile"
      uploadDescription="Shown beside the section's text when the layout style is text with image."
      singleImage={sectionImage}
    />
    {#if showImagePositionControls}
      <div class="image-position-fields">
        <label class="form-field">
          <span class="form-field__label">Content right margin (rem)</span>
          <span class="form-field__description">
            Space between the text block and the image.
          </span>
          <input
            class="form-control"
            type="number"
            name="image_content_margin"
            min="0"
            step="0.125"
            bind:value={section.image_content_margin}
          />
        </label>
        <label class="form-field">
          <span class="form-field__label">Image vertical offset (rem)</span>
          <span class="form-field__description">
            Positive values move the image down.
          </span>
          <input
            class="form-control"
            type="number"
            name="image_vertical_offset"
            step="0.125"
            bind:value={section.image_vertical_offset}
          />
        </label>
      </div>
    {:else}
      <input
        type="hidden"
        name="image_content_margin"
        value={section.image_content_margin ?? 0}
      />
      <input
        type="hidden"
        name="image_vertical_offset"
        value={section.image_vertical_offset ?? 0.5}
      />
    {/if}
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
  @import "../../../../lib/form/field.css";

  .section-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .form-section {
    display: flex;
    flex-direction: column;
  }

  .image-position-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    margin-top: 1rem;
  }

  @media (max-width: 767.98px) {
    .image-position-fields {
      grid-template-columns: 1fr;
    }
  }

  .sublink-row {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem 0;
    border-top: 1px solid var(--off-bk);
  }

  .sublink-actions {
    display: flex;
    justify-content: flex-start;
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
