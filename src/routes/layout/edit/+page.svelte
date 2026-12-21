<script lang="ts">
  import EditorShell from "#lib/editing/core/EditorShell.svelte";
  import HistoryDialog from "#lib/editing/HistoryDialog.svelte";
  import RecordSession from "#lib/editing/core/RecordSession.svelte";
  import { recordDirty } from "#lib/editing/core/recordDirty";
  import EditPane from "./_components/EditPane.svelte";

  import type { ActionData, PageData } from "./$types";

  interface Props {
    data: PageData;
    form?: ActionData;
  }

  let { data, form }: Props = $props();

  const incomingLayout = $derived(
    form && form.action === "save" && "values" in form && form.values
      ? form.values
      : data.layout,
  );
  let currentLayout = $state((() => data.layout)());

  const baselineLayout = $derived(data.layout);
  const dirty = $derived(recordDirty(currentLayout, baselineLayout));

  let saveAndContinueForm: HTMLFormElement | null = $state(null);

  /** The page's half of the draft guard: the opt-in overwrite control only appears after a draft-moved refusal. */
  const draftConflict = $derived(
    !!form && "conflict" in form && form.conflict === true,
  );
  const saveConflict = $derived(draftConflict && form?.action !== "release");
  const releaseConflict = $derived(draftConflict && form?.action === "release");
</script>

<svelte:head>
  <title>Site Layout Editor</title>
</svelte:head>

<EditorShell
  activeTitle={currentLayout.title}
  defaultHeadline="layout"
  wrapBasis={70}
  editorTitle="Site Layout Editor"
  editorDescription="Edit the header title and logo used across every page. Restoring a saved version replaces both at once - see Restore the whole site layout."
  actionHref="/"
  actionLabel="View site"
  formMessage={form?.message}
  savedMessage={data.savedMessage}
  savedTitle={data.savedTitle ?? "Layout saved"}
  isDirty={dirty}
  bind:formElement={saveAndContinueForm}
>
  {#snippet editorPane()}
    <RecordSession bind:value={currentLayout} incoming={incomingLayout}>
      <EditPane
        bind:layout={currentLayout}
        bind:formElement={saveAndContinueForm}
        saveLabel="Save layout"
        submitFailed={form?.action === "save" && !!form?.message}
        draftVersion={data.draftVersion}
        {saveConflict}
        {releaseConflict}
        showReleaseButton={data.releaseAvailable}
      />
    </RecordSession>
  {/snippet}

  {#snippet navigationPane(requestNavigation)}
    <li class="layout-nav-item">
      <a
        class="sidebar-link"
        href={data.restore.href}
        onclick={(event) => {
          event.preventDefault();
          requestNavigation(data.restore.href);
        }}
      >
        Restore the whole site layout
      </a>
    </li>

    <li class="layout-nav-item active">
      <a
        class="sidebar-link"
        href="/layout/edit"
        onclick={(event) => {
          event.preventDefault();
          requestNavigation("/layout/edit");
        }}
      >
        Site Layout
      </a>
    </li>
  {/snippet}
</EditorShell>

<HistoryDialog
  open={data.restore.open}
  versions={data.restore.versions}
  target={null}
  record={data.restore.record}
  wholeRecordNoun="site layout"
  note={data.restore.note}
  actionHref={data.restore.actionHref}
  versionsHref={data.restore.versionsHref}
  closeHref={data.restore.closeHref}
  draftVersion={data.restore.draftVersion}
  restoreConflict={draftConflict}
/>

<style>
  .layout-nav-item {
    list-style: none;
    margin-bottom: 1rem;
    font-family: "josefin-bold";
  }

  .layout-nav-item a {
    display: inline-flex;
  }

  @media (max-width: 767.98px) {
    .layout-nav-item {
      padding: 0 1.5rem;
    }
  }
</style>
