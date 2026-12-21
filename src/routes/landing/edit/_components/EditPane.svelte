<script lang="ts">
  import Button from "#lib/form/Button.svelte";
  import TextInput from "#lib/form/TextInput.svelte";

  import DraftGuard from "#lib/editing/core/DraftGuard.svelte";

  import type { LandingSection } from "#lib/editing/resources/landing/landing";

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
</script>

<form
  bind:this={formElement}
  class="section-form"
  method="POST"
  action="?/save"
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

  <TextInput
    id="link"
    name="link"
    label="Link"
    bind:value={section.link}
    placeholder="/some-path (optional)"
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
    <Button type="submit" variant="action">Release home page to live</Button>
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
  .section-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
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
