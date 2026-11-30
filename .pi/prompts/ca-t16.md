# Card T16 of 15+1: stop a page view from moving the draft out from under an editor

## Goal

Make `T9`'s 409 mean what it says. Today a 409 can be produced by an editor who never edited anything: opening an
editor page files a baseline snapshot **and advances the draft's timestamp**, so the other tab's next save is refused
for a reason nothing on screen explains. Card `T16` stops a view from re-stamping an unchanged draft, and makes the
refusal text say what actually happened when something else cannot be fixed.

## Facts, measured 2026-11-28 (the `T10` click-through, `scratch/t10-accepted.clickthrough.ts`)

- `src/routes/poems/edit/[...pid]/+page.server.ts:354-357`: `load` runs `const poemsFile = await readPoemsFile();`
  then `await ensurePoemsBaselineSnapshot(poemsFile);` — a **page view writes**.
- Measured in a `--mode fsprobe` dev run (`CONTENT_LIVE_SOURCE=fs`, local store, seeded draft): the poems draft stamp
  went from the seeded `1793775110415` to `1795888556651`, and **no `?/save` was ever posted for poems** by the probe.
  The only writes the probe made for poems were a `?restore` panel load and an entry restore that landed
  `303 ?restored=1795888556651&entry=1&scope=draft`.
- The guard works exactly as designed on top of that: a stale save is 409 (`draftConflictMessage("save")`, one
  `overwrite` field offered on the refused page), and the same save with `overwrite=true` posted reaches
  `303 ?saved=1`. What it cannot do is tell the editor that the thing which moved their draft was a **view**.
- Two links to a poem are the same poem, and two tabs in one browser share one editor session (`EDITOR_SESSION_TTL_MS`
  7 days, `auth.server.ts:50-53`; `scratch/t9-two-tab.clickthrough.ts` proved the shared-session part in the `T9` run).
  A tab that merely loads the poems editor is therefore a write that re-stamps the draft another tab was handed.
- AGENTS's decisions still stand and are the reason the view-time snapshot exists at all: history keeps **every**
  version forever and nothing is pruned, and a version a restore replaces is filed **after** the restore writes. The
  view-time baseline is what makes a version exist before anyone saves.

## Measured by this card's own run (2026-11-30) — the facts above are half false

- Step 1 reproduces: seven editor `load` bodies call an `ensure*BaselineSnapshot` — `landing/edit/[...sid]/+page.server.ts:383`,
  `layout/edit/+page.server.ts:378`, `poems/edit/[...pid]/+page.server.ts:358`, `terms-of-service/edit/+page.server.ts:374`,
  `the-quintuplapus/edit/[...aid]/+page.server.ts:362`, `the-souljuicer/edit/[...aid]/+page.server.ts:356`,
  `web-experience/edit/[...wid]/+page.server.ts:382` — and `src/lib/editing/core/store.server.ts:74-77` makes each one
  a `saveSnapshot(…, { copyIfMissing: true })` history write keyed to the draft record's **own** number. It never
  writes the draft record. So Design 2 is already implemented, and Design 1's re-stamp does not exist to remove.
