<script lang="ts">
  import UnsavedChangesDialog from "#lib/form/UnsavedChangesDialog.svelte";
  import Button from "#lib/form/Button.svelte";

  interface RestoreVersionItem {
    timestamp: number;
    scope: string;
    dateLabel: string;
    tierLabel: string;
    href: string;
  }

  interface RestoreEntryItem {
    id: number;
    title: string;
    willReplace: boolean;
  }

  interface RestoreTargetItem {
    timestamp: number;
    scope: string;
    dateLabel: string;
    tierLabel: string;
    entries: RestoreEntryItem[];
  }

  interface RestoreRecordLineItem {
    label: string;
    value: string;
  }

  interface RestoreRecordItem {
    timestamp: number;
    scope: string;
    dateLabel: string;
    tierLabel: string;
    items: RestoreRecordLineItem[];
    comparison: string;
  }

  interface Props {
    open: boolean;
    versions: RestoreVersionItem[];
    target: RestoreTargetItem | null;
    record?: RestoreRecordItem | null;
    wholeRecordNoun?: string | null;
    note?: string | null;
    actionHref: string;
    versionsHref: string;
    closeHref: string;
    draftVersion: number;
    entryNoun?: string;
    restoreConflict?: boolean;
  }

  let {
    open,
    versions,
    target,
    record = null,
    wholeRecordNoun = null,
    note = null,
    actionHref,
    versionsHref,
    closeHref,
    draftVersion,
    entryNoun = "poem",
    restoreConflict = false,
  }: Props = $props();

  const isWholeRecord = $derived(wholeRecordNoun !== null);
</script>

