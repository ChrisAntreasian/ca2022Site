---
description: Card T12 — name the saved versions a restore cannot read, before an editor is asked to pick one
argument-hint: "[extra instructions]"
---

Card **T12** on `feature/s3-json-data-store` — a follow-on written after the ten-card run closed. Run `T10` first
(`full suite + AGENTS.md refresh`), then `T11` (the delete/release guard) if you are running them in order: this card
changes the restore panel's own load, so it is the one to leave until the guard cards have landed. Do only this card.

${@:-}

## Goal

An editor opening the saved-version picker is today offered versions that **cannot be read**, and finds that out only
after confirming the restore. Say which rows are unreadable, in the store's own words, at the moment the list is
rendered — without hiding them, without repairing anything, and without reading history on an ordinary load.

## Facts this card was written against (recorded by T8 on 2026-11-28 and re-measured the same day; re-measure in scratch

before quoting any of them)

- What the landing picker offers, in the order it offers it: `1794524536985/draft`, `1794499017685/draft`,
  `1794499017683/draft`, `1686461314521/draft`, `1686461314521/legacy`. **Two read, three refuse** with the store's
  sentence `Invalid landing data file.`, which the landing schema spells as `SchemaError(Missing key at
["timestamp"])`. Each of the three is a **38-byte** file whose top-level keys are `[name, data]` and whose bytes
  are identical to the other two (sha256/16 `b9ffed7eb5fcb219`) — test-junk drafts from the T5 era.
- layout offers `1686461314503/draft` and `1686461314503/legacy`, both readable. terms-of-service offers
  `1790467200000/legacy` alone, readable.
- web-experience is the worst case: the store lists 25 versions and its codec refuses all 25 — the 24 flat pre-S3
  copies for a missing `poems` key inside `page_details`, and `history/draft/web-experience/333.json` because its
  `data` is a bare `[]`. Its restore works only out of a copy its own writer files.
- the-quintuplapus and the-souljuicer each have one readable 2023 version (1686541284942 / 1686539745964), held
  twice (flat and draft-tier).
- Bucket roots, measured 2026-11-28 with `pull-content.mjs`'s own read-only dry run: `data/` = **21 objects**
  (7 draft, 7 live, 7 `history/draft/…`, zero legacy-tier, zero live-tier history); `dev-data/` = **17 objects**
  (7 draft, 7 live, 3 `history/draft/…`). `AGENTS.md` fact 5 says the local tree held 72 snapshot files as of
  2026-11-23; `find src/data/history -name '*.json' | wc -l` says **75** today, and three of the additions are
  `src/data/history/draft/landing/1795852338238.json`, `…/1795852686288.json` and `…/1795852699017.json` — draft-tier
  snapshots of 38-byte landing junk, filed by scratch writes on 2026-11-28. A picker built from that tree now offers
  junk as a restorable version, which is exactly what this card is for.
- The picker's load rule today, already pinned by tests: an ordinary load reads **no history at all**; the five
  versions come from `listHistoryVersions(limit = 5)` (`src/lib/editing/core/store.server.ts`), and
  `readSnapshot(scope, timestamp)` is only called when a version is opened. `HistoryDialog.svelte` is a two-step
  picker, all of it URL-driven (`?restore` sentinel, `restoreVersion`, `restoreScope`).

## Design (already decided, do not redesign)

1. **A row is judged by its own resource's codec, through the seam.** On a `?restore` load only, the route opens the
   five versions it just listed with `readSnapshot(scope, timestamp)` — the same call the confirmation makes — and
   marks each row readable or unreadable. Do not re-implement a validator, do not ask the store whether a file
   "looks valid", and do not add a new seam method: `readSnapshot` already answers `null`/refusal with the
   resource's own `invalidDataMessage`.
2. **Read cost is bounded and honest.** At most five snapshot reads, all of them on a `?restore` load, none on an
   ordinary load. Report the measured read count per screen in the report — the card is allowed to cost 5 reads to
   save one wasted confirm-and-refuse cycle, and it is not allowed to quietly make a load cost 5 reads when the
   panel was never opened.
3. **An unreadable row stays in the list, marked.** It keeps its timestamp, its tier label ("(draft)",
   "(published version)", "(pre-S3 copy)") and its `restoreVersion`/`restoreScope`, gets a "cannot be read" marker
   and the store's own reason sentence, and loses its restore form (the row cannot be confirmed). Readable rows are
   untouched. Hiding a row is not allowed: an editor must be able to see that a version exists and is broken, since
   that version may be the only copy of something.
4. **Distinguish "cannot be parsed" from "could not be reached".** A store failure, a wrong-shape body or a network
   outage is not an invalid version — the row gets "not checked" and keeps its form, and the refusal at confirmation
   is still what stops the write. This is fact 7's rule and T5's rule, and the badge must not break it: an outage is
   never dressed up as "this version is gone" or "this version is corrupt".