- Step 2's assertion held **before any change was made**, on both keys the card names: two loads with no save left
  `terms-of-service` at `1790467200000` and `poems` at `1793775110415`, payloads byte-identical, no copy filed either
  time (copies at those numbers already exist in AGENTS fact 5's 17-tiered inventory). Step 3 has nothing to change.
- Step 4 measured against a dev server (`scratch/t16-two-tab.clickthrough.ts`, `--mode fsprobe`, one cookie jar): tab A
  and tab B on `terms-of-service` left the draft at `1790467200000`, and tab A's save came back `303 ?saved=1` — saved,
  not refused; poems behaved the same with its own stamp and `303 POST /poems/edit/1?/save` in the vite log. Step 5
  never fired: `draftConflictMessage`'s "something else saved while this page was open" is accurate, so no message text
  changed and no card step had to be traded for another.
- Where the 2026-11-28 measurement went wrong: the move it records for poems (`1793775110415` → `1795888556651` with no
  `?/save`) is the **restore** that probe its own report names — `303 ?restored=1795888556651&entry=1&scope=draft`. A
  restore re-stamps on purpose; a view does not. The bullet above saying "a tab that merely loads the poems editor is
  therefore a write that re-stamps the draft another tab was handed" is false, and AGENTS fact 13 is rewritten with
  that sentence retired (2026-11-30), quoting it in full.
- What this run did land: `test/lib/editor-view-baseline.test.ts` (6 tests — real payloads in a sandbox tree, first load
  files the draft's own stamp, second load files nothing, only a save re-stamp files another copy, two views leave both
  tabs able to save), the AGENTS fact 13 rewrite, a new AGENTS fact 20 recording the suite-ordering hazard and the
  gitignored-tree damage this session hit and repaired, and no source file. Suite totals 73 files / 1125 tests.

## Design (already decided, do not redesign)

1. **The baseline filing stays; the re-stamp goes.** A load may file a baseline snapshot of the draft it is showing.
   It may not change that draft record's `timestamp` when the record's content is unchanged. `timestamp` is reserved
   for writes that change the record: a save, a restore, a delete, a release.
2. **A baseline filing that duplicates what is already filed does nothing.** The copy is keyed by the draft record's own
   stamp, so a view of an unchanged draft files bytes identical to a copy that already exists under that stamp. When
   such a copy exists, the load writes nothing and leaves the draft alone.
3. **The refusal text names the real cause if 1 and 2 cannot hold.** `draftConflictMessage` (`save | restore`) currently
   says "something else saved while this page was open". If a view still advances a stamp after this card's change, the
   message must instead say that a saved version was filed while this page was open — and the card may not make the
   message vaguer to avoid naming it.
4. The guard itself is not touched: no content comparison, no second dirty-tracking system, nothing added to
   `EditorShell.svelte`'s `isDirty` / `requestNavigation` seam (`EditorShell.svelte:42-59`), no `beforeunload` listener.

## Steps

1. Find every load path that writes a draft on a view. Start with the names, not the assumptions:
   `rg -n "ensureBaseline|ensurePoemsBaseline|ensureLandingBaseline|ensureEntryBaseline|ensureSouljuicerEntryBaseline|ensureQuintuplapusEntryBaseline" src/routes src/lib/editing`.
   `poems` is measured; the rest are named by AGENTS and unmeasured. Report which load bodies contain them.
2. Write the failing test first, in a new file `test/lib/editor-view-baseline.test.ts`: for one whole-record key and one
   entry-list key, read the draft's `timestamp`, load the editor page twice with no save, read the `timestamp` again, and
   assert it is unchanged. Both keys need a draft, so seed from the bundled payloads the way
   `scratch/t10-seed-local-drafts.ts` does (draft scope only, `src/data/draft/`, never `src/data/live/`).
   `src/data/history/` is git-ignored and a load files real copies into it: the suite must remove copies the load filed
   and report how many.
3. Make it pass by implementing 1 and 2 of the Design. Do not delete an existing baseline filing to make the test pass;
   a filed version is what a restore has something to read out of.
4. Re-measure the two-tab story end to end and report it: tab A opens the editor, tab B opens the same editor, tab A
   saves. Today tab A is refused because tab B's load re-stamped the draft. After this card tab A must save cleanly.
   A scratch probe is enough (`scratch/t9-two-tab.clickthrough.ts` and `scratch/t10-accepted.clickthrough.ts` are both
   working fetch-based probes with one cookie jar).
5. If step 3 cannot hold for some key, land the message change from 3 of the Design instead, and say which key and why.
6. Append a short entry to `docs/handoffs/PROGRESS.md`. Update AGENTS fact 13 so the "a page view is a write" sentence
   describes the fixed behavior rather than the bug.

## In scope

`src/lib/editing/resources/*/**.server.ts` and the load-time baseline calls they make, `src/routes/*/edit/**`,
`src/lib/editing/core/draftGuard.server.ts` message text only if step 5 applies, one new test file, the two scratch
probes. Nothing else.

## Do not

Do not remove a baseline filing, prune a snapshot, or delete anything under `src/data/history/`. Do not PUT, GET,
DELETE or release in the bucket; no `scripts/*--apply`. Do not weaken the `T9` guard: its 409, its `overwrite=true`
opt-in, its `fail(..., values)` return and its two-tab tests are finished work (`cb36507`) — a card that fixes a view
by making the guard softer has made the store worse, and must not be committed. Do not add a dependency. Do not run the
Playwright suite: as of `T17` (`1a576ca`) it searches only `test/e2e` and matches `*.e2e.ts`, and `test/e2e` holds
zero spec files, so there is nothing there to run. As of `b41a3c5` its `webServer` is `npm run dev` on :5173, and
since 2026-11-29 chromium 1248 is installed on this laptop (AGENTS fact 15), so a first spec _is_ possible - but
writing one is not this card's step, and no card has authorized an e2e spec. This card's end-to-end measurement
stays with the fetch-based scratch probes, which already carry a cookie jar. Do not re-run `T9` or `T10`.

## Done when

- `test/lib/editor-view-baseline.test.ts` exists and the assertion it encodes passes, and `npx vitest run` reports the
  totals.
- Step 4's run reports, per key touched, the draft `timestamp` before and after the two tab loads and the result of
  tab A's save: refused or saved, chosen honestly.
- Step 1's grep sweep is reported with names and line numbers.
- The suite passes without pruning any local history copy that a load filed, and `git status` is clean afterwards.

## Commit

One commit per run, message shaped like: `fix(editor): stop a page view from re-stamping a draft it did not change`.
Leave scratch out. Do not push a card that skipped a step.

## Report back

Which load bodies file a baseline on a view; the before/after stamps from step 2 and step 4; whether tab A's save is
still refused and what it is refused for now; whether the refusal message changed and what it now says; how many local
history copies the loads filed and how many were removed; totals for unit tests, lint, prettier and svelte-check.
