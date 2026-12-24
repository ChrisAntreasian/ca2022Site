<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";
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

  // --- Sublinks (ticket 056) -------------------------------------------------
  //
  // The rows live in local state so the pane can add and remove them without
  // touching the form's other fields; every row posts its own named inputs
  // (`sublinkTitle` / `sublinkLink`), and `syncSublinks` copies the rows into
  // `section` on each change so the shell's dirty check and a refused save's
  // returned values both see them.

  // Seeded from the section's stored rows at setup so the server HTML carries
  // them (an `$effect` never runs during SSR); the effect below keeps them in
  // step with later section changes.
  let sublinkRows = $state<LandingSublink[]>(
    (section.sublinks ?? []).map((row) => ({ ...row })),
  );
  /** The picker's feed: the selected post type's live posts, or empty. */
  let sublinkCandidates = $state<LandingSublink[]>([]);
  /** Whether the sublink block is open for a section that holds no sublinks yet. */
  let sublinksOpen = $state(false);

  const hasSublinkData = $derived(
    (section.sublinks?.length ?? 0) > 0 || (section.post_type ?? "") !== "",
  );
  const showSublinkControls = $derived(hasSublinkData || sublinksOpen);
  const selectedPostType = $derived(section.post_type ?? "");

  /** Rebuild the rows and the picker feed whenever the stored section changes:
   * navigating to another section, a refused save returning its `values`, or a
   * sync writing the rows back. */
  $effect(() => {
    sublinkRows = (section.sublinks ?? []).map((row) => ({ ...row }));

    const postType = section.post_type ?? "";

    if (!postType) {
      sublinkCandidates = [];

      return;
    }

    void loadSublinkCandidates(postType);
  });

  /** Ask the editor route for the post type's live posts; a response that no
   * longer matches the selected type (the editor moved on while it was in
   * flight) is dropped. */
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

      // The action rides its list as a JSON string: Kit devalue-encodes plain
      // action results, so the pane cannot read an array off the envelope.
      const result = (await response.json()) as {
        candidatesJson?: string;
      };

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

  /** Fill one row from the picked post: the title and the public URL both come
   * from the post, never typed by hand. Picking stays a helper - the row's own
   * inputs remain editable afterwards. */
  const pickSublinkFromPost = (index: number, event: Event) => {
    const select = event.currentTarget as HTMLSelectElement;
    const candidate = sublinkCandidates.find(
      (item) => item.link === select.value,
    );

    if (candidate) {
      if (sublinkRows[index]) {
        // `LandingSublink`'s fields are readonly, so the row is replaced whole.
        sublinkRows[index] = { title: candidate.title, link: candidate.link };

        syncSublinks();
      }
    }

    select.value = "";
  };

  const onPostTypeChange = (event: Event) => {
    const value = (event.currentTarget as HTMLSelectElement).value;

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

  <section class="form-section" aria-label="Sublinks">
    <span class="form-field__label">Sublinks</span>
    <span class="form-field__description">
      Optional rows of links shown under the section. Pick each row's title and
      URL from the posts of one content type, or type them by hand.
    </span>

    {#if showSublinkControls}
      <label class="form-field" for="post_type">
        <span class="form-field__label">Post type</span>
        <select
          id="post_type"
          name="post_type"
          value={selectedPostType}
          onchange={onPostTypeChange}
        >
          <option value="">None</option>
          {#each LANDING_POST_TYPES as postType (postType)}
            <option value={postType}>
              {LANDING_POST_TYPE_LABELS[postType]}
            </option>
          {/each}
        </select>
      </label>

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
              bind:value={row.link}
              onchange={syncSublinks}
              placeholder="/some-path"
            />
          </label>
          {#if selectedPostType !== ""}
            <label class="form-field">
              <span class="form-field__label">Pick from posts</span>
              <select onchange={(event) => pickSublinkFromPost(index, event)}>
                <option value="">
                  {sublinkCandidates.length === 0
                    ? "No published posts to pick from"
                    : "Pick a post…"}
                </option>
                {#each sublinkCandidates as candidate (candidate.link)}
                  <option value={candidate.link}>{candidate.title}</option>
                {/each}
              </select>
            </label>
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

  .sublink-row {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem 0;
    border-top: 1px solid var(--off-bk);
  }

  .sublink-row input,
  .sublink-row select {
    font: inherit;
    padding: 0.5rem;
    border: 1px solid var(--off-bk);
    border-radius: var(--space-md);
    background: transparent;
    color: inherit;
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
