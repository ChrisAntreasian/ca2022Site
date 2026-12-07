# Standing instructions for agents — ca2022Site

Branch `feature/s3-json-data-store`. The durability/restore work is split into cards `T0`–`T10`
(`.pi/prompts/ca-t*.md`, run them as `/ca-t5` etc). **Do one card per session.** Read
`docs/handoffs/PROGRESS.md` before starting and append a short entry when you finish — cards already
listed there as done must not be re-run. Verified 2026-11-22; refresh this file if a fact below stops
being true.

Cards `T11`-`T18` are follow-ons written 2026-11-28, after `T10` was reached (`T16` by the closeout itself, from fact 13
below; `T18` written 2026-11-29 by `T17`'s closing session at the user's ask, and **run 2026-11-29: the stale 17 / 21 / 75
numbers it was written to replace are gone from this file**): `T11` guards a `?/delete` and a
`?/release` out of a draft the editor never saw (the two draft-writing actions `T9`'s 409 does not decide), `T12`
names the saved versions a restore cannot read before an editor is asked to pick one, `T13` adds a tracked read-only
`scripts/s3/s3-inventory.mjs` probe, `T14` gates unreadable tiny history snapshots out of the backfill plan, and `T15`
runs the applied steps (`--apply`) only with the user's authorization quoted in its own invocation, and `T16` (ran 2026-11-30) turned out to be a card whose premise its own measurement refuted - no editor page view
re-stamps anything, and fact 13 now says so with `test/lib/editor-view-baseline.test.ts` pinning it; no source file
changed in that run, and fact 20 records what the same session broke and repaired in the gitignored data tree.
`T17` lints the `.svelte` files and gives `playwright.config.ts` a `testDir`, both authorized by the user on 2026-11-28. `T18` rewrote
facts 3, 4, 5 and the summary sentence below against a same-session read-only inventory, and recorded the two things a
git-only reader cannot see - the false sentence in `547c34f`'s message and the gitignore that hides the handoff
ledgers, now fact 17. `T19` (authored 2026-11-30, **not run**) is the card that puts the first file in
`test/e2e/`: the editor gate driven in a real browser, the one chain a unit suite cannot reach. `T20` (**authored and ran
on 2026-11-30**, one commit, pushed) is the card that made `test/lib/dataStore.mirror.test.ts` and
`test/lib/dataStore.s3.test.ts` runnable in one vitest invocation instead of one file per invocation, and put an
assertion in the suite that a run must not write into the real `src/data/` - fact 20 names the damage it was written to
prevent, the route it took, and the numbers that changed. Its CI gate stayed open: after the push, fact 21 names four
files CI points at instead of the pair - `upload-history.test.ts:617`, `upload-history-tiny.test.ts:270`, `s3-inventory.test.ts:392`, `editor-dev-prod-split.test.ts:26` - and they are gates on `.env` files and gitignored payload a checkout cannot hold. The card for them is **not authored yet**, and the decision about them is the user's. The same session
fixed the five held lint warnings (fact 16), repaired the seven legacy snapshots (fact 18) and reshaped
`npm test` (fact 15). **`T10` is still
the closeout and still runs first** — its report outranks these cards' prose. What facts 3, 4 and 5 carry now is a
`T18` measurement of 2026-11-29, not `T10`'s 2026-11-28 one: `dev-data/` **17 objects / 471.7 kB** (7 draft, 7 live,
3 `history/draft`, **0 objects under 200 B** - the "2 of them 74-byte probe drafts" `T10` quoted are not in the bucket,
fact 3 says where that was measured), `data/` **81 objects / 3096.7 kB** (**60 of them `history/legacy/…`, written by
`T15`'s applied backfill** - so "21 objects" and "no legacy tier" are gone), and the local snapshot tree at **78 files
(61 flat + 17 tiered)**, `T15`'s applied pull having written three tiered copies on 2026-11-29 11:57 (fact 11 names
them). Re-measure with `scripts/s3/s3-inventory.mjs` before quoting any bucket number, and say which root each number
came from - a run with `CONTENT_S3_PREFIX` set (`.env.local` sets it to `dev-data`) measures one root and nothing else,
so pass `--prefix=data` when you want production's numbers. Facts 13-16 below are the
click-through's findings, added by `T10`. `T13`'s probe and
`T10`'s refresh are where those numbers get rewritten rather than re-quoted.

## Verified facts

1. **Store choice is a one-liner and is captured at import time.** Every
   `src/lib/editing/resources/*/*.server.ts` builds
   `createJsonEditorStore({ store: contentDataStore(), … })`. `src/lib/content.server.ts:159`
   returns the S3 store when `CONTENT_LIVE_SOURCE === "s3"`, else `fsDataStore` — and, since `ee06acd`, the
   S3 branch returns it wrapped in `createMirroringDataStore` unless `CONTENT_LOCAL_MIRROR` is `false`.
   Changing the env var on a running server does nothing — a module-level call captured the choice.
2. `CONTENT_LIVE_SOURCE` gates reads **and** writes. The S3 store is wrapped in `createMirroringDataStore`
   (`src/lib/dataStore.server.ts`, since `ee06acd`) unless `CONTENT_LOCAL_MIRROR=false`, so in S3 mode every
   `writeFile`, `ensureBaselineSnapshot` and `release` lands in the bucket **and** under `src/data/draft/`,
   `src/data/live/` or `src/data/history/`. The mirror is write-only by design: every read and query resolves
   to the primary alone, and a mirror failure is logged (`console.error`) without failing a save the primary
   already accepted. `src/data/draft/` and `src/data/history/` stay git-ignored; `src/data/live/` is no
   longer ignored, so a mirrored release shows up in `git status` and a mirrored draft does not.
