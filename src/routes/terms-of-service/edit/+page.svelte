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

  const incomingTerms = $derived(
    form && form.action === "save" && "values" in form && form.values
      ? form.values
      : data.terms,
  );
  let currentTerms = $state({ title: "", bodyMarkdown: "" });

  const baselineTerms = $derived(data.terms);
  const dirty = $derived(recordDirty(currentTerms, baselineTerms));

  let saveAndContinueForm: HTMLFormElement | null = $state(null);

  /** The page's half of the draft guard: the opt-in overwrite control only appears after a draft-moved refusal. */
  const draftConflict = $derived(
    !!form && "conflict" in form && form.conflict === true,
  );
  const saveConflict = $derived(draftConflict && form?.action !== "release");
  const releaseConflict = $derived(draftConflict && form?.action === "release");
</script>

<svelte:head>
  <title>Terms of Service Editor</title>
</svelte:head>

<EditorShell
  activeTitle={currentTerms.title}
  defaultHeadline="terms"
  wrapBasis={70}
  editorTitle="Terms of Service Editor"
  editorDescription="Edit the title and markdown body used on the terms-of-service page. Restoring a saved version replaces title and body at once - see Restore the whole terms of service."
  actionHref="/terms-of-service"
  actionLabel="View post"
  formMessage={form?.message}
  savedMessage={data.savedMessage}
  savedTitle={data.savedTitle ?? "Terms of service saved"}
  isDirty={dirty}
  bind:formElement={saveAndContinueForm}
>
  {#snippet editorPane()}
    <RecordSession bind:value={currentTerms} incoming={incomingTerms}>
      <EditPane
        bind:terms={currentTerms}
        bind:formElement={saveAndContinueForm}
        saveLabel="Save terms"
        submitFailed={form?.action === "save" && !!form?.message}
        draftVersion={data.draftVersion}
        {saveConflict}
        {releaseConflict}
        showReleaseButton={data.releaseAvailable}
      />
    </RecordSession>
  {/snippet}

  {#snippet navigationPane(requestNavigation)}
    <li class="terms-nav-item">
      <a
        class="sidebar-link"
        href={data.restore.href}
        onclick={(event) => {
          event.preventDefault();
          requestNavigation(data.restore.href);
        }}
      >
        Restore the whole terms of service
      </a>
    </li>

    <li class="terms-nav-item active">
      <a
        class="sidebar-link"
        href="/terms-of-service/edit"
        onclick={(event) => {
          event.preventDefault();
          requestNavigation("/terms-of-service/edit");
        }}
      >
        Terms of Service
      </a>
    </li>
  {/snippet}
</EditorShell>

<HistoryDialog
  open={data.restore.open}
  versions={data.restore.versions}
  target={null}
  record={data.restore.record}
  wholeRecordNoun="terms of service"
  note={data.restore.note}
  actionHref={data.restore.actionHref}
  versionsHref={data.restore.versionsHref}
  closeHref={data.restore.closeHref}
  draftVersion={data.restore.draftVersion}
  restoreConflict={draftConflict}
/>

<style>
  .terms-nav-item {
    list-style: none;
    margin-bottom: 1rem;
    font-family: "josefin-bold";
  }

  .terms-nav-item a {
    display: inline-flex;
  }

  @media (max-width: 767.98px) {
    .terms-nav-item {
      padding: 1rem 1.5rem 2rem;
    }
  }
</style>
