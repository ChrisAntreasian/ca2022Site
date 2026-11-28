---
description: Card T11 — guard a delete and a release out of a draft the editor never saw (the two draft writes T9 left unguarded)
argument-hint: "[extra instructions]"
---

Card **T11** on `feature/s3-json-data-store` — a follow-on written after the ten-card run closed. **Run `T10` first** (`/ca-t10`): it is the full-suite sweep, the click-through runbook and the `AGENTS.md` refresh, and its report outranks anything written below. Do only this card.

${@:-}

## Goal

1. `?/delete` and `?/release` are the draft-writing actions the 409 never decided. Make them refuse a page
   built from a draft the store no longer holds, the way the seven saves and seven restores do.
2. A refused delete must not throw the editor's typed text away either — today a `?/delete` click posts the whole
   save form and the redirect discards every field in it.

## Facts this card was written against (measured 2026-11-28; re-measure with `rg -n`, and say what changed)

- `refuseIfDraftChanged(` appears exactly twice in each of the seven `+page.server.ts` files — **14 guarded
  actions**: `src/routes/layout/edit/+page.server.ts`, `.../terms-of-service/edit/+page.server.ts` and the five
  bracket-path routes (poems, web-experience, the-quintuplapus, the-souljuicer, landing).
- `delete: async` exists in four routes: `poems/edit/[...pid]` (line ~462), `web-experience/edit/[...wid]` (~593),
  `the-souljuicer/edit/[...aid]` (~462), `the-quintuplapus/edit/[...aid]` (~475). `release: async` exists in **one**:
  `poems/edit/[...pid]` (~580). The three whole-record keys have no delete and no release.
- The four delete buttons are `formaction="?/delete"` **inside** the save form (`poems/…/EditPane.svelte:97`,
  `the-souljuicer:150`, `the-quintuplapus:169`, `web-experience:212`), so they already post `draftVersion` and every
  other field the save form holds. Nothing compares that `draftVersion` today.
- `poems/edit/_components/EditPane.svelte:114` is a second, separate form (`class="release-form"`, `action="?/release"`)
  carrying no fields and no `draftVersion`. `test/lib/editor-draft-guard.test.ts:1528`
  (`"leaves the release form out of it…"`) **pins that absence** and must be edited, not worked around.
- `requireReleasable` (`src/lib/content.server.ts:212`) asks two questions only: does the key have a live tier to
  overwrite, and is live content read from S3. It never asks which copy the editor was looking at.
- `src/lib/editing/core/draftGuard.server.ts` exports `readDraftGuard(formData)`, `draftChangedSince`,
  `refuseIfDraftChanged({ submitted, current, overwrite, message })` (409) and `draftConflictMessage(kind)`
  (kinds today: `save`, `restore`). `src/lib/editing/core/DraftGuard.svelte` renders the hidden `draftVersion`
  field and the post-refusal `overwrite` opt-in, and renders no submit button.

## Design (already decided, do not redesign)

1. **Four sentences, not two.** `draftConflictMessage` grows to the kinds `save | restore | delete | release`. A
   delete sentence says nothing was deleted, the entry is still in the draft, the text typed into this form is
   still in the form, and what to do (reload, or tick the box and delete on purpose). A release sentence says
   nothing was published, the draft this page was built from is not the draft the store holds, and what to do
   (reload and publish the newer draft, or tick the box and publish it on purpose). Keep the existing two kinds
   word-for-word; the tests already pin them.
2. **The delete guard reads the draft this action already reads.** No second store call: pass the timestamp of the
   file the delete action just opened as `current`, in the same shape the save action uses
   (`const current = await readXFile(); refuseIfDraftChanged({ ...readDraftGuard(formData), current: current.timestamp, … })`).
   Ordering in every delete: `requireEditorAccess` → the entry-id validation (400) → the draft read → the guard →
   `delete*EditorValue`. An unreadable draft is **not** a conflict: it propagates as it does today.
3. **A refused delete returns the values.** `fail(409, { action: "delete", message, values: <the route's own parse
of the posted form, the same shape its save action puts in `values:`>, conflict: true })` — no new parser, no
   new component: the pane already renders `draftConflict` off `form.conflict === true`, and the delete button is a
   `formaction` on that same form, so "tick the box, click delete again" is the second deliberate act.
   Accepted deletes keep their existing `?deleted=1` redirect and destination rules untouched.
