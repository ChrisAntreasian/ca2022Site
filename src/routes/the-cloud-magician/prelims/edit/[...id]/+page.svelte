<script lang="ts">
  import EditorShell from "#lib/editing/core/EditorShell.svelte";
  import HistoryDialog from "#lib/editing/HistoryDialog.svelte";
  import UnsavedChangesDialog from "#lib/form/UnsavedChangesDialog.svelte";
  import RecordSession from "#lib/editing/core/RecordSession.svelte";
  import { recordDirty } from "#lib/editing/core/recordDirty";
  import Button from "#lib/form/Button.svelte";
  import { cloudMagicianPrelimsEditorPath } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims-editor";

  import EditPane from "../_components/EditPane.svelte";

  import type { CloudMagicianPrelimEditorEntry } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";

  import type { ActionData, PageData } from "./$types";

  interface Props {
    data: PageData;
    form?: ActionData;
  }

  let { data, form }: Props = $props();

  const incomingEntry = $derived(
    form && form.action === "save" && "values" in form && form.values
      ? form.values
      : data.selectedEntry,
  );
  let currentEntry = $state<CloudMagicianPrelimEditorEntry | null>(
    (() => incomingEntry)(),
  );

  const baselineEntry = $derived(data.selectedEntry);
  const dirty = $derived(recordDirty(currentEntry, baselineEntry));

  let saveAndContinueForm: HTMLFormElement | null = $state(null);
  let deleteSubmitElement: HTMLButtonElement | null = $state(null);
  let showDeleteConfirm = $state(false);

  const canDelete = $derived((currentEntry?.id ?? 0) > 0);

  const openDeleteConfirm = () => {
    if (!canDelete) return;
    showDeleteConfirm = true;
  };

  const cancelDelete = () => {
    showDeleteConfirm = false;
  };

  const confirmDelete = () => {
    showDeleteConfirm = false;
    deleteSubmitElement?.click();
  };

  const deleteTitle = $derived(
    currentEntry?.description.trim()
      ? `Delete "${currentEntry.description.trim()}"?`
      : "Delete this prelim?",
  );

  const viewHref = $derived("/the-cloud-magician/prelims");

  const draftConflict = $derived(
    !!form && "conflict" in form && form.conflict === true,
  );
  const saveConflict = $derived(draftConflict && form?.action !== "release");
  const releaseConflict = $derived(draftConflict && form?.action === "release");
</script>

<svelte:head>
  <title>Cloud Magician Prelims Editor</title>
</svelte:head>

<EditorShell
  activeTitle={currentEntry?.description.trim() || "Cloud Magician Prelims"}
  defaultHeadline="Cloud Magician Prelims"
  wrapBasis={100}
  editorTitle="Cloud Magician Prelims Editor"
  editorDescription="Edit the prelim sketches for The Cloud Magician: one image, an optional description, and a position."
  actionHref={viewHref}
  actionLabel="View page"
  formMessage={form?.message}
  savedMessage={data.savedMessage}
  savedTitle={data.savedTitle ?? "Prelim saved"}
  isDirty={dirty}
  bind:formElement={saveAndContinueForm}
>
  {#snippet editorPane()}
    <RecordSession bind:value={currentEntry} incoming={incomingEntry}>
      {#if currentEntry}
        <EditPane
          bind:entry={currentEntry}
          bind:formElement={saveAndContinueForm}
          bind:deleteSubmitElement
          saveLabel="Save entry"
          showDeleteButton={canDelete}
          onRequestDelete={openDeleteConfirm}
          submitFailed={form?.action === "save" && !!form?.message}
          draftVersion={data.draftVersion}
          {saveConflict}
          {releaseConflict}
          showReleaseButton={data.releaseAvailable}
        />
      {:else}
        <form class="create-form" method="POST" action="?/create">
          <p class="empty-hint">
            No prelims yet. File the first sketch, then add its image and
            description.
          </p>
          <Button type="submit">Create first prelim</Button>
        </form>
      {/if}
    </RecordSession>
  {/snippet}

  {#snippet navigationPane(requestNavigation)}
    {#each data.entries as entry, index (entry.id)}
      <li class:active={entry.id === currentEntry?.id} class="entry-list-item">
        <a
          class="sidebar-link"
          href={cloudMagicianPrelimsEditorPath(entry.id)}
          onclick={(event) => {
            event.preventDefault();
            requestNavigation(cloudMagicianPrelimsEditorPath(entry.id));
          }}
        >
          {entry.description.trim() || `Prelim ${index + 1}`}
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
        Restore a saved version
      </a>
    </li>
  {/snippet}
</EditorShell>

<UnsavedChangesDialog
  open={showDeleteConfirm}
  title={deleteTitle}
  message="This removes the prelim from the page. A history snapshot is retained so it can be restored later."
  stayLabel="Cancel"
  leaveLabel="Delete"
  onStay={cancelDelete}
  onLeave={confirmDelete}
/>

<HistoryDialog
  open={data.restore.open}
  versions={data.restore.versions}
  target={data.restore.target}
  note={data.restore.note}
  actionHref={data.restore.actionHref}
  versionsHref={data.restore.versionsHref}
  closeHref={data.restore.closeHref}
  draftVersion={data.restore.draftVersion}
  restoreConflict={draftConflict}
  entryNoun="prelim"
/>

<style>
  .entry-list-item,
  .nav-action-item {
    list-style: none;
    margin-bottom: 1rem;
    font-family: "josefin-bold";
  }

  .entry-list-item a,
  .nav-action-item a {
    display: inline-flex;
  }

  .create-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    align-items: flex-start;
  }

  .empty-hint {
    margin: 0;
    font-family: "josefin-italic";
  }

  @media (max-width: 767.98px) {
    .entry-list-item,
    .nav-action-item {
      padding: 0 1.5rem;
    }

    .nav-action-item:first-of-type {
      padding-top: 1rem;
    }

    .entry-list-item:last-of-type {
      padding-bottom: 2rem;
    }
  }
</style>