{#snippet restoreOptIn()}
  {#if restoreConflict}
    <div class="restore-conflict">
      <p class="restore-conflict-notice" role="status">
        The draft this picker was built from has been saved over by somebody
        else while this screen was open. Nothing was restored, and your draft is
        still itself. Reload this editor, and the version picker will be built
        from the newer draft - or tick the box below, which restores this
        version over that draft on purpose.
      </p>
      <label class="restore-conflict-optin">
        <input
          class="restore-conflict-optin__field"
          type="checkbox"
          name="overwrite"
          value="true"
        />
        <span>Restore over the newer draft, on purpose</span>
      </label>
    </div>
  {/if}
{/snippet}

<UnsavedChangesDialog
  {open}
  title={target
    ? `Restore one ${entryNoun} from the version saved ${target.dateLabel} ${target.tierLabel}`
    : record
      ? `Restore the whole ${wholeRecordNoun} saved ${record.dateLabel} ${record.tierLabel}?`
      : "Restore a saved version"}
>
  {#if note}
    <p class="restore-note">{note}</p>
  {/if}

  {#if target}
    <p class="restore-lead">
      Pick the {entryNoun} to put back. Everything else in the current draft stays
      as it is, and the draft this restore replaces is filed in history before it
      is written over.
    </p>

    <ul class="restore-list">
      {#each target.entries as entry (`${entry.id}`)}
        <li class="restore-item">
          <span class="restore-item__id">#{entry.id}</span>
          <span class="restore-item__title">{entry.title}</span>
          <span class="restore-item__mark">
            {entry.willReplace
              ? "will replace"
              : "will bring back (deleted since)"}
          </span>
          {#if entry.id > 0}
            <form class="restore-form" method="POST" action={actionHref}>
              <input type="hidden" name="scope" value={target.scope} />
              <input type="hidden" name="timestamp" value={target.timestamp} />
              <input type="hidden" name="entryId" value={entry.id} />
              <input type="hidden" name="draftVersion" value={draftVersion} />
              {@render restoreOptIn()}
              <Button type="submit" variant="submit">Restore</Button>
            </form>
          {:else}
            <span class="restore-item__unusable">
              this saved copy carries no id a restore can use
            </span>
          {/if}
        </li>
      {/each}
    </ul>

    <div class="restore-foot">
      <a class="restore-link" href={versionsHref}>Choose a different version</a>
      <Button href={closeHref} variant="action">Close</Button>
    </div>
  {:else if record}
    <p class="restore-lead">{record.comparison}</p>

    {#if record.items.length === 0}
      <p class="restore-empty">
        This version held no part of the {wholeRecordNoun} this editor writes.
      </p>
    {:else}
      <ul class="restore-list">
        {#each record.items as item (item.label)}
          <li class="restore-item">
            <span class="restore-item__id">{item.label}</span>
            <span class="restore-item__title">{item.value}</span>
          </li>
        {/each}
      </ul>
    {/if}

    <p class="restore-lead">
      The whole {wholeRecordNoun} is restored at once: there is no part of it to pick
      out of the version, because a version of a whole record is one record.
    </p>

    <p class="restore-lead">
      A restore writes a new working draft, never a published copy. The {wholeRecordNoun}
      you are editing now is filed in history as it stands before the new draft is
      written, so the copy you are about to replace stays one click away.
    </p>

    <form class="restore-form" method="POST" action={actionHref}>
      <input type="hidden" name="scope" value={record.scope} />
      <input type="hidden" name="timestamp" value={record.timestamp} />
      <input type="hidden" name="draftVersion" value={draftVersion} />
      {@render restoreOptIn()}
      <Button type="submit" variant="submit">
        {`Restore the whole ${wholeRecordNoun}`}
      </Button>
    </form>

    <div class="restore-foot">
      <a class="restore-link" href={versionsHref}>Choose a different version</a>
      <Button href={closeHref} variant="action">Close</Button>
    </div>
  {:else}
    <p class="restore-lead">
      {#if isWholeRecord}
        Pick the version to put the whole {wholeRecordNoun} back into your draft from.
        Five are listed, newest first; each one is labelled with the tier it was found
        in.
      {:else}
        Pick the version to restore one {entryNoun} from. Five are listed, newest
        first; each one is labelled with the tier it was found in.
      {/if}
    </p>

    {#if isWholeRecord}
      <p class="restore-warn">
        Restoring one of these versions replaces the {wholeRecordNoun} you are editing
        now, whole - every section and field it holds - with the version you pick.
        Nothing published is touched, and the copy you are replacing is filed in history
        first.
      </p>
    {/if}

    {#if versions.length === 0}
      <p class="restore-empty">
        No saved versions were found for this file yet.
      </p>
    {:else}
      <ul class="restore-list">
        {#each versions as version (`${version.timestamp}:${version.scope}`)}
          <li class="restore-item">
            <a class="restore-version" href={version.href}>
              <span class="restore-item__title">{version.dateLabel}</span>
              <span class="restore-item__mark">{version.tierLabel}</span>
            </a>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="restore-foot">
      <Button href={closeHref} variant="action">Close</Button>
    </div>
  {/if}
</UnsavedChangesDialog>

<style>
  .restore-lead,
  .restore-note,
  .restore-empty {
    margin-top: 0.75rem;
  }

  .restore-note {
    color: var(--o-dk);
    font-weight: 700;
  }

  .restore-warn {
    margin-top: 0.75rem;
    font-weight: 700;
  }

  .restore-list {
    list-style: none;
    margin: 1rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.6rem;
    max-height: 50vh;
    overflow-y: auto;
    padding-right: 0.5rem;
  }

  .restore-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    border-top: 1px solid var(--y-md);
    padding-top: 0.6rem;
  }

  .restore-item__id {
    font-variant-numeric: tabular-nums;
  }

  .restore-item__title {
    flex: 1 1 12rem;
    font-family: var(--font-jsf);
    font-size: 1.15rem;
    color: var(--bg-dk);
  }

  .restore-version {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    font-family: var(--font-jsf);
    font-size: 1.15rem;
    color: var(--bg-dk);
    text-decoration: none;
  }

  .restore-version:hover {
    color: var(--bg-lt);
  }

  .restore-item__mark,
  .restore-item__unusable {
    font-size: 0.85rem;
  }

  .restore-item__unusable {
    color: var(--o-dk);
  }

  .restore-conflict {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0 0 1rem;
    padding: 1rem;
    border: 0.15rem solid var(--o-dk);
    border-radius: 0.5rem;
  }

  .restore-conflict-notice {
    margin: 0;
    font-family: "arial-serif";
    font-size: 0.95rem;
    line-height: 1.5;
  }

  .restore-conflict-optin {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-family: "josefin-bold";
    font-size: 1.1rem;
    cursor: pointer;
  }

  .restore-conflict-optin__field {
    width: 1.25rem;
    height: 1.25rem;
  }

  .restore-form {
    margin: 0;
  }

  .restore-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-top: 1rem;
  }
</style>
