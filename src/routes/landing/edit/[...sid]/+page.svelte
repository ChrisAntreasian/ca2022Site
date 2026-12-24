<script lang="ts">
  import EditorShell from "#lib/editing/core/EditorShell.svelte";
  import HistoryDialog from "#lib/editing/HistoryDialog.svelte";
  import RecordSession from "#lib/editing/core/RecordSession.svelte";
  import { recordDirty } from "#lib/editing/core/recordDirty";
  import EditPane from "../_components/EditPane.svelte";
  import { landingEditorPath } from "#lib/editing/resources/landing/landing-editor";

  import type { ActionData, PageData } from "./$types";

  interface Props {
    data: PageData;
    form?: ActionData;
  }

  let { data, form }: Props = $props();

  const incomingSection = $derived(
    form && form.action === "save" && "values" in form && form.values
      ? form.values
      : data.selectedSection,
  );
  let currentSection = $state((() => data.selectedSection)());

  const baselineSection = $derived(data.selectedSection);
  const dirty = $derived(recordDirty(currentSection, baselineSection));

  let saveAndContinueForm: HTMLFormElement | null = $state(null);

  /** The page's half of the draft guard: the opt-in overwrite control only appears after a draft-moved refusal. */
  const draftConflict = $derived(
    !!form && "conflict" in form && form.conflict === true,
  );
  const saveConflict = $derived(draftConflict && form?.action !== "release");
  const releaseConflict = $derived(draftConflict && form?.action === "release");
</script>

<svelte:head>
  <title>Home Page Editor</title>
</svelte:head>

<EditorShell
  activeTitle={currentSection.title}
  defaultHeadline="home"
  wrapBasis={70}
  editorTitle="Home Page Editor"
  editorDescription="Edit each home page section: title, body, link, image and layout style. Restoring a saved version replaces every section at once - see Restore a saved version."
  actionHref="/"
  actionLabel="View site"
  formMessage={form?.message}
  savedMessage={data.savedMessage}
  savedTitle={data.savedTitle ?? "Section saved"}
  isDirty={dirty}
  bind:formElement={saveAndContinueForm}
>
  {#snippet editorPane()}
    <RecordSession bind:value={currentSection} incoming={incomingSection}>
      <EditPane
        bind:section={currentSection}
        bind:formElement={saveAndContinueForm}
        saveLabel="Save section"
        submitFailed={form?.action === "save" && !!form?.message}
        draftVersion={data.draftVersion}
        {saveConflict}
        {releaseConflict}
        showReleaseButton={data.releaseAvailable}
      />
    </RecordSession>
  {/snippet}

  {#snippet navigationPane(requestNavigation)}
    <li class="nav-action-item">
      <form method="POST" action="?/create">
        <button type="submit" class="sidebar-link">+ New link</button>
      </form>
    </li>

    {#each data.landing.sections as section (section.id)}
      <li
        class:active={section.id === currentSection.id}
        class="section-list-item"
      >
        <a
          class="sidebar-link"
          href={landingEditorPath(section.id)}
          onclick={(event) => {
            event.preventDefault();
            requestNavigation(landingEditorPath(section.id));
          }}
        >
          {section.title}
        </a>
      </li>
    {/each}

    <li class="nav-action-item">
      <a
        class="sidebar-link"
        href={data.restore.href}
        onclick={(event) => {
          event.preventDefault();
          requestNavigation(data.restore.href);
        }}
      >
        Restore the whole home page
      </a>
    </li>
  {/snippet}
</EditorShell>

<HistoryDialog
  open={data.restore.open}
  versions={data.restore.versions}
  target={null}
  record={data.restore.record}
  wholeRecordNoun="home page"
  note={data.restore.note}
  actionHref={data.restore.actionHref}
  versionsHref={data.restore.versionsHref}
  closeHref={data.restore.closeHref}
  draftVersion={data.restore.draftVersion}
  restoreConflict={draftConflict}
/>

<style>
  .section-list-item,
  .nav-action-item {
    list-style: none;
    margin-bottom: 1rem;
    font-family: "josefin-bold";
  }

  .section-list-item a,
  .nav-action-item a {
    display: inline-flex;
  }

  @media (max-width: 767.98px) {
    .section-list-item,
    .nav-action-item {
      padding: 0 1.5rem;
    }
  }
</style>