3. `createS3DataStore` builds every key off one root: `DEFAULT_S3_PREFIX` is `data` (`data/draft/<name>.json`,
   `data/live/<name>.json`, `data/history/<scope>/<name>/<ts>.json`). `CONTENT_S3_PREFIX` (private env var,
   landed in `7698f07`) overrides that root for the app so a dev run can be pointed at `dev-data`; it must be
   one lowercase path segment. `scripts/s3/seed-s3.mjs` reads the same variable, so a seed cannot disagree with
   the app, and `scripts/s3/upload-history.mjs` (T3, `1923d8e`) reads it too - with `--prefix=<root>` as an
   override - so a backfill cannot quietly pick a root the app would not use. The bucket now holds two roots, both
   measured by `T18` on 2026-11-29 (fact 4 carries the probe's own output lines): `data/`, production's, is
   **81 objects / 3096.7 kB** - 7 draft, 7 live, 7 `history/draft`, **60 `history/legacy`** - and `dev-data/` is
   **17 objects / 471.7 kB** (draft + live for all seven keys, seeded 2026-11-22, plus 3 `history/draft` copies:
   `layout/1686461314503.json` 2,951 B and `terms-of-service/1790467200000.json` plus `terms-of-service/1795887288700.json`
   at 676 B each). `.env.local` sets `CONTENT_S3_PREFIX=dev-data`, so a
   dev-server edit lands under `dev-data/`; a deploy that sets nothing keeps reading `data/`. Neither root holds any
   `history/live/` object, **neither root holds one object under 200 bytes**, and neither root holds a 74-byte
   `draft/poems.json` or a `history/draft/poems/400…` copy: `dev-data/draft/poems.json` is 30,193 B - the same size as
   `data/live/poems.json` - and `dev-data/history/draft/poems/400.json` is not in the bucket at all, measured with
   `node --env-file=.env.local scripts/s3/delete-s3-object.mjs --prefix=dev-data --key=dev-data/history/draft/poems/400.json`
   (dry run, no `--apply`), which reports `NOT THERE … nothing under dev-data/ carries that key`. Fact 4's 2026-11-28
   sentence about "two 74-byte scratch" objects described **local** scratch - fact 5 lists 10 of them under
   `src/data/history/` - not bucket objects, and neither root reproduced it on 2026-11-29.
4. Bucket `ca2022s3` inventory (read-only probe `scripts/s3/s3-inventory.mjs`; `T18` ran it twice in one session on
   2026-11-29 and these are the script's own lines, not a re-quote):
   - `node --env-file=.env.local scripts/s3/s3-inventory.mjs` → `Root: dev-data/`, `17 objects, 471.7 kB total`, `draft: 7
objects, 233.7 kB`, `live: 7 objects, 233.7 kB`, `history/draft: 3 objects, 4.2 kB, stamps 1686461314503 ..
1795887288700`; with `--tiny` it adds `junk candidates: reported, not touched (0 under 200 B)`.
   - `node --env-file=.env.local scripts/s3/s3-inventory.mjs --prefix=data` → `Root: data/`, **`81 objects, 3096.7 kB
total`**, `draft: 7 / 233.7 kB`, `live: 7 / 233.7 kB`, `history/draft: 7 / 233.7 kB`, **`history/legacy: 60
objects, 2395.5 kB, stamps 1686461314503 .. 1793775110415`** - 61 bytes under `data/live/poems.json`'s size per
     legacy copy on average, and the reason fact 4 used to say "no legacy tier".
     `GetBucketVersioning` → `AccessDenied` with this key; LIST/GET/PUT work. Prefix listing works
     (`data/history/draft/poems/` returns exactly poems). Neither root holds a `history/live/…` object. Pull dry runs
     (read-only, `scripts/s3/pull-content.mjs`, measured 2026-11-29): against `data/` it reports `planned 0, skipped-existing
81, skipped-bad 0, live-tier writes 0, bytes 0 B` - every row is already on disk because `T15`'s applied pull landed
     7 live + 60 legacy copies on 2026-11-29 11:57; against `dev-data/` (the root `.env.local` names) it reports `planned
1, skipped-existing 16, skipped-bad 0, live-tier writes 0, bytes 676 B`. `data/`'s smallest object is 676 B and
     `dev-data/`'s is 676 B, so nothing in either root is scratch.
5. Local disk holds **78 snapshot files in two layouts** (`T18`'s count, 2026-11-29: `find src/data/history -name
'*.json' | wc -l` = 78, `-mindepth 2 -maxdepth 2` = 61, `-mindepth 3` = 17): 61 in the legacy flat layout
   `src/data/history/<name>/<ts>.json` (poems 31, web-experience 24, and **six** singles - `about`, `landing`, `layout`,
   `terms-of-service`, `the-quintuplapus`, `the-souljuicer`, not the five this fact used to say), 17 in the tiered
   layout `src/data/history/<scope>/<name>/<ts>.json` (**16 `draft` + 1 `live`**, up from `T10`'s 13 + 1 because
   `T15`'s applied pull wrote `draft/poems/1793775110415.json` 30,193 B, `draft/web-experience/1790024094694.json`
   53,666 B and `draft/terms-of-service/1790467200000.json` 676 B at 11:57 on 2026-11-29). `src/data/history/` is
   gitignored and has never been tracked (fact 17), so `fsDataStore` is the only thing that reads the flat 61 and no
   bucket read can see them: the production bucket holds the tiered copies, `data/history/draft/…` 7 and
   `data/history/legacy/…` 60. The backfill dry run against `data/` (`node --env-file=.env.local
scripts/s3/upload-history.mjs --prefix=data`, run by `T18` on 2026-11-29, no `--apply`) reports `Local snapshots
walked: 78`, `Tiny snapshots (10 under 200 B): 10 reported and not uploaded, 0 named and planned`, `Planned uploads
(67)`, `Dry run done. 0 would be uploaded, 67 already there, 11 refused (10 of them tiny scratch copies), 78
walked` - the 11th refusal being `src/data/history/about/1668876785081.json`, because `about` is not one of the
   seven content keys, and `0 would be uploaded / 67 already there` meaning `T15`'s applied run already put all 67 in
   the bucket. **10 of the 78 are unreadable scratch copies under 200 bytes**, all of them tiered-local now (measured
   with `find src/data/history -name '*.json' -size -200c -printf '%s %p\n'`): six 38-byte `draft/landing/…`
   (1794499017683, 1794499017685, 1794524536985, 1795852338238, 1795852686288, 1795852699017), a 65-byte
   `draft/web-experience/333.json`, three 70-byte `poems` copies (`draft/poems/111.json`, `draft/poems/222.json`,
   `live/poems/222.json`). They hold nothing a restore could read, `T14`'s gate refuses all 10, and they are the only
   scratch this repo has - the bucket has none (fact 3).
6. `e500(msg)` is `error(500, msg)` from `@sveltejs/kit` 3.1.1. The thrown `HttpError` has keys
   `status` and `body` only — **no `message` property**. The text lives in `body.message`. Assert
   with `isHttpError`/`status`, or a bare `.rejects.toThrow()`; never
   `rejects.toThrow("substring")` for `e500` text (that is what `test/lib/content.test.ts` does).
7. `listHistory` / `readHistory` exist on both stores (committed in `383297c`), and both read all three
   tiers. The fs store reads the local flat layout (`src/data/history/<name>/<ts>.json`); the S3 store reads
   the bucket's `data/history/legacy/<name>/<ts>.json` as `scope: "legacy"` entries and
   `readHistory(..., "legacy")` reads it back - that tier stopped being refused in the T5 store commit, which
   replaced the T3 consequence below. Nothing in either store can _write_ a legacy snapshot:
   `writeFile`, `ensureBaselineSnapshot` and `release` all take a `DataScope`, so a save cannot create or
   replace one. A bucket key with **no** tier segment (`data/history/poems/7.json`) is still not a version -
   the bucket's legacy tier is the three-segment shape, and `pull-content.mjs` maps it onto the flat local
   layout instead of 1:1 (fact 12). `readHistory(name, ts, scope)` defaults `scope` to `draft`, so a `legacy`
   or `live` entry must be read with its scope passed explicitly. The default limit is 100
   (`DEFAULT_HISTORY_LIMIT`), so a UI that shows 5 asks for `{ limit: 5 }` — it does not get 5 by
   default, and the S3 store pages the whole history before cutting.
   **T3's consequence is closed:** the gap where 61 uploaded legacy objects could be neither listed nor read
   is gone, and `test/lib/upload-history.test.ts` now reads a backfilled legacy snapshot straight back. Its S3
   double also had to grow the `code` and `$metadata` the real v3 `NoSuchKey` carries - it used to pass only
   because the store refused a legacy read before it ever reached the client.
8. In the S3 store the bundled fallback is `options.fallbacks`, a name-keyed map built by
   `fallbacksFor()` in `src/lib/content.server.ts` from `BUNDLED`. It is consulted **only** on the
   `isNotFound` branch of `liveReadFile` (a real miss), never on a network failure or a wrong-shape
   body (`src/lib/dataStore.server.ts:484`). Because it is keyed by content name it is already
   prefix-agnostic. `src/lib/content.server.ts:214` throws
   `Content key "<name>" has no live copy to release.` when `requireReleasable` is asked about
   bundled content.
9. **The restore seam is wired end to end, and the draft guard sits in front of it.** `src/lib/editing/core/store.server.ts` (230 lines,
   since `d9e3413`) has `listHistoryVersions(limit = 5)` (asks `{ scope: "all" }`, so a legacy version is
   visible), `readSnapshot(scope, timestamp)`, `restoreWholeRecord(scope, timestamp)` and
   `restoreEntry(scope, timestamp, entryId, merge)`. Both write **draft only**, and both snapshot what is
   current before they write - which `test/lib/editor-restore.test.ts` proves as a recorded call order against a
   fake `DataStore`, not as a comment. `poems.server.ts` wires them
   (`listPoemEditorHistoryVersions`, `readPoemEditorSnapshotEntries`,
   `restorePoemEditorEntryFromSnapshot`) and `poems.ts` owns the poems rule
   (`restorePoemEntryFromSnapshot`, `poemItemId`). All seven keys now carry a restore affordance, and `T9` added
   `src/lib/editing/core/draftGuard.server.ts` and `DraftGuard.svelte` (`cb36507`): 14 draft-writing actions (7 saves,
   7 restores) compare the page's `draftVersion` against the draft the store holds and refuse with 409 unless the form
   posts `overwrite=true`. Two draft-writing action types are **not** compared - a `?/delete` (its button sits inside the
   save form as `formaction="?/delete"`, so it posts a `draftVersion` the delete action never reads) and a `?/release`
   (its own form, carrying no stamp at all; the only pre-write check is `requireReleasable`, which asks whether a live
   copy exists and never which copy the editor was looking at). Card `T11` closes both.
10. Resource shapes — per-entry resources have `upsert*` **and** `remove*` helpers you can reuse:
    poems, web-experience, `the-quintuplapus`, `the-souljuicer`. Whole-record resources (one editor
    value, no entry id): landing, layout, terms-of-service.
11. Repo size when you want scale, not reading (`git ls-files`, re-measured 2026-11-29 by `T17`): 126 source
    TS/Svelte/JS files in `src/` (54 of them `.svelte`); 74 tracked `test/**/*.test.ts` files, 23,940 lines across
    everything under `test/`; 284 tracked files / 72,916 lines. A full `npx vitest run` is **72 test files /
    1,119 tests, none failing** (serial run on 2026-11-29, 11.05s) - not the 69 files / 1,075 tests, all
    passing, `T10` measured here. `T17` measured 72 / 1,119 with 1 failing, and `T17` proved that failure was
    not its own product by stashing every `T17` change and re-running the file, which failed identically.
    `test/lib/upload-history-tiny.test.ts` pinned `Planned uploads (64):` and `…, 75 walked` against a local
    tree that had grown, and today's dry run reports `Local snapshots walked: 78 … Planned uploads (67):` plus
    `Dry run done. 0 would be uploaded, 67 already there, 11 refused (10 of them tiny scratch copies), 78
walked`. The tree moved on 2026-11-29 11:57 when `T15`'s live pull wrote three tiered snapshots into
    gitignored `src/data/history/` - `draft/poems/1793775110415.json` 30,193 B,
    `draft/web-experience/1790024094694.json` 53,666 B, `draft/terms-of-service/1790467200000.json` 676 B - so
    64 + 3 = 67 and 75 + 3 = 78, arithmetic rather than drift, and the local tree is 78 files (61 flat + 17
    tiered), not the 75 fact 5 still quotes. The two pins were re-pinned to 67 and 78, and the arithmetic went
    into that test file's own comments first: the question asked of the user was which side to move - the
    harness, or `scripts/s3/pull-content.mjs`' tier mapping - and the answer was "please proceed to the next
    step", which is why the harness moved and the script did not. A card may not decide that on its own, and
    `scripts/s3/pull-content.mjs` remains untouched, and `T18` confirmed the pins on 2026-11-29 against the very dry run
    that test execs: `Local snapshots walked: 78`, `Planned uploads (67)`, `… 11 refused (10 of them tiny scratch
copies), 78 walked` still match, so nothing moved on either side and the confirmation is a confirmation. One more thing that test does not do silently: the dry run it
    runs lists the bucket (`scripts/s3/upload-history.mjs:515`) and GETs objects it plans to skip (`:536`), so AGENTS's
    "the dry run prints counts only" means writes nothing, not touches nothing - worth knowing before a session
    calls a dry run a bucket-free act.
    Big files you must not fully read: `test/lib/dataStore.mirror.test.ts` (1,030), `src/lib/dataStore.server.ts` (821),
    `test/lib/typing-page.test.ts` (934), `scripts/s3/pull-content.mjs` (875),
    `test/lib/dataStore.s3.test.ts` (851), `test/lib/upload-history.test.ts` (605),
    `test/lib/pull-content.test.ts` (571), `scripts/s3/upload-history.mjs` (529),
    `test/lib/editor-restore.test.ts` (721), `docs/S3_JSON_DATA_STORE_PLAN.md` (~600). Editor
    `+page.svelte` files are 73-191 lines.
12. **Both copy directions exist now, and they do not share one history layout.** `scripts/s3/upload-history.mjs`
    (disk → bucket) and `scripts/s3/pull-content.mjs` (bucket → disk, `42158cf`, npm `pull:s3`) are both
    dry-run-by-default, write only with `--apply`, and take `--prefix=<root>` to override `CONTENT_S3_PREFIX`.
    The pull deliberately does **not** map the legacy tier 1:1: a bucket `history/legacy/<name>/<ts>.json`
    lands in the **flat** `src/data/history/<name>/<ts>.json`, because `fsDataStore` names its own legacy tier
    flat, so a 1:1 copy would park those snapshots behind a local content key called `legacy`. Two tests pin
    both halves (remap readable by `fsDataStore`, 1:1 not). Every `live` row warns that `src/data/live/` is
    git-tracked; `--overwrite` replaces an existing local file only when named, and is refused without
    `--apply`. Neither script has ever been run with `--apply`.

13. **A view files a baseline copy only when that copy is missing, and no view re-stamps a draft.** (rewritten
    2026-11-30 by card `T16`'s own run - the commit is named in the 2026-11-30 ledger entry, which fact 17 says is
    git-ignored; the sentence it retires is quoted in full below, and `test/lib/editor-view-baseline.test.ts` is what
    pins the new one - 6 tests, whole-record and entry-list keys.)
    Seven `load` bodies file a baseline, and `T16` step 1 names them all: `landing/edit/[...sid]/+page.server.ts:383`,
    `layout/edit/+page.server.ts:378`, `poems/edit/[...pid]/+page.server.ts:358`,
    `terms-of-service/edit/+page.server.ts:374`, `the-quintuplapus/edit/[...aid]/+page.server.ts:362`,
    `the-souljuicer/edit/[...aid]/+page.server.ts:356`, `web-experience/edit/[...wid]/+page.server.ts:382`. Each calls
    a `store.ensureBaselineSnapshot`, and `src/lib/editing/core/store.server.ts:74-77` routes it to
    `saveSnapshot(…, { copyIfMissing: true })` keyed to the draft record's **own** number: when a copy already sits
    under that number the load writes nothing at all, and in no case does the load touch the draft record. `timestamp` changes only on a
    write that changes the record - a save, a restore, a delete, a release.
    **The retired sentence, and where `T10`'s measurement went wrong.** Until 2026-11-30 this fact read "opening an
    editor page files a baseline snapshot **and re-stamps the draft**", resting on `T10`'s 2026-11-28 `--mode fsprobe`
    run (`scratch/t10-accepted.clickthrough.ts`; a scratch `.env.fsprobe.local` set `CONTENT_LIVE_SOURCE=fs`, and Vite
    loads a mode-named local file before `.env.local`, so a scratch file switches a dev run to the local store without
    touching the real env file) where the poems draft stamp moved from the seeded `1793775110415` to `1795888556651`
    with **no** `?/save` posted. That probe's own report names its writer for it: the only poems writes the run made
    were a restore-panel load and `303 ?restored=1795888556651&entry=1&scope=draft`. A restore re-stamps, on purpose
    (fact 9), and that is what the guard is for; a view does not. What the retired sentence was reaching for - "a save
    refused because the draft moved must assume the draft moves between two requests with nobody editing" - is the part
    `T16`'s Design 3 needed, and it measured both keys it claimed: `terms-of-service` (whole-record) and `poems`
    (entry-list), each opened twice through its own route load with no save, stamps `1790467200000` and
    `1793775110415` unchanged across both loads, payloads byte-identical, and no history copy filed either time
    because the copies at those two numbers already exist in fact 5's 17-file tiered inventory. The same sequence on a
    dev run (`scratch/t16-two-tab.clickthrough.ts`, `--mode fsprobe`, one cookie jar, tab A then tab B then tab A's
    save) answered `303 ?saved=1` for terms and `303 POST /poems/edit/1?/save` in the vite log - tab A **saves
    cleanly**, so `draftConflictMessage`'s "something else saved while this page was open" is accurate as written,
    `T16` step 5's message change is not needed on any key, and no message text changed. Editor reads are also not
    fallback-backed: with no draft record the poems editor page returns 500 from `src/lib/editing/core/store.server.ts:61`
    (`ENOENT ... src/data/draft/poems.json`, thrown at `+page.server.ts:357`) - `content.server.ts`'s `fallbacksFor()`
    covers published reads, not editor drafts. `scratch/t10-seed-local-drafts.ts` is the local seed such a run needs
    first: seven bundled payloads, verbatim, into `src/data/draft/`, draft scope only - never `src/data/live/`, which is
    git-visible and only a release writes.
14. **The editor's form inputs render empty in server HTML, so a fetch-only probe has to read the record, not the page.**
    In dev SSR the save form of `/terms-of-service/edit` renders `<input id="title" name="title" value="">` and an empty
    `<textarea id="bodyMarkdown" name="bodyMarkdown">`, with only `draftVersion` populated; the values are filled by
    hydration. A probe that posts "what the page carries" posts an empty form and gets the route's own 400 before the
    guard's 409 - measured on the terms key: `400 Please provide a title and body before saving.` on a save built to be
    stale. `scratch/t10-accepted.clickthrough.ts` works around it by posting values read out of the record on disk, and
    then the guard behaves: 409 with the guard sentence, `overwrite=true` carries the same save through to `?saved=1`, and
    a restore posted with the page's own stamp lands `303 ?restored=<ts>&scope=draft`. The asymmetry runs the other way
    too: a refused save carries the editor's text in `fail`'s `values` inside the page payload rather than in the rendered
    inputs, and a `?restored=` page renders **no** status text in server HTML while carrying `"Restore complete"` or
    `"Nothing restored"` in the payload. Only a browser sees any of it.
15. **`npm test` is the suite that passes; `npm run test:e2e` is `playwright test`, and its first spec landed
    with `T19`.** It used to
    supply only `webServer: { command: "npm run build && npm run preview", port: 4173 }` - no `testDir`, no
    `testMatch` - so Playwright searched from the repo root, loaded the vitest suites in `test/**/*.test.ts` as
    Playwright specs and died on them: "Vitest mocker was not initialized in this environment.
    vi.queueMock() is forbidden.", then "Error: No tests found" (measured with `npx playwright test --list` on
    2026-11-28, and measured again word-for-word on 2026-11-29 immediately before the config changed). Card
    `T17` gave it `testDir: "./test/e2e"` + `testMatch: "**/*.e2e.ts"`, and the same command now reports `Total:
0 tests in 0 files` with `Error: No tests found`, exiting 1 - because **the repo tracks no Playwright specs at
    all**. The "16 specs in `test/e2e/`" this fact used to quote was wrong in the direction of existence:
    `test/e2e/` is not a directory, `git ls-files` finds no `*.spec.ts` anywhere, and
    `find test src -name "*.spec.ts"` returns nothing. What got fixed is the runner's search, not a suite: the
    vitest-mocker failure is unreachable from a Playwright run, `package.json` had no separate `test:e2e` script,
    and the restore click-throughs T6/T7/T8 wrote about are still covered only by the jsdom/happy-dom suites
    (`test/lib/poems-restore-ui.test.ts`, `test/lib/editor-restore-rollout.test.ts`,
    `test/lib/editor-whole-record-restore.test.ts`), which do run. That last half-sentence is what `npm test`
    means now, because the scripts changed on 2026-11-30 on the user's words "i would like npm test to mean the
    green thing": `package.json` reads `test: "vitest run"`, `test:unit: "vitest run"`,
    `test:e2e: "playwright test"`, and both new commands were measured on this machine on the same tree - `npm test`
    exits 0 with 72 files / 1119 tests (and 73 files / 1125 tests from 2026-11-30, the arithmetic being `T16`'s new
    `test/lib/editor-view-baseline.test.ts` adding one file and six tests to those 1119), `npm run test:e2e` exits 1 on "Error: No tests found" (measured again the
    same way on 2026-11-30, and it is the exit code that made `npm test` look red while every unit suite was
    passing next to it). CI needed no edit for this: `.github/workflows/ci.yml` runs `npm run test:unit`, the same
    vitest invocation either way. Card `T19` was what put a file in that directory - see the landed-suite
    paragraph below.

    `testMatch` is `*.e2e.ts` rather than `*.spec.ts` because `vitest.config.ts` includes
    `test/**{test,spec}.{js,ts}` and would collect a `.spec.ts` sitting in `test/e2e/` into the vitest run as
    well, in a happy-dom environment where Playwright's `page` fixtures do not exist. The dev run won the
    webServer question - the user's words: "i guess we can just do npm run dev unless there is a compeling resaon
    otherwise" - and `npm run build && npm run preview` was a server this laptop cannot start anyway (AGENTS bans
    `npm run build`: `adapter-vercel` uses symlinks, Windows without Developer Mode dies with `EPERM`), so the
    config now waits on `npm run dev` at `http://localhost:5173` and names the same string in
    `use: { baseURL: ... }`. Measured in three throwaway Playwright runs under `scratch/` (gitignored, not part of
    the suite, Playwright 1.64.1 against SvelteKit 2.5.1): Playwright starts the dev server and a `request`
    fixture gets 200 for `/` and for `/the-souljuicer`; a run with `webServer.url` set but **no** `use.baseURL`
    fails with "TypeError: apiRequestContext.get: Invalid URL", so `baseURL` is required rather than decoration;
    and a run naming `port: 5173` instead of `url` also passed (1 passed, 5.1s), so the dev server's IPv6-only
    bind - `netstat` reports `TCP [::1]:5173 LISTENING` and `curl -4 http://127.0.0.1:5173/` answers 000 - does
    not break Playwright's wait even though it breaks plain IPv4 curl.

    The browser gap that paragraph described is closed, at the user's authorization - "I am authorizing the chromium
    playwright install", 2026-11-29 - and the install is measured, not reported secondhand.
    `npx playwright install chromium` downloaded 118.1 MiB and put `chromium-1248` and
    `chromium_headless_shell-1248` (Chrome Headless Shell 156.0.8078.4) into
    `C:\Users\chris\AppData\Local\ms-playwright\`, joining the 1194 / 1208 / 1243 builds other Playwright versions
    had left behind. A throwaway `page` fixture spec under `scratch/` (gitignored, never committed) then measured
    the whole chain working: Playwright started this config's `webServer`, chromium 1248 drove it,
    `page.goto("/the-souljuicer")` returned 200, `page.locator("h1")` was visible, 1 passed in 11.9s, and the dev
    server was shut down with nothing left listening on :5173 afterwards. That 118.1 MiB is a browser download and
    not an npm dependency, which is why AGENTS.md's dependency rule covers neither and why a user's words were
    needed rather than a card's assumption. It lives only in this laptop's browser cache, so nothing in git carries
    it: a CI card that wants a browser run installs its own browsers on its own terms. An editor click-through
    has to mint
    an `editor_session` cookie through `/_editor/unlock` before an editor affordance appears, because a dev run
    with no unlocked cookie logs `Edit link hidden: no-session. The editor is enabled and configured, but this
request carries no unlocked editor_session cookie. Visit /_editor/unlock and post the edit key to mint one`.

    **What `T19` landed, measured 2026-12-05** (the "no Playwright spec is tracked anywhere on this branch"
    sentence this fact used to carry is retired by this paragraph). `test/e2e/editor-gate.e2e.ts` is the first
    tracked spec, three tests, named as a chain: `locked: a visitor with no session cookie renders no editor
affordance`, `rejected: a wrong edit key mints no session`, `unlocked: the key the server accepts mints
the session, and the Edit link appears`. `npm run test:e2e` exits 0 here - **3 passed (12.0s)** on the
    first green run and **3 passed (11.0s)** before it, each test green alone as well
    (`-g "rejected"` 9.5s, `-g "unlocked"` 7.3s, `-g "locked"` 7.3s - note `-g "locked"` matches two test
    titles because "Unlocked" contains "locked"), `webServer` restarting the dev server each run. The run does
    **not touch the bucket**: `playwright.config.ts` forces local-disk mode through `webServer.env`
    (`CONTENT_LIVE_SOURCE: ""`, which `src/env.ts`'s schema trims to unset) and blanks `AWS_ACCESS_KEY_ID`,
    `AWS_ACCESS_SECRET` and `AWS_BUCKET`, keeping `CONTENT_S3_PREFIX` - confirmed with the read-only probe
    before and after: `dev-data/` at **20 objects / 442.4 kB** both times. Two probe measurements shaped the
    config: `ENABLE_CONTENT_EDITOR=false npm run dev` logged `Edit link hidden: flag-off`, so the parent
    process's env wins over `.env.local` for `$app/env/private` reads; and with `CONTENT_LIVE_SOURCE=""` and
    the AWS names blanked, `/` and `/terms-of-service` both served 200 with no credentials, which is local-disk
    mode confirmed rather than assumed. The spec's accepted key is the throwaway `T19` invented
    (`t19-e2e-throwaway-key-7c4f29ab`, decided 2026-11-30 on the user's words "ok use a throwaway"): a test
    value written down in the open in the CI job's `env:` block and mirrored in this laptop's gitignored
    `.env.local` (the previous local value is backed up in `scratch/t19-env.local.bak`, gitignored), public by
    design, and the deployment's own edit key lives in the deployment's environment settings, which nothing in
    this repo reads or copies. One browser-only datum the unit suites cannot see: on the 303 response
    `response.headers()["set-cookie"]` came back **empty** for the redirected navigation, so the spec asserts
    the cookie's attributes (`path=/`, `httpOnly`, `SameSite=Lax`, and **no** `secure` - the DEV branch of
    `isSecureRequestDefault()`) through `page.context().cookies()`, the browser's own record of what it
    stored. CI now has a third job, `e2e` / `Playwright end-to-end (Linux)`, `needs: quality`, ubuntu-latest,
    `npx playwright install --with-deps chromium` then `npm run test:e2e`, on every push to this branch and
    every PR to `master` like the other two jobs; it had not run at push time, and `gh` is still absent, so its
    first CI result is a re-measurement, not a quote. `npm test` still measures **73 files / 1125 tests** with
    the new spec uncollected - the `.e2e.ts` suffix doing exactly the job the `testMatch` comment claims.

16. **`npm run lint` is clean, and it finally does lint `.svelte`.** `eslint.config.js` ignores `scratch/` (added
    by `T10`) and `**/*.clickthrough.ts`, and since card `T17` it carries `eslint-plugin-svelte` 3.24.1: the
    plugin's `flat/recommended` is appended _after_ the JS/TS blocks so its parser wins for `.svelte`, its
    `flat/prettier` after that so every formatting rule Prettier disagrees with is switched off rather than argued
    with, and `<script lang="ts">` gets `tseslint.parser` with `extraFileExtensions: [".svelte"]`. Before `T17` the
    config had no rule set matching `.svelte` files at all, so all 54 tracked components were silently unlinted and
    `eslint .` reported nothing for them. The first run of the new setup measured **88 problems in 29 files**, and
    `T17` accounted for every one of them: **13 fixed in source** (3 `svelte/no-useless-mustaches`, 7
    `@typescript-eslint/no-unused-vars` - an unused `HeadlinesKeys` type alias in `_modules/Header.svelte`, unused
    parameters on `Fullscreen/index.svelte`'s default prop values, dead destructures of required-but-unread props
    in `Article/Shell.svelte`, `editing/core/EditorShell.svelte` and `form/ImageUploadSection.svelte` - and 3
    `@typescript-eslint/no-explicit-any` in `BuildConfirm.svelte` and `Fullscreen/index.svelte`); **2 kept with an
    in-source `eslint-disable` that names why** (`Article/Shell.svelte`'s `isAbsolute` and `Fullscreen/index.svelte`'
    `imageHeight`: both are values a handler writes and nothing reads, and deleting a write is the component's call
    to make, not a lint card's); **5 held down to warnings** by file-scoped carve-outs - two
    `svelte/valid-prop-names-in-kit-pages` sites in `src/routes/+layout.svelte` (`headerHeight`/`footerHeight` are
    `$bindable()` filled by `bind:` on `<Header>`/`<Footer>` and carried to pages through layout context, which is
    not what the rule thinks they are), the deprecated `<window onresize=...>` at `Article/Shell.svelte:54`, the
    children snippet at `editing/HistoryDialog.svelte:172` (the file card `T12` owns), and `logo: any` at
    `_modules/Header.svelte:11`, whose real type lives in `src/routes/+layout.server.ts:26` - **all five were fixed
    in source on 2026-11-30, the four carve-outs are gone from `eslint.config.js`, and what each one took is the
    paragraph that starts "What the five held warnings took" below**; and **68 switched
    off** as three repo-scale rules whose every site needs a source rewrite this card map refuses -
    `svelte/no-navigation-without-resolve` 51 sites in 25 files (including `src/lib/history.ts:26`, which is a
    `.ts` file the rule reached), `svelte/require-each-key` 10 sites (6 of them the editor entry lists),
    `svelte/prefer-writable-derived` 7 sites (including the `isDirty` seam of `editing/core/EditorShell.svelte` that
    `T16` names as finished work). Each carries a measured comment in `eslint.config.js`, and AGENTS quotes them so
    a later card can pick the debt up rather than rediscover it. As of 2026-11-30 `npx eslint .` reports **0 errors
    / 0 warnings**, `npx prettier --check .` is clean (it was clean before `T17` too, and on the same tree),
    `npx svelte-check --tsconfig ./tsconfig.json` reports 0 errors / 0 warnings and needs up to ~3 minutes cold
    (~747ms warm), and both encoding checks pass - fact 18 records what did it.

    **What the five held warnings took** (2026-11-30, the user's words: "and i think the held lint warnings should
    be fixed"). `src/routes/+layout.svelte`: `headerHeight` and `footerHeight` are `$state` locals written by
    `bind:clientHeight` on `<Header>`/`<Footer>` and handed to pages through the `contextHeightKey` context, which
    is what they always were - taking them out of `interface Props` is what satisfies
    `svelte/valid-prop-names-in-kit-pages`, and no binding changed. `Article/Shell.svelte`:
    `<window onresize=...>` became `<svelte:window onresize=...>`, same handler, same component. There the v5
    spelling is legal markup; the `//`-style explanation lives in the component's `<script>`, because Svelte does
    not let a JS comment sit in its markup. `editing/HistoryDialog.svelte`: the `{#snippet children()}` wrapper
    around the restore dialog's body is gone - `UnsavedChangesDialog`'s own `children?: Snippet` renders the same
    nodes either way - which is what `svelte/no-useless-children-snippet` had been asking for; 34 substantive
    lines, 236 with the re-indent Prettier had to do afterwards, verified with `git diff -w`.
    `_modules/Header.svelte` needed a type, not a rewrite: `src/routes/+layout.server.ts` declared its own
    `LayoutFile` with `attributes.image: string`, while `src/lib/editing/resources/layout/layout.ts`'s
    `layoutFileC` and the served JSON both hold the media envelope `safeImageString` consumes - measured against
    the tracked `src/data/live/layout.json`, whose `data.data[0].attributes.image` is
    `{data:{id,attributes:{name,alternativeText,caption,width,height,formats:{thumbnail:{…}},url,…}}}`. Typing
    that load's `image` as `StrapiImageData` (`#lib/typing/art.ts:41`, the type `#lib/image.ts:4`'s
    `safeImageString` wants) let
    `logo: any` become `logo: StrapiImageData` and `@typescript-eslint/no-explicit-any` stay on repo-wide. One trap
    for anyone who types a route load: `svelte-check` reads the generated copies in
    `.svelte-kit/types/src/routes/proxy+*.ts`, and only `npm run dev`, `npm run build` or `npx svelte-kit sync`
    rewrites them - a stale copy made this correct change look like a type error in `+layout.svelte` until
    `npx svelte-kit sync` ran. After the five fixes: `npx eslint .` 0 / 0, prettier clean, svelte-check 0 / 0, and
    the full suite 72 files / 1119 tests, twice, run alone. One earlier full-suite run reported 1 failed test of
    1119 and was never reproduced - the only difference between it and the two clean runs is that it started beside
    a concurrent `svelte-check`, so run the suite alone, not in parallel with a typecheck.

    A targeted run has a trap of its own worth knowing before a card map quotes a number from one: vitest 5.1.0
    treats its positional arguments as substring filters over the include pattern, not as a list of files. Naming
    ten existing paths on 2026-11-30 collected **8 files / 183 tests** - two of the ten names matched nothing extra
    and the arithmetic is vitest's, not the shell's - while naming thirteen existing paths collected thirteen. A
    command that names a file no longer in the tree reports "no files matched" quietly rather than failing, so a
    card map quoting "N files / M tests" for a targeted set is only as accurate as the file list it was handed.

    **The one command that carries the suite's gates, named by `T20` on 2026-11-30.** `npm test` - the
    `package.json` line `test: "vitest run"`, the same string as `test:unit` and the same command CI's `Unit tests`
    step runs - is the single vitest command a card may quote for the whole suite: **73 files / 1125 tests / 0
    failed**, measured three times running on the post-`T20` tree at 22.47s, 19.54s and 19.52s, and green the same way
    at `npx vitest run --maxWorkers=4` - the 4-vCPU CI shape - three times at 22.64s, 22.41s and 22.40s. What this
    fact deliberately does **not** have is the prohibition a card quoted it with: `T20`'s own file quotes AGENTS as
    saying the tiny gate "must not be run in one vitest invocation", and `git log -S "one vitest invocation" --
AGENTS.md` answers that the only commit ever to write that string into this file is `35a1bfc`, the commit that
    authored the card quoting it. AGENTS.md never held the sentence; the tiny gate runs inside `npm test` today
    because the include pattern collects `test/lib/upload-history-tiny.test.ts`; and `T20`'s Design 6 therefore
    retired a prohibition this file never wrote - recorded here so no later session goes looking for it.
    Re-measure the list with `ls`/`find` before re-running a card's own targeted command, and quote what vitest
    collected rather than how many paths you typed.

17. **What a git-only reader cannot see about the bucket runs** (written by `T18`, 2026-11-29, on `T18`'s own commit -
    the newest commit on this branch as of this writing, and the only durable record of what `T18` measured).
    (a) Commit `547c34f` ("chore(s3): the released copies in the bucket are on local disk and in git") carries,
    verbatim, the parenthetical `(card T15 step A, committed separately with the backfill run)`. **Nothing was committed
    separately with the backfill run.** `T15`'s run window is `73aa8bf` (the `T13` probe), `7d6a79f` (the `T14` gate),
    `547c34f` and `66d51b6` - and `66d51b6`'s own message says "No bucket step was run by this session", because it ran
    before them. `git log --all --oneline -i --grep=backfill` names only older `T13`-era work: `1923d8e` the dry-run
    script, `bd30a7d` the store learning the legacy tier, `fe0ad1f` fact 5's dry-run note. `git show --name-only
547c34f` shows exactly 7 `src/data/live/*.json` files and nothing else. The applied backfill - the 60
    `data/history/legacy/…` objects fact 4 now measures - left no git-visible trace at all, and neither did the local
    tree it copied from: `git log --all --oneline -- src/data/history` ends at `4a542dc unstage history`, so the 61 flat
    copies and 17 tiered copies have been gitignored ever since they were deliberately unstaged. A later agent reading
    git alone is told to look for a commit that is not there, and is told the local tree is evidence when it never was.
    **This card does not fix `547c34f`: pushed history on a branch like this is not rewritten from a card.** Trust the
    probe over the commit message.
    (b) The run ledgers AGENTS.md tells you to read - `docs/handoffs/PROGRESS.md` and `docs/handoffs/AUTHORIZATIONS.md`
    - are **gitignored** (`.gitignore:10` is `/docs`, and it predates this branch;
      `git check-ignore -v docs/handoffs/PROGRESS.md` proves it), and `git log --all -- docs/handoffs` returns empty:
      they have never been tracked on any branch. The user decided on 2026-11-29 they stay ignored ("it should be
      ignored if that is the current convention"), so un-ignoring them needs its own quoted authorization. **The
      consequence is the fact: git history on this branch is the only durable record the bucket runs have, and one of
      those messages is false in exactly the way (a) describes.** Any session that quotes a bucket number out of a
      commit message instead of out of `scripts/s3/s3-inventory.mjs` is repeating `T15`'s mistake.
      (c) The other half of the same question, executed 2026-11-30 after being measured on the user's concern
      ("i see we are tracking .pi hidden directory in git, i feel like we should not be doing that", and on 2026-11-30
      "gitignore the .pi file and prompt cards and remove the directory from remote"). What was tracked, and what is
      tracked now, measured: `git ls-files .pi` used to return **21 files** - the 20 card files
      `.pi/prompts/ca-t0.md`…`ca-t19.md` plus `.pi/settings.json`, which held nothing but agent compaction budgets
      (`enabled: true`, `reserveTokens: 35000`, `keepRecentTokens: 10000`) - all of them added in the one commit
      `66d1a7a` that wrote this file. `git rm -r --cached .pi` took all 21 out of the index and `.gitignore` now has the
      `**pi/` entry that did not exist before, so nothing a session produces under `.pi` can sneak back in: nothing a
      session produces as a by-product - transcript, plan draft, scratch script - has ever been tracked either. The
      files themselves are still on disk under `.pi/prompts/` and still read as `/ca-t5`-style prompts here, and
      history was **not** rewritten, so the card bodies remain readable in `66d1a7a` and later commits. Nothing
      sensitive was found in `.pi` in the 2026-11-30 measurement, which is why leaving history alone is safe.
      **The consequence is the fact, and it is the opposite of (b):** a fresh clone of this branch now has no card
      files and no `/ca-t*` commands at all, and `git ls-files .pi` returns 0 - so AGENTS.md (this file, tracked) is
      the only durable map of the card order, and the card bodies exist only on the laptop that wrote them. A session
      that needs a card it cannot find reads this file's card map and asks the user, because the ledger in
      `docs/handoffs/` is ignored too (that half is (b)).

      (d) What a reader who only has the remote can see, measured 2026-11-30 after the user authorized the push
      ("yes push"): `5bd6c5e..80443aa` then `80443aa..35a1bfc`, both to `feature/s3-json-data-store` on
      `https://github.com/ChrisAntreasian/ca2022Site.git`. This sub-point exists because the numbers the
      2026-11-30 session carried in its own context - from a handoff chain it never re-ran - describe nothing that
      exists in this repository, and a card that quotes them instead of measuring would repeat a mistake this file
      keeps making against itself:
      - **The remote and this working tree are identical right now.** `git status -sb` prints no ahead/behind marker,
        `git rev-list --left-right --count HEAD...origin/feature/s3-json-data-store` answers **0 0**, and
        `git diff --stat HEAD origin/feature/s3-json-data-store` prints nothing at all. Both sides track **266**
        files (`git ls-files | wc -l`, `git ls-tree -r HEAD --name-only | wc -l`, same number on the remote's tip),
        **15** of them under `src/data/`: eight flat `src/data/*.json` - the seven a card edits plus `about.json` -
        and seven `src/data/live/*.json`. Push history is readable in the remote-tracking ref's own log:
        `git reflog show --date=iso origin/feature/s3-json-data-store` lists `bb5fc79` at 2026-11-29 22:54:10,
        `91c6d2b` at 2026-11-30 00:58:49, `5bd6c5e` at 09:59:15, `80443aa` at 13:14:17 and `35a1bfc` at 13:23:40,
        every entry marked `update by push`.
      - **There is no `main` branch on this remote.** `git ls-remote origin` lists 19 `refs/heads/*` plus `HEAD`, and
        `HEAD` matches `refs/heads/master`: `d7782f6`, "fix some bugs", 2026-11-04. `git rev-parse origin/main`
        answers "unknown revision or path not in the working tree", so a sentence that reads like a HEAD-vs-`main`
        divergence names no ref at all. `origin/master`'s tree is **199** files, **8** under `src/data/`, and
        `git rev-list --left-right --count origin/master...HEAD` answers **0 57** - this branch is 57 commits ahead
        of the remote's default branch and holds nothing that branch lacks. The other 18 remote branches carry
        between 0 and 8 `src/data/` files each.
      - **No remote ref holds one copy under `src/data/history/` or `src/data/draft/`.** Run
        `git ls-tree -r <ref> --name-only` over all 19 branches and count those two prefixes: every answer is 0.
        `923df83` ("Add owner-only content editing foundation", 2026-07-29) is the only commit that ever added
        `src/data/history/<name>/<timestamp>.json` files - seven flat snapshots - and `4a542dc` ("unstage history",
        2026-08-06, an ancestor of HEAD) deleted all seven, `7 files changed, 4404 deletions(-)`. So fact 5's tiered
        tree - 17 tiered history copies, 61 flat, 16 tiered draft, 1 tiered live - and everything `T9`, `T10`, `T16`
        and `T19` filed are local work in git-ignored form that git sees only if a card tracks it deliberately. Fact
        5's own check needs re-running rather than quoting too: `git ls-files -i -c -u -- src/data` answers 0 today
        but errors on this machine's git 2.47.1 unless `--exclude-standard` is added, without which it says
        "fatal: ls-files --ignored needs some exclude pattern".
      - **Four claims that session carried cannot be reproduced here, and no card should repeat them.** `77ed6d0`
        (called a `github-actions` CI fix), `e902c44` and `d0e826c` (called `Codex` authorships, the second "repair
        the tiered history store and seed its keys") return "fatal: Not a valid object name" to `git log` and "no" to
        `git cat-file -e`; no local or remote ref contains them, and the reflog above never shows them as a value the
        branch's remote-tracking ref ever held. The numbers that travelled with them - "121 files tracked by
        `origin/feature/s3-json-data-store`, tiered copies and `src/data/draft/` included", "`origin/main` is 1935
        ahead", "174 ahead / 1938 ahead of master's 199-file tree", "7328 files on `origin/main`", "`src/data/live/`
        is 32 on main and 12 here", and a `git status -sb` reading of "ahead 11, behind 3" - match nothing here, and
        repo-wide `grep -rn --exclude-dir=.git` finds those strings in no tracked file and no ignored file of this
        working tree. The only place they appeared was a `scratch/` handoff draft the same session had just written
        and had not yet appended to the ledger, and it was corrected by this measurement before it could be read as
        history. That is what fact 15's rule means in practice.

18. **The seven legacy mojibake snapshots were repaired, not deleted** (2026-11-30; the user's words: "the
    mojibake hit legacy history files are throwaway scratch, we won't lose anything"). Seven gitignored files in
    `src/data/history/poems/` - timestamps `1790009914000`, `1790024392671`, `1790024422004`, `1790024456406`,
    `1790024466627`, `1790024499465`, `1790024522451` - each held one pattern from `scripts/check-mojibake.mjs`
    (its `PATTERNS[0]`, the triple U+00E2 U+20AC U+2122): the UTF-8 bytes of U+2019 read as Windows-1252 and
    written back as UTF-8. Replacing that triple with the single character it decodes to is the exact inverse, so
    a throwaway `scratch/` script (gitignored, never committed) did it: 564 hits across the seven files - 81 in
    five of them, 80 and 79 in the two oldest versions - every file still parses as JSON with keys `name`,
    `timestamp`, `data`, every file's re-mojibake round trip reports clean afterwards, and each shrank 474-486
    bytes (`1790024522451.json`: 30,871 → 30,397). `npm run check:encoding:all` and `npm run check:encoding` both
    pass now, so the repo's encoding gate no longer has to be told which noise to expect. Deleting the files was
    considered and refused for one measured reason: `test/lib/upload-history-tiny.test.ts:285` pins the dry-run
    closing line string `"(10 of them tiny scratch copies), 78 walked"` - the walked count is test-pinned evidence,
    and the number a gate reports is part of what a card is allowed to claim. Nothing here touched the bucket: the
    upload dry run against `data/` still closes with `0 would be uploaded, 67 already there, 11 refused (10 of them
tiny scratch copies), 78 walked`, which also measures what the script decides on - existence, not byte
    equality - so the repaired local copies and the 60 `data/history/legacy/…` objects are byte-different now, and
    making the bucket agree would need `--apply`, which no session here has run. The seven's local-only standing is
    git-visible already: `2ca29da` (2026-11-05) restored `scripts/check-mojibake.mjs` in a message that records
    `check:encoding:all` exiting 1 while "flagging exactly 7 doubly-corrupted snapshots under
    `src/data/history/poems/`", and that they "can never reach a deploy or fail CI" - which is the same conclusion
    this fact reaches from `git check-ignore`, and the reason `T18`'s gate line could quote 7 hits as expected.

19. **What a local `npm run build` needs is a Windows privilege, not a repo change** (measured 2026-11-30, on the
    user's question "what would be needed to fix npm run build locally"). The build part is fine: `vite build`
    reaches `Copying assets…` / `Generating serverless function…` and only then fails inside the adapter -
    `Error: EPERM: operation not permitted, symlink '![-]\catchall.func' -> …\.vercel\output\functions\index.func`
    at `node_modules/@sveltejs/adapter-vercel/index.js:316` (adapter-vercel 7.0.2), which is how that adapter maps
    every dynamic route onto one catchall function. Why this machine says no, measured four ways: `whoami /priv`
    lists no `SeCreateSymbolicLinkPrivilege`; `whoami /priv` names the integrity level as Medium Mandatory Level;
    `BUILTIN\Administrators` is present but marked "Group used for deny only", and
    `IsInRole(Administrator)` reports False - an admin account, not an elevated shell; and the registry key
    `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock` returns no value, which is Developer Mode
    switched off. `fs.symlinkSync` answers `EPERM` in this shell while `fs.linkSync` answers OK in the same
    directory - hardlinks work, symlinks are the blocked thing. Reading the adapter's own `process.env` usage found
    no escape hatch: only `VERCEL_SKEW_PROTECTION_ENABLED` and `VERCEL_DEPLOYMENT_ID`, neither of which turns the
    symlinks off. Three ways out, all outside this repo and all needing something an agent here cannot grant: an
    elevated (UAC-accepted) shell, which is where Windows puts the privilege - **not run here, so not measured**;
    Developer Mode, which needs admin consent and usually a reboot; or Linux, and this laptop has Docker CLI 28.0.4
    and a `docker-desktop` WSL distro but no running Linux engine (`docker info` dies on a missing
    `//./pipe/dockerDesktopLinuxEngine`, `docker images` the same), so that path waits on the user starting
    Docker Desktop. **A CI card for the build is not needed, because the CI already has it:**
    `.github/workflows/ci.yml` carries a second job, `Production build (Linux)`, running `npm run build` on
    `ubuntu-latest` - the workflow's own first commit `94d1733` ("gate every push with CI") wrote that job and its
    "separate job rather than a step in `quality` … unprivileged Windows refuses it (EPERM)" comment in one go,
    measured with `git log --oneline -S "fs.symlinkSync" -- .github/workflows/ci.yml`, and `2ca29da` later added
    the encoding-check step above it. `ubuntu-latest` is the image Vercel itself builds on. What CI does not have
    is a browser run, and `gh` is not installed on this laptop (`gh: command not found`), so whether a pushed
    branch's CI is green is not readable from here - `git status -sb` and `git log origin/…` measure the push
    (fact 17), not the run.

20. **A green suite is an ordering claim, and `git status` cannot see damage to `src/data/draft/` or
    `src/data/history/`** (measured 2026-11-30 in `T16`'s session, which broke the local data tree with its own cleanup
    loops and then repaired it - recorded here so no later session has to rediscover either half; `T16`'s run commit is
    named in that date's ledger entry, and fact 17 explains why a git-only reader cannot see the ledger at all).

    **The suite number a card may quote.** `npx vitest run` run alone with no filters: **73 files / 1125 tests /
    0 failed / 11.05s** (2026-11-30). Before and after that run every file under `src/data/` was byte-identical - 100
    files, 0 added, 0 deleted, 0 changed, the 85 draft+history files verified byte-identical against a `sha256` backup
    taken immediately before the failing-combo probes that could have written into the tree,
    `find src/data/history -name '*.json' | wc -l` still 78 - so **a passing run does not write into the local
    data tree at all**, and a card that must count filed copies can trust fact 5's inventory while the suite is green.

    **A targeted run is an order, not a list of files.** `vitest.config.ts` ran `isolate: false` on the default
    `forks` pool - the paragraph said "a thread pool", and the `--pool=threads` probe `T20` ran is what caught that:
    under `isolate: false` several files shared one worker's module graph - and a run named by file list fails differently depending on
    which order those files land in. Five attempts at named file sets on 2026-11-30 put the failures on a different file
    each time (3, 35 and 39 depending on the set), and a control run that dropped `T16`'s new file from the same command
    failed identically, which is what proved the new file innocent. Quote suite totals from `npm test`; treat a targeted
    number as a measurement of one ordering. **The ordering claim in this paragraph is retired for the
    `dataStore.mirror` / `dataStore.s3` pair by `T20`'s config change below:** under `isolate: true` the pair stopped
    being order-dependent, the five files fact 21 names stopped being red, and the counts quoted above stopped being
    reproducible.

    **What that paragraph used to claim as the mechanism is retired, and `T20` is the card that has to finish the
    thought.** This fact used to read that a `vi.mock`/`vi.doMock` registered at one file's module scope "outlives that
    file" and reaches the next one, and that `editor-view-baseline.test.ts`'s re-mock-then-unmock pattern is "the
    convention every other mocking file in this repo follows and the reason `isolate: false` is safe at all". Two
    probes on 2026-11-30 say otherwise. A temporary `test/zz-t20-probe.test.ts` - written, run and deleted by the same
    session, never committed - asked what a neighbour actually receives, in five positions: probe alone, probe after
    `test/lib/dataStore.mirror.test.ts`, probe before it, probe after `test/lib/dataStore.s3.test.ts`, and probe after
    both dataStore files in one worker. In every position `#lib/s3` arrived **unmocked** (`vi.isMockFunction(initS3)`
    answers false against the real `src/lib/s3.ts`), `$app/env/private` arrived with the same **14** real export keys
    (`AWS_ACCESS_KEY_ID`, `AWS_ACCESS_SECRET`, `AWS_BUCKET`, `AWS_REGION`, `CONTENT_LIVE_SOURCE`, `CONTENT_LOCAL_MIRROR`,
    `CONTENT_S3_PREFIX`, `EDITOR_EDIT_KEY`, `EDITOR_SESSION_SECRET`, `ENABLE_CONTENT_EDITOR` and the four `VITE_…`
    names), and `process.cwd()` had been restored to the repository root. What does break is the pair's **own**
    fixtures: with `--no-file-parallelism` those two files fail **3 of 64** in one attempt and **32 of 64** in another, 32
    again under `--pool=forks` and 3 in an earlier attempt under that flag, so neither pool exempts it and neither count
    is stable; the 32-failure run lands on `dataStore.s3.test.ts`'s own `key layout`, `prefix isolation`, `readFile`,
    `release` and `seedFromBundledData` suites with messages like "expected 2000 to be 400" and "expected [] to deeply
    equal [data/draft/landing.json, data/live/landing.json]", and the 3-failure run lands on
    `test/lib/dataStore.mirror.test.ts`'s `CONTENT_LOCAL_MIRROR` suites. Run in the default separate-worker mode the
    same pair is green: 2 files / 64 tests / 0 failed / 1.36s. The two files that break themselves are the pair's own
    module-scope state - `test/lib/dataStore.s3.test.ts` mocks only `#lib/s3`, at `:167`, through an **`async`**
    factory, and its `let harness = makeFakeS3({})` at `:134` is re-assigned by `makeStore` at `:184-190`, while the
    `readFile` suite's bundled fallback reads `./src/data/...` relative to the process cwd.

    **Mock hygiene counts, measured 2026-11-30, replace the convention claim.** **28** test files call
    `vi.mock`/`vi.doMock` at module scope, **26** call `vi.resetModules()`, and **13 mock modules and never call
    `vi.resetModules()`** - `analytics`, `analytics-simple`, `api`, `build`, `dataStore`, `dataStore.mirror`,
    `dataStore.s3`, `editor-restore-rollout`, `editor-whole-record-restore`, `file`, `Gallary/Gallery`, `pull-content`,
    `upload-history`. `editor-view-baseline.test.ts` is therefore the **only** file that re-registers its mocks in
    `beforeEach` (`vi.doMock` at `:335`) and unmocks in `afterEach` (`vi.doUnmock` at `:351`), and
    `vitest.config.ts:29-30` states the convention the counts do not find. Three files mock `"$app/env/private"` at
    module scope - `content-outage`, `content-tiers`, `dataStore.mirror:49` - and no file anywhere mocks it through a
    computed specifier: `grep -rn 'PRIVATE_ENV_PATH' test/ src/env.ts` answers 0 hits and `grep -rn '$$env' src test`
    answers 0 hits, which retires the "two spellings of one specifier" story a card carried on 2026-11-30 and is the
    reason `T20`'s own facts were rewritten the day it was authored.

    **Mock hygiene after `T20`: the 13-file list stands, and the card converted none of it.** Re-measured 2026-11-30
    with a script that walks every `test/**/*.test.ts` and prints each file's `vi.mock` / `vi.doMock` /
    `vi.doUnmock` specifiers with their line numbers, module-scope or hook-scope, and whether the file `chdir`s: 39
    files mock something, 20 use `vi.doMock`, **26** call `vi.resetModules()`, and the same **13** mock a module and
    never call `vi.resetModules()` - `analytics-simple`, `analytics`, `api`, `build`, `dataStore.mirror`,
    `dataStore.s3`, `dataStore`, `editor-restore-rollout`, `editor-whole-record-restore`, `file`, `Gallary/Gallery`,
    `pull-content`, `upload-history`. Two of the 13 sit inside the mechanism: `test/lib/dataStore.s3.test.ts:168`
    mocks `#lib/s3` at module scope through an `async` factory, and `test/lib/dataStore.mirror.test.ts:50,70` mocks
    `$app/env/private` and `#lib/s3` the same way while its `:146` `chdir`s to a sandbox and its `:150` restores.
    What isolation bought is what converting those 13 would have bought, without the rewrite: the harshest shape the
    suite can be given - `npx vitest run --no-file-parallelism`, all 73 files in one worker - is green at **73 /
    1125 / 0 failed**. Design 4's "convert the 13" therefore gets the honest number instead of a claim: **0 of 13
    converted**, and the proof of that is the green single-worker run, not taste.

    **What `T20` ran, and which route it took (2026-11-30, one commit, pushed).** The card took Design 1's route
    **(a) config isolation**, and the measurement collapsed the choice between the card's two routes before it could
    be argued: route (b) needs `fsDataStore` to have an isolation lever that is not `process.chdir`, and
    `fsDataStore` lives at `src/lib/dataStore.server.ts`, which this card may not touch. Route (a) is what the
    numbers support - the hazard is a shared-worker artifact, not app code. `vitest.config.ts` now reads
    `isolate: true` where it read `isolate: false`, and the whole of the change is that flag plus its rewritten
    comment, one new helper file, and three guarded call sites. No test, assertion, timeout, retry, dependency or
    `src/**` line moved.

    **Before and after, the same three commands, three attempts each.** `npx vitest run
test/lib/dataStore.mirror.test.ts test/lib/dataStore.s3.test.ts` (default runner, files in separate workers):
    **2 files / 64 tests green** three times, before and after - after, at 1.61s, 1.41s and 1.39s. The same pair with
    `--no-file-parallelism`: before, **32 / 3 / 32 failed of 64**, the 32-failure attempts landing on
    `dataStore.s3.test.ts`'s own `key layout`, `saved versions`, `baseline snapshots`, `release` and
    `seedFromBundledData` suites (messages like "expected 2000 to be 400" and "expected [] to deeply equal
    [data/draft/landing.json, data/live/landing.json]") and the 3-failure attempt landing on
    `test/lib/dataStore.mirror.test.ts`'s `CONTENT_LOCAL_MIRROR` suites (`wraps the S3 store in the mirror so a save
reaches both`, `answers a read from the bucket while a stale local draft stays unread`, `gives a bucket-only store
when CONTENT_LOCAL_MIRROR is false`); after, **64 of 64 green three times running**. The same pair under
    `--no-file-parallelism --pool=forks`: before **3 / 32 / 3 failed of 64**, after **64 / 64 three times**. Then the
    shapes fact 21 measured red and this card cleared: `npx vitest run --maxWorkers=4` **49 failed of 1125 red -> 73 /
    1125 green three times** (22.64s, 22.41s, 22.40s), `npx vitest run --pool=forks --maxWorkers=4` **73 / 1125 at
    22.24s**, `npx vitest run` alone **73 / 1125 green three times** (22.47s, 19.54s, 19.52s - against the 11.17s this
    card measured unisolated and the 10.95-11.05s AGENTS quotes), and `npx vitest run --no-file-parallelism` over the
    whole suite **73 / 1125 / 0 failed**. Suite floor held at **1125 tests** in every one of them, and the cost of the
    route is the suite's second half: isolation buys a suite that no longer depends on how many CPUs a runner happens
    to have, and the price measured here is about 8.5-11.5s on a 32-CPU machine.

    **The probe that named the mechanism, and the two answers the card insisted on.** A scratch probe - written, run
    and deleted in the same session, never committed - registered its own spy mock of `#lib/s3` and read the store
    module the app imports, in a worker that had already run both dataStore files. Run alone it answered
    `probeMockUses: 1`, the store answering to its own file's mock. Run after the pair in one worker it answered
    `probeMockUses: 0`, and the store threw another file's error - `NotFound`, the shape
    `dataStore.mirror.test.ts`'s fake throws for an absent key - while the probe's own import of `#lib/s3` was the
    unmocked real module. With isolation the same probe read `probeMockUses: 1` again and the pair went green 64 of 64. That answers both questions the card's own Facts said it had to answer: the pair damages itself, because what
    it shares is the cached app module `#lib/dataStore.server` holding the first mock graph it resolved, and a third
    file collecting in the same worker is untouched by it only until it too imports the store - which is why
    `test/lib/dataStore.test.ts`, which imports the same store **relatively** (`../../src/lib/dataStore.server`) while
    the other two import it as `#lib/dataStore.server`, turned up red at `--maxWorkers=4` too: Vite resolves both
    spellings to one module instance.

    **The tree assertion fact 20's damage now has to survive.** `test/lib/support/dataTree.ts` is the shared helper
    `T20` adds: it maps every file under a root to its byte size at `beforeAll` and again at `afterAll` - files,
    `history/` copies, copies under 100 B, empty files, total bytes - and fails the guarded file if any copy was added,
    removed or byte-changed, printing the counts it compared through `process.stdout.write` so a green run reports them
    too (Vitest buffers a passing file's `console.log`). Guarded: `test/lib/dataStore.s3.test.ts:200`,
    `test/lib/dataStore.mirror.test.ts:139`, `test/lib/editor-view-baseline.test.ts:191`. The root is resolved from the
    helper's own path, not from `process.cwd()`, so no `chdir` can move it off the real tree. Those three files
    reported the state fact 5 pins in every measured run this card took - **100 files, 78 history copies, 10 copies
    under 100 B, 0 empty, 3,411,557 bytes** - and the shell-side manifest (`find src/data -type f -printf "%s %p\n"
| sort | md5sum`) read `724cf666b37b8d9109e4ac51af35b304` before and after all 39 logged runs. So the guard has
    not yet been seen red by a run that polluted the checkout, because no run available on 2026-11-30 did: it was
    shown red **deliberately, against a scratch copy** of that tree damaged in fact 20's own two shapes - an invented
    49-byte copy added at `history/draft/poems/9999999999.json` and `draft/poems.json` truncated from 30,193 B to 0,
    which made the guard report `added 1: history/draft/poems/9999999999.json (49 B); removed 0; byte-changed 1:
draft/poems.json 30193 -> 0` and fail that run, while the real tree stayed at 100 files and 78 history copies.
    Nothing under `src/data/` was written, moved, restored or deleted in this card's run, and the scratch copy and the
    probes it ran against were deleted with the rest of the card's scratch directory.

    **The damage git cannot see, and the rule that catches it.** Two failing-combo runs put 22 extra copies under
    `src/data/history/` with fake 38-byte payloads while `git status` reported a clean tree - `draft/` and `history/`
    are both gitignored (fact 17). Worse came from this session's own cleanup: a `git show
HEAD:src/data/draft/<key>.json > src/data/draft/<key>.json` redirect **truncated the `landing`, `poems` and
    `web-experience` drafts to 0 bytes**, because HEAD tracks no drafts (HEAD holds 15 files under `src/data/` - the
    seven `src/data/*.json` and seven `src/data/live/*.json`, plus `src/data/about.json` - and nothing at all under
    `src/data/history/` or `src/data/draft/`). Three rules come out of it: never restore local data with a redirect
    that assumes HEAD holds the file; measure a run against fact 5's inventory (`find src/data/history -name '*.json'
| wc -l` = 78 = 61 flat + 17 tiered, and fact 5 pins all seven draft `timestamp`s and byte sizes) instead of
    against `git status`; and take a byte backup of `src/data/draft` + `src/data/history` before running a combo that
    can fail. The three truncated drafts were restored from the tiered copies filed at their own numbers -
    `history/draft/landing/1686461314521.json` 19,744 B, `history/draft/poems/1793775110415.json` 30,193 B,
    `history/draft/web-experience/1790024094694.json` 53,666 B - and the four scratch copies of fact 5's 10-copy list
    (`draft/poems/111.json`, `draft/poems/222.json`, `draft/web-experience/333.json`, `live/poems/222.json`, sizes
    70/70/65/70 B) were put back byte-identical from `scratch/t16-cleanup/`, which is where the moved copies are kept
    (gitignored, so a later session can read what moved where). Re-measured after the repair: 78 = 61 flat + 17 tiered
    (16 draft + 1 live), seven drafts at the pinned stamps `1686461314521`, `1686461314503`, `1793775110415`,
    `1790467200000`, `1686541284942`, `1686539745964`, `1790024094694`, and no bucket contact in any part of this run.

21. **CI is red at HEAD on both jobs, and a green local suite is a worker-count artifact** (measured 2026-11-30 by the
    session that opened `T20`, on `8d87a29`, 32 CPUs, with `gh` still absent - `gh: command not found` - so the CI half of
    this fact comes from `api.github.com` read unauthenticated).

    **Local, with the config as written (`isolate: false`, default `forks` pool).**
    - `npx vitest run` alone: **73 files / 1125 tests / 0 failed / 11.17s** - green.
    - `npx vitest run --maxWorkers=4`: **red, 5 files / 49 tests failed of 1125 / 3.37s**, named
      `test/lib/dataStore.s3.test.ts` (32 of its 40), `test/lib/editor-restore-rollout.test.ts` (10 of 101),
      `test/lib/pull-content.test.ts` (3 of 38), `test/lib/dataStore.mirror.test.ts` (3 of 24) and
      `test/lib/dataStore.test.ts` (1 of 29). Every one of those five is on fact 20's list of 13 files that mock a module
      and never call `vi.resetModules()` - the reverse does not hold, 8 of the 13 stayed green - so that list is the
      superset a collision happens to hit, not a list of files that always break.
    - The pair reproducer `npx vitest run test/lib/dataStore.mirror.test.ts test/lib/dataStore.s3.test.ts` is green at
      **2 files / 64 tests / 1.37s**; the same pair with `--no-file-parallelism` fails **32 of 64 / 1.34s**; with
      `--no-file-parallelism --pool=forks` it fails **3 of 64 / 1.31s**.
    - Adding `--isolate` (the Vitest 5 CLI flag, config otherwise untouched) turns all of it green:
      **73 / 1125 / 0 / 19.82s**, `--isolate --maxWorkers=4` **22.63s**, `--isolate --maxWorkers=2` **39.39s**, and the
      pair `--isolate --no-file-parallelism` **64 / 64 / 2.36s**. Fact 20's hazard turning green from one flag is what
      made `T20` take the config-isolation route.
    - **`--pool=threads --isolate` is red**, and it says what nothing before did: **2 files / 30 tests failed of 1125 /
      19.25s**, and the two files are the only two in this repo that `process.chdir` -
      `test/lib/dataStore.mirror.test.ts:137,141` and `test/lib/editor-view-baseline.test.ts:345,349` - those four
      statements now sit at `:146,150` and `:353,357`, because `T20`'s guard comments were inserted above them. This
      datum is not a footnote: re-measured after the config change, `npx vitest run --pool=threads` with no flag and
      no probe is red at **2 files / 30 tests failed of 1125 / 21s**, and the two files are still exactly those two.
      `chdir` is
      process-global, so a thread pool puts two chdir'ing files in one process where they compete for the cwd whatever
      `isolate` says. The `forks` pool is not incidental here: it is what keeps those two files' sandboxes honest.
    - Nine runs measured with `find src/data -type f -printf "%s %p\n" | sort | md5sum` before and after each one answered
      `724cf666b37b8d9109e4ac51af35b304` every time - 100 files, 78 history copies, 7 drafts, 2,691,429 history bytes,
      10 copies under 100 B, 0 empty files unchanged - so none of today's runs polluted the tree, and fact 20's pollution
      story stays history rather than a prediction.

    **CI, read without `gh`.** `.github/workflows/ci.yml` has two jobs and both fail at HEAD: `Typecheck, unit tests,
lint` (job 142108662348 / PR-side 142108717563) fails on its step 6 `Unit tests` with step 5 `Typecheck` green, and
    `Production build (Linux)` (job 142108661825 / 142108717203) fails on step 5 `Build` with steps 1-4 green. The 30
    most recent runs on the branch - 15 push + 15 `pull_request` pairs, `7d6a79f` at 2026-11-29T04:19Z through HEAD -
    are every one `completed failure`, and the branch holds 57 runs in total; `branch=master` answers `total_count 0`, so
    CI history for `master` is not readable here either. The first read today of
    `GET /check-runs/<id>/annotations` answered HTTP 200 with **0** annotations for all four check-runs at HEAD,
    against an earlier session's 11 on the quality job all pointing at `test/lib/dataStore.s3.test.ts`, and the card
    wrote from that read that annotations were short-lived. **That sentence is retired by the same night's second
    read:** annotations are not short-lived, they are _id-dependent_. `/commits/<sha>/check-runs` lists four check-runs
    for the two jobs because each job reports twice, a `Check suite ...` copy and the Actions-side job copy, and
    reading annotations by the `Check suite`-side id returns the whole set while an Actions-side id can return 0. At
    `d5f4ab2` the ids 142396694673 and 142396695099 returned 7 and 2 annotations and the ids 142396672217 and
    142396671749 returned the same 7 and 2; at `8d87a29`, `35a1bfc`, `80443aa` and `5bd6c5e` the readable ids each
    returned 11. Query `/commits/<sha>/check-runs` first, then read annotations from an id that reports a non-empty
    set. `/actions/runs/<id>/logs` answers 403 unauthenticated, so the `Build` step's reason is not
    readable from this laptop at all; the failure is not local either, because a local build dies earlier and for a
    Windows-only reason (fact 19). PR #25 stays open, not draft, mergeable, `unstable`, 59 commits / 135 files /
    +32,720 −1,079 (measured 2026-11-30 through `api.github.com`), and the branch is 59 ahead / 0 behind `master`.

The ladder re-measured after `T20`'s change is in fact 20's `T20` paragraphs: the four worker-count shapes this fact
names - plain, `--maxWorkers=4`, `--pool=forks --maxWorkers=4`, `--no-file-parallelism` - are green there with the
1125-test floor held, and `--pool=threads` stays red, exactly as the chdir paragraph above records it staying red.

**The CI read after `T20`'s push (commit `d5f4ab2`, run 46575450768): the job is still red, and the pair is gone from
it.** `Typecheck` completed/success, `Unit tests` completed/**failure**, `Lint` and `Encoding check` completed/skipped;
`Production build (Linux)` still fails at `Build` with the six steps before it success or skipped. The annotations that
used to name the pair no longer do. At `8d87a29`, `35a1bfc`, `80443aa` and `5bd6c5e` the `Unit tests` check read **11
annotations each, identically across four runs and 59 commits**: one `.github` warning plus 10 test-failure
annotations, six at `test/lib/dataStore.s3.test.ts` (`:708,648,610,591,578,326`) and four at
`test/lib/dataStore.mirror.test.ts` (`:1021,967,939,921`). At `d5f4ab2` the same read answers **7**: two
workflow-level annotations (`.github` lines 2 and 472) and five test-failure annotations naming four _other_ files -
`test/lib/upload-history.test.ts:617`, `test/lib/upload-history-tiny.test.ts:270`, `test/lib/s3-inventory.test.ts:392`
and `test/lib/editor-dev-prod-split.test.ts:26` twice. The pair appears in none of them. Whether those four were
already red before the push is unknowable from this laptop: every pre-push run shows exactly 10 test-failure
annotations, which is either the pair's whole CI-visible set or a per-check cap; and each annotation's `excerpt` field
reads as an empty string on an unauthenticated GET, so no failure _text_ is readable at all - only the file and line a
failure landed on.

**Why those four files cannot be coaxed green on a runner that lacks this laptop's files, measured on the same
night.** `git ls-tree -r --name-only HEAD -- src/data | wc -l` answers **15**, and of the 100 files under `src/data`
here, **85** are git-ignored (`.gitignore:16` `src/data/history/`, `:19` `src/data/draft/`): the 78 history copies and
7 drafts this card's guard counts never reach a checkout. `git ls-files .env .env.example` names only
`.env.example`; `.env` (470 B) and `.env.local` (360 B) exist only where the app has been run, `.env.local` under
`.gitignore:8` `.env.*`, and `node --env-file=<absent> -e 0` answers `<file>: not found` (measured on this laptop).
`test/lib/upload-history.test.ts:617` and `test/lib/upload-history-tiny.test.ts:270` are each an
`execFileSync(process.execPath, ["--env-file=.env.local", "scripts/s3/upload-history.mjs", "--prefix=data"], ...)`;
`test/lib/s3-inventory.test.ts:388-392` counts sub-200-byte copies under `src/data/history` "as measured on disk";
`test/lib/editor-dev-prod-split.test.ts:26` is the `readFileSync` inside `parseEnvFile`, called on `.env.local` at
`:43` and on `.env` at `:55`. Eight test files name `src/data/history` or `src/data/draft` (`content-tiers`,
`dataStore.s3`, `dataStore`, `editor-view-baseline`, `file`, `pull-content`, `upload-history-tiny`, `upload-history`)
and six name `.env.local` (`content-outage`, `content-tiers`, `editor-dev-prod-split`, `editor-gate-trace`,
`upload-history-tiny`, `upload-history`). What is left open is the user's call, not a card's: either those gates carry
the material a runner needs, or they name what they are gated on and stop counting as CI failures.

## Decisions already made — do not relitigate

- **`CONTENT_LOCAL_MIRROR` (default on)**: in S3 mode every write also writes the matching local
  file under `src/data/`. A mirror is **written, never read**: draft reads never fall back to it; the
  editor simply fails when S3 reads fail. Local files are read only when the app is configured local
  (`CONTENT_LIVE_SOURCE` unset). The only permitted fallback is the existing bundled-payload live
  fallback, gated on a real miss.
- **Local copies tracked in git: `src/data/live/` only.** Draft and history stay ignored. Landed in **T2**
  (`ee06acd`): `src/data/live/` has come out of `.gitignore`, and `src/data/draft/` and `src/data/history/`
  have not.
- **Restore is per-entry** for the four entry-list resources (restore one entry from a snapshot into
  the current draft, leaving every other current entry alone) and **whole-record** for the three
  single-value resources. Restore writes draft only, never live; it ensures a baseline snapshot of
  the current draft first, and stamps the new file with a fresh timestamp.
- History UI shows the 5 newest versions; nothing is pruned by the app.
- `CONTENT_S3_PREFIX` (default `data`) isolates dev from prod writes.
- Backfill the 61 legacy local snapshots into the bucket as `data/history/legacy/<name>/<ts>.json` —
  **scripted, not run** (T3, `1923d8e`): `npm run upload:history` is the dry run, `--apply` writes, and no
  `--apply` has been executed against either root. The reason it was blocked - that nothing in the app could
  list or read the tier it uploads (fact 7) - was closed by the T5 store commit. `--apply` still needs the
  user's authorization of bucket writes, which is not an agent call to make.
- The pull script maps the bucket's legacy tier onto the flat local legacy dir instead of 1:1, and says so
  (fact 12). Pulling 7 live objects out of `data/` into git-tracked `src/data/live/` is a content change to
  review as a diff, and so is your call to make — not something a script decides for you. **Re-measured and kept
  as decided on 2026-11-30**, on the user's authorization of the tier question: the dry run against `data/` plans
  0 with 81 skipped-existing and 0 skipped-bad, the dry run against `dev-data/` plans 1 with 16 skipped-existing
  and 676 B, and the 60 `data/history/legacy/…` objects matching the flat local tree is what that remap buys -
  the alternative, a 1:1 copy, would park every one of them behind a local content key called `legacy` no read
  opens. `scripts/s3/pull-content.mjs` was not touched by this session either.
- **The first Playwright spec is the editor gate, not a page smoke test** (card `T19`, authored 2026-11-30): the
  jsdom/happy-dom suites already prove what a browser would be asked to prove about content rendering, and the one
  thing no unit suite reaches is the `editor_session` cookie chain - `/_editor/unlock` posting `editKey`,
  `+layout.server.ts` deciding `editorEnabled`, `<Header>` rendering the Edit link or not. Do not grow a page-smoke
  suite sideways out of that decision.
- **`T19`'s key question is answered, on the user's own words of 2026-11-30 ("2) ok use a throwaway").** The CI job
  and the spec use a throwaway test `EDITOR_EDIT_KEY` that `T19` invents - never copied from `.env.local`, never
  copied from a deployment environment, written into the CI job's `env:` block in the open and mirrored in this
  laptop's `.env.local` so both sides resolve the same value. It is public by design and grants nothing, because
  the key the site itself uses lives in the deployment's own environment settings, which no card in this project
  reads, copies or changes; if a throwaway ever turns up near an editor it does not own, rotate the throwaway and
  not the deployment key.
- **The Windows build blocker is deferred, on the user's own words of 2026-11-30 ("1 ok lets move forward for now
  and resolve that at the end").** Fact 19 is the record, CI's `build` job is the gate in the meantime, and no
  session opens an elevated shell, changes Developer Mode or starts Docker Desktop unless the user asks for that
  step - none of those three has been attempted here, and the local build is still measured red on this machine.
- **Exactly one npm dependency has been added, and it is dev-only: `eslint-plugin-svelte` 3.24.1**, pinned exact,
  added by `T17` on the user's own words ("3) i allow the eslint-plugin-svelte, if you can get the playwright tests
  working thats fine too."). Its peer range (`eslint ^8.57.1 || ^9.0.0 || ^10.0.0`,
  `svelte ^3.37.0 || ^4.0.0 || ^5.0.0`) matched this repo's `eslint ^10.14.0` / `svelte ^5.57.3` exactly, so
  `npm install --save-dev --save-exact eslint-plugin-svelte@3.24.1` needed no `--legacy-peer-deps` and no
  `overrides` entry; `package-lock.json` gained 269 lines and lost nothing.
- **`.pi` is out of git now, on the user's own words of 2026-11-30** ("gitignore the .pi file and prompt cards and
  remove the directory from remote"). `git rm -r --cached .pi` took the 21 files it tracked out of the index and
  `.gitignore` gained the `**pi/` entry fact 17(c) says was missing; history was not rewritten and the card files
  stayed on disk, so `/ca-t*` still runs here and nothing was destroyed. The cost is recorded in fact 17(c): a fresh
  clone has no cards, so this file is the only durable card map.
- **`.pi` stays local-only for now, on the user's own words of 2026-11-30, and only this laptop has the cards.** The
  card files are not pushed, mirrored or re-tracked by any session; a fresh clone still has none of them (fact 17(c)), so
  the durable card map is this file's opening section plus `docs/handoffs/PROGRESS.md`. Putting `.pi` back into git is the
  user's call, not an agent's.
- **This branch is not being merged yet, on the user's own words.** PR #25 (base `master`) is open, **not draft**
  (`draft: false`), mergeable, `mergeable_state: unstable`, 59 commits / 135 files / +32,720 −1,079 at head `8d87a29` on 2026-11-30, re-measured 2026-11-30 after `T20`'s push as
  60 commits / 136 files / +33,083 −1,079 at head `d5f4ab2` - both readings through `api.github.com` because `gh` is
  absent. Changing that draft flag, merging it, merging
  the branch into `master`, or force-pushing is the user's click, not this laptop's: no session in this card map does any
  of those things.
- **`T20`'s CI gate stayed open, and the fact is recorded rather than papered over.** Gate 6 asked for CI green or a
  named list of CI-only failures; the second read named four files (`upload-history.test.ts:617`,
  `upload-history-tiny.test.ts:270`, `s3-inventory.test.ts:392`, `editor-dev-prod-split.test.ts:26`), and all four are
  gates on `.env` files and gitignored payload a checkout cannot hold. The card may not touch `scripts/**`, soften a
  test, skip a test or add a dependency, so it touched none of them. The open question - do those gates get legible
  material in CI, or do they state what they are gated on - is the user's, and the next card has to be authored, not
  guessed at.
- **A card for the suite-sharing hazard, on the user's ask of 2026-11-30** ("if you think dataStore sharing failure
  should get its own card lets make it"): `T20` ran the same day it opened, one commit, pushed. Its Design held to two
  routes chosen by measurement (config isolation, or removing `process.chdir` from the two files that use it) plus an
  `afterAll` tree assertion that the data tree gained nothing, and it took route (a): no test deleted or softened, no
  timeout raised, no `src/**` line touched, and its own measurement refuted its own Design 4 - 0 of the 13 mocking
  files needed converting. It may not soften a 409, delete a test, raise a timeout, or touch `src/**`, and it did not.
- Otherwise, no new npm dependencies. If forced to install: `npm install --legacy-peer-deps` and add an
  `overrides` entry. Never `npm install` bare (it rewrites `package-lock.json` and dies).

## Discipline (this is what keeps a session under 128k)

- `read` with `offset`/`limit`. Never read a file listed in fact 11 in one go.
- Run **only the test files you touched**: `npx vitest run test/lib/dataStore.test.ts`. The full
  suite belongs to card `T10`.
- Pipe every command through `head`/`tail`. Use `rg`, not `grep -r`. Use `git diff --stat` or a
  pathspec, never bare `git diff`.
- `npx svelte-check --tsconfig ./tsconfig.json | tail -5` once, at the end.
- Never `npm run build` here **from a non-elevated shell**: `adapter-vercel` 7.0.2 calls `fs.symlinkSync` at
  `index.js:316` and this laptop's token has no symlink privilege (fact 19 measures which privileges it has). Run
  tests with `npx vitest run` / `npm test` (same thing since 2026-11-30), and read fact 19 before deciding a build
  blocker is the repo's fault - CI's `build` job is where a build gets verified.
- Do not PUT/DELETE in the bucket unless the card authorizes it; read probes are always fine.
- New tests go in a **new file** when the nearest existing test file is over ~450 lines.
- If you sense your context running out: stop, write your state to `docs/handoffs/PROGRESS.md`, say
  which card you are on and what is left, and tell the user to open a new session.

## Finish every card the same way

1. `npx prettier --write <changed files>` → then `npx prettier --check <changed files>`.
2. `npx eslint <changed files>`.
3. Targeted `npx vitest run <test files you touched>` — 0 failed.
4. `npx svelte-check --tsconfig ./tsconfig.json | tail -5` → 0 errors, 0 warnings.
5. `npm run check:encoding` when you touched anything with prose or em-dashes.
6. Commit with the message the card gives you, then `git push origin feature/s3-json-data-store`.
7. Append ≤5 lines to `docs/handoffs/PROGRESS.md`, then **stop**. Do not start the next card.