5. **The confirmation-time refusal is not replaced.** Everything T5/T6/T7/T8/T9 proved about refusals stays: refused
   before any write, `?restore-failed=1` or `fail(...)` with the guard's `conflict` when the draft moved, nothing
   written, no baseline filed. The badge is a first, cheaper answer, not a second authority.
6. **Nothing is repaired.** No schema change, no codec change, no rewrite of a snapshot, no pruning, no bucket
   deletes, no rename, no "valid" flag on a file. The card makes the lie visible; it is not allowed to make the
   junk go away, and it must say in the report how much junk is still there.

## Steps

1. Read the four routes' `?restore` load blocks with `rg -n` and `sed -n` offsets (`store.server.ts` is 230 lines,
   `HistoryDialog.svelte` is 306 — do not read them whole) and write down exactly where the list is built and where
   the confirmation read happens. That pair of places is where the badge goes.
2. Put the per-row check where the list is built, in each of the seven `+page.server.ts` loads, through
   `readSnapshot` only. Carry the result into `HistoryDialog.svelte` as data, not as a new component: the row's own
   fields are what change, and the whole-record branch (`record` + `wholeRecordNoun`, `target={null}`) and the
   entry branch (`target` + `entryNoun`, default "poem") both stay shaped as they are.
3. Make the marker render in both branches: the marker, the reason line, and the removal of that row's
   `class="restore-form"` when the row is unreadable. Keep the version links (`restore=<ts>` / `restoreVersion` +
   `restoreScope`) where they are so the list is honest about what exists.
4. New `test/lib/editor-version-readability.test.ts` (the nearest relative files are 1,031 / 1,410 / 2,019 / 1,798
   lines — all over the trigger, so this is a new file). Cover at least: a `?restore` load reads at most the five
   versions it lists, in the recorded call order (`listHistory` then one `readSnapshot` per row, against a fake
   `DataStore`); a row whose snapshot its codec refuses is marked unreadable with the resource's own sentence and
   carries no restore form; a readable row beside it is untouched; a store failure during a check marks the row
   "not checked", keeps its restore form, and is not worded as a corrupt version; an ordinary (non-`?restore`) load
   makes **no** history call at all; one row's failed check never blanks the other rows; the poems screen still
   reads "poem" and the whole-record screens still read their own nouns.
5. Re-run the three restore-UI files that already pin this panel (`test/lib/poems-restore-ui.test.ts`,
   `test/lib/editor-restore-rollout.test.ts`, `test/lib/editor-whole-record-restore.test.ts`) and fix only what this
   card legitimately changed — say which assertions you changed, and why, in the commit body.
6. Scratch measurement, never committed (`scratch/t12-*-inventory.clickthrough.ts`, read-only): for each of the seven
   keys, list what the picker offers today and mark readable / unreadable / not-checked, with the byte size and the
   top-level keys of every refusing copy. Report the before-and-after counts per key — this is the card's evidence,
   and the numbers in the facts block above must be corrected in `PROGRESS.md` if scratch disagrees with them.
7. Finish the card the way `AGENTS.md` says. Leave `src/data/history/` exactly as you found it — this card's scratch
   runs must file nothing there.

## In scope

The seven `+page.editor load blocks` (`?restore` branch only), `src/lib/editing/HistoryDialog.svelte`, new
`test/lib/editor-version-readability.test.ts`, the four `+page.svelte` props blocks if the panel data flows through
them, and the three restore-UI test files this card legitimately touches.

## Do not

Do not touch `store.server.ts`'s ordering rules, `dataStore.server.ts`, any resource codec or schema, `poems.ts`,
`draftGuard.server.ts` or the delete/release actions (card T11 owns them). Do not change `listHistory`/`readHistory`
tiers or the `limit` rule. Do not prune, delete, re-write, re-name or re-seed a snapshot, a draft or a bucket object.
Do not PUT, GET or DELETE in the bucket. Do not make an ordinary load read history. Do not hide a row. Do not add a
dependency. Do not run the full suite or edit `AGENTS.md` (card T10 owns both).

## Done when

`npx vitest run test/lib/editor-version-readability.test.ts test/lib/poems-restore-ui.test.ts
test/lib/editor-restore-rollout.test.ts test/lib/editor-whole-record-restore.test.ts
test/lib/editor-draft-guard.test.ts` green, `svelte-check` 0/0, prettier + eslint clean on the changed files,
`npm run check:encoding` clean, committed, pushed, ≤5 lines appended to `docs/handoffs/PROGRESS.md`.

## Commit

`fix(editor): name the saved versions a restore cannot read, before an editor is asked to pick one`

## Report back

- Per key: how many rows the picker offers, how many it now marks unreadable, and the measured read count each
  screen spends on a `?restore` load and on an ordinary load.
- Every assertion you changed in the three existing restore-UI files, with the reason.
- The junk inventory you found, in bytes and top-level keys — including the three 2026-11-28 landing draft-tier
  copies — and what you deliberately did **not** clean up.
- Whether any key now offers zero readable versions, and what an editor is told in that case.