4. **The release form carries its own guard.** Put a second `<DraftGuard>` inside the poems release form. Ordering:
   the existing `isReleasable` availability check → the draft read → the guard (`current` = the draft's timestamp) →
   `requireReleasable`/`releasePoemsFile()`. Refusal: `fail(409, { action: "release", message, conflict: true })`
   (there are no form values to keep — the form carries none). An accepted release keeps `?released=<timestamp>`.
   Do not make the release opt-in a default and do not pre-fill `overwrite` anywhere.
5. **No accepted live write happens in this card.** A live accepted release in S3 mode is a bucket PUT, and this
   card does not authorize bucket writes: prove the accepted delete and the accepted release against a fake store
   in tests, and measure only refusals live. See step 6.

## Steps

1. Grow the sentences in `draftGuard.server.ts`, and grow the module's own header: the header today says a release's
   only pre-write check is `requireReleasable` and that a stale delete is refused by nothing. Both of those
   sentences stop being true in this card, and the header must describe the state it leaves behind, not the state
   it was written against.
2. Wire the four delete actions (poems, web-experience, the-quintuplapus, the-souljuicer). Keep each route's
   existing `fail(...)`/`redirect(303, …)` conventions and its own 400/404 checks.
3. Wire the poems release action, add the guard to the poems release form, and let `poems/edit/[...pid]/+page.svelte`
   surface `form.conflict` for the release form too (read the props block with `rg -n`; do not read whole files).
4. Edit `test/lib/editor-draft-guard.test.ts:1528` so the release-form test asserts the opposite of what it asserts
   today, and say so in the commit body. Do not extend that 1,798-line file any further — the nearest existing
   relative is over the ~450-line trigger, so the new work goes in a new file.
5. New `test/lib/editor-draft-guard-delete-release.test.ts`, covering at least: a stale delete refused in each of
   the four keys (409, `conflict: true`, `values` present, the writer for that key never called, no baseline
   snapshot filed, no `release()` called); the same delete with `overwrite=true` writes and still redirects
   `?deleted=1`; a stale release refused with no `release()` call; an accepted release with `overwrite=true`
   publishes and lands `?released=`; the four delete `formaction`s still sit inside the save form; the poems
   release form carries a `draftVersion` field and no `overwrite` field until it is refused; and a delete refused
   for a bad id still behaves exactly as it does today.
6. Scratch probe, never committed (`scratch/t11-*.clickthrough.ts`): the two-tab replay T9 used — one cookie jar, a
   stale `draftVersion` on a `?/delete` click → 409 with the delete sentence and the typed text back in the page;
   the same click with the checkbox ticked → refused by nothing and lands `?deleted=1`. Clean up afterwards the way
   T9's cards did: `src/data/draft/` empty again, `src/data/history/` back to the file count you found (75 today),
   `src/data/live/` gone from `git status`. Stop a dev run by PID (`powershell -File` with `Get-CimInstance
Win32_Process | Where-Object CommandLine -match vite | Stop-Process`), never `taskkill //F //IM node.exe` — that
   kills the harness mid-card, which is how the T9 session died.
7. Finish the card the way `AGENTS.md`'s "Finish every card the same way" says.

## In scope

`src/lib/editing/core/draftGuard.server.ts`, `src/lib/editing/core/DraftGuard.svelte` only if the opt-in needs a
label the pane cannot supply, the four `delete: async` actions, the poems `release: async` action, the four entry-tier
`EditPane.svelte` files, `poems/edit/[...pid]/+page.svelte`, the pinned test at `editor-draft-guard.test.ts:1528`,
new `test/lib/editor-draft-guard-delete-release.test.ts`, and the five `test/routes/*-edit-page.server.test.ts`
fixtures those four routes load.

## Do not

Do not touch `delete*EditorValue`, `upsert*`, `remove*`, `release()`, `store.server.ts`, `dataStore.server.ts`,
`content.server.ts`'s `requireReleasable`, or the `formaction` pattern the delete buttons already use. Do not add a
dirty-state system, do not make `overwrite` a default anywhere, do not change the accepted-path redirects. Do not
PUT, DELETE or GET anything in the bucket. Do not edit `AGENTS.md` (card T10 owns its facts) and do not run the full
suite (T10 owns it). No new npm dependencies.

## Done when

`npx vitest run test/lib/editor-draft-guard-delete-release.test.ts test/lib/editor-draft-guard.test.ts
test/routes/poems-edit-page.server.test.ts test/routes/web-experience-edit-page.server.test.ts
test/routes/the-quintuplapus-edit-page.server.test.ts test/routes/the-souljuicer-edit-page.server.test.ts`
green, `svelte-check` 0/0, prettier + eslint clean on the changed files, `npm run check:encoding` clean, committed,
pushed, ≤5 lines appended to `docs/handoffs/PROGRESS.md`.

## Commit

`fix(editor): refuse a delete or a release out of a draft the editor never saw`

## Report back

- `rg -c "refuseIfDraftChanged\("` per route, before and after — the count each route carries when you finish.
- Whether a refused delete now keeps the editor's typed text, and what a refused delete used to keep.
- What a stale release says, and what the poems release form carries before and after a refusal.
- Anything that still writes a draft without going through the guard, by name — or say that nothing does, with the
  measurement that proves it.
- The scratch run's numbers, and what you had to remove from `src/data/` to leave the tree as you found it.
