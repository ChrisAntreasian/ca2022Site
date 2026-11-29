---
description: Card T15 — the applied runs, one decision at a time, with your authorization quoted in the card's own report (backfill, live pull, the junk decision)
argument-hint: "[authorize: <which runs you are authorizing>]"
---

Card **T15** on `feature/s3-json-data-store` — a follow-on written after the ten-card run closed. It is the **only**
card in this run that writes anything outside the repo, and it writes only what the invocation authorizes. Run `T13`
and `T14` first (probe + tiny gate); `T10` should already have run. Do only this card.

${@:-}

## The rule that decides everything else in this card

- **Nothing is applied unless this card's own invocation contains an authorization, and the report quotes it
  verbatim.** `/ca-t15 "authorize: backfill against data, live pull, no bucket deletes"` is an authorized run;
  `/ca-t15` alone is a **measurement card that writes nothing**, and its report must say "ran the dry runs, applied
  nothing" and stop.
- **A card that quotes an authorization quotes the wrong one at its peril**: if the invocation names `data/` and a
  dry run reveals it was talking about `dev-data/`, the card reports the mismatch and stops rather than choosing.
- **This card never runs a DELETE, `DeleteObjects`, an overwrite-without-naming, or a `--overwrite` it was not told
  to use.** Deletions are handed to you as exact commands, and this card measures the before/after instead. History
  snapshots are the entire point of the project: an agent deleting one is the failure mode this run was built to
  avoid. AGENTS.md's line ("Do not PUT/DELETE in the bucket unless the card authorizes it") is satisfied here only
  for additive, append-only writes.
- The authorized writes are **append-only in effect**: `upload-history.mjs` refuses to replace an object it finds
  already there (`already there, left alone`), `seed-s3.mjs` is idempotent per key unless `--overwrite` is named, and
  the pull's every `live` row warns that `src/data/live/` is git-tracked. If a step you authorized turns out to need
  a _replace_ of an existing object, that step stops and reports what it would have replaced.

## Facts this card was written against (measured 2026-11-28; `T13`'s probe and `T14`'s gate re-measure them)

- **Prod root `data/`: 21 objects, none under 676 bytes** — 7 draft, 7 live, 7 `history/draft/…`, zero legacy-tier,
  zero live-tier history. Nothing in the root a public page reads is junk today; the junk lives in the local tree and
  the dev root (below).
- **Backfill plan** (`node --env-file=.env.local scripts/upload-history.mjs --prefix=data`): 75 files walked, 74
  planned (60 legacy-tier + 13 draft-tier + 1 live-tier), 4 already in the bucket byte-identical, so **70 would be
  new**, plus 1 refused (`about/1668876785081.json`, not a content key). **10 of the 70 are 38–70-byte scratch
  artifacts** (six 38-byte `history/draft/landing/` copies with no `timestamp` key, `history/draft/poems/111.json`,
  `…/222.json`, `history/live/poems/222.json` 70 B each, `history/draft/web-experience/333.json` 65 B) — card `T14`
  makes them gated-and-reported instead of planned, so an authorized `--apply` after `T14` uploads **60** new
  snapshots and reports the ten. `AGENTS.md` fact 5's 71/67 numbers are the pre-`T14` ones.
- `data/history/legacy/` is where 61 of those come from, and `AGENTS.md` fact 5 says the 61 legacy flat snapshots
  exist **only on this laptop**. This card is the durability step for that group; the app can already list and read
  the legacy tier since the T5 store commit (fact 7).
- **Dev root `dev-data/`: 17 objects** — 7 draft, 7 live, 3 `history/draft/…`. Two of them are junk the dev editor can
  actually open and save over: `dev-data/draft/poems.json` **74 B** (`timestamp: 222`) and
  `dev-data/history/draft/poems/400.json` **74 B**. `AGENTS.md` fact 4 says the dev root's history tier is empty; it
  holds three objects now.
- **`src/data/live/` holds zero committed files.** `git ls-files src/data` returns 8 flat payloads
  (`about.json` 1,886 B, `landing.json` 19,744 B, `layout.json` 2,951 B, `poems.json` 30,193 B,
  `terms-of-service.json` 676 B, `the-quintuplapus.json` 62,398 B, `the-souljuicer.json` 69,708 B,
  `web-experience.json` 53,667 B) and nothing under `live/`. The live fallback the app is allowed to use is the
  build-time `#data/<name>.json` import (`src/lib/content.server.ts:8-14`), so committing `src/data/live/` changes no
  serving behaviour — it turns the bucket's released copies into git-reviewable content, which is what a mirror is
  for. Where the bytes differ it exposes drift: prod `live/` measures 19.3 kB landing, 2.9 kB layout, 29.5 kB poems,
  676 B terms-of-service, 60.9 kB quintuplapus, 68.1 kB souljuicer, 52.4 kB web-experience against the bundled
  payloads above. `T13`'s probe prints the exact per-object bytes if you want them precisely; five of seven differ.
- `--apply` has never been run against either root, by either script (`AGENTS.md` fact 12), and neither card has been
  authorized before this one.

## Steps

1. **Measure, before deciding anything** (no authorization needed): `npm run inventory:s3` (both roots), the
   `upload-history` dry run against the root the invocation names, the `pull-content` dry run against the same root,
   and `git status --short` so the report can prove what a step changed.
2. **Step A — the backfill, only if authorized.** `node --env-file=.env.local scripts/upload-history.mjs
--prefix=<root> --apply`, with `<root>` exactly what the invocation authorized. Print the closing line, then
   re-measure with `npm run inventory:s3` and report the object-count delta for that root. Then prove the app can
   _read_ what landed, through its own rules and a scratch probe that is never committed
   (`scratch/t15-legacy-read.clickthrough.ts`): `listHistoryVersions` with `scope: "all"` sees the new legacy-tier
   copies, and one legacy snapshot chosen by its own listed name opens with `readSnapshot` returning a decoded record
   that passes that resource's codec (name the resource, the timestamp and the byte size). If a read-back fails, the
   card reports the failure with the SDK's own `name`/`code`/`$metadata` (fact 7) and does not retry blindly.
3. **Step B — the live pull, only if authorized.** `node --env-file=.env.local scripts/pull-content.mjs
--prefix=<root> --apply`, then `git status --short` and `git diff --stat` on `src/data/live/`, then
   `git add src/data/live/` **only** — never `src/data/draft/`, never `src/data/history/`, nothing under
   `src/lib/` — and one commit of the mirrored copies whose message body lists the seven byte sizes and says which
   root they came from. Report the diff summary. If the pull writes local draft/history copies as a side effect, say
   so in the report and leave them gitignored and uncommitted.
4. **Step C — the junk, decided by you, not by this card.** Report two inventories:
   - **Bucket (dev root):** `dev-data/draft/poems.json` 74 B, `dev-data/history/draft/poems/400.json` 74 B. This card
     hands over the exact commands, in the _commands_ block below, and does not run them; then it re-measures with
     `npm run inventory:s3` and reports whether the objects are still there.
   - **Local tree:** the ten sub-200-byte snapshots `T14` gated, each with size, key, top-level keys and `data` shape.
     Only if the invocation authorizes it, this card may move them out of `src/data/history/` into
     `scratch/t15-junk/<key>.json` (bytes preserved, nothing destroyed), because a gitignored scratch copy is how this
     repo has always handled a removal it might have to undo — and the report must list the ten paths, the readable
     copy that sits beside each, and which of them `T12`'s picker badge currently marks unreadable. Anything you do
     not authorize, the badge is what protects an editor from them.
5. **Commands block (for you, not for the agent).** Write it out in full even when nothing is authorized, because the
   point is that you can run it without re-deriving it: aws-cli lines for the two dev-root objects, the two
   `--apply` lines with the right `--prefix`, and `npm run inventory:s3` as the check after each. Note in the card
   report that deleting a bucket object is reversed by nothing: if `dev-data/draft/poems.json` goes, the dev editor's
   only poems draft goes with it, and `seed-s3.mjs` would have to be run again to put a draft back.
6. **Close it.** Whatever ran and whatever did not, append ≤8 lines to `docs/handoffs/PROGRESS.md`: the root names,
   the object counts before/after, whether `src/data/live/` is now committed, and what is still awaiting a decision.
   Finish the card the way `AGENTS.md` says.

## In scope

`scripts/upload-history.mjs` and `scripts/pull-content.mjs` as _runners_ (their code is not to be edited in this
card — `T13`/`T14` own their code), the repo's git-tracked `src/data/live/` content commit for step B, scratch probes
that are never committed, `docs/handoffs/PROGRESS.md`, and `AGENTS.md` only if a card has just landed and a fact
below it is now false — in which case quote the commit and keep the edit to those facts.

## Do not

Do not run a DELETE, `DeleteObjects`, an unquoted `--overwrite`, or anything that replaces an object that already
exists. Do not apply a step the invocation did not name. Do not commit `src/data/draft/` or `src/data/history/`. Do
not destroy a local snapshot — `T14`'s gate plus a scratch copy is the only permitted move. Do not seed the prod root
(`seed-s3.mjs` against `data/` is not a step of this card at all: prod's drafts already exist). Do not touch app code,
`store.server.ts`, `dataStore.server.ts` or any codec. Do not run the full suite (`T10` owns it). No new dependencies.
No `npm run build`.

## Done when

Every authorized step has a measured before/after from `npm run inventory:s3`, every unauthorized step has its dry
run quoted, the read-back probe in step 2 succeeds or its failure is reported with the SDK's own error shape, step B's
diff is reviewed and committed in one content commit if and only if it was authorized, the commands block is written
out in full, committed, pushed, ≤8 lines in `docs/handoffs/PROGRESS.md`.

## Commit

One content commit for step B when it runs: `chore(s3): the released copies in the bucket are on local disk and in git`
plus, for the code steps, `T13`'s and `T14`'s own commits. This card's own code changes, if any, use whatever message
fits what it had to fix to get a step through — and its body must quote the authorization it was given.

## Report back

- The authorization line quoted verbatim, and every step that ran because of it, with the measured object count of
  each root before and after.
- Step 2's read-back proof: the listed count of legacy-tier versions the app now sees, and the one snapshot it opened
  (resource, timestamp, bytes, decoded shape).
- Step B's `git diff --stat` and the drift it exposed between released and bundled bytes.
- What was **not** authorized and is therefore still sitting there: the two dev-root 74-byte objects, the ten gated
  local snapshots, and what `T12`'s badge currently marks as unreadable.
- The full commands block, ready to run, with the reversal warning on each delete.

## Authorization received 2026-11-28 (recorded by the `T10` closeout session, after the card was written)

Quote these three lines from the user in this card's report; they are the card's own authorization:

> "1) i authorize your steps for hte backfill"
> "2) you can delete the junk"
> "3) i allow the eslint-plugin-svelte, if you can get the playwright tests working thats fine too."

Decision 3 is not this card's job - card `T17` (`.pi/prompts/ca-t17.md`) runs on it. Decisions 1 and 2 are this
card's. Order: `T14` first (the 10 unreadable sub-200-byte snapshots must be gated out of the plan), then the dry
run, then `upload-history.mjs --prefix=data --apply`, then `pull-content.mjs --prefix=data --apply`, then the two
`dev-data/` deletions (`dev-data/draft/poems.json` 74 B, `dev-data/history/draft/poems/400.json` 74 B - the repo has
no delete tool today, so name the keys in the report and add one), then re-seed the dev drafts so `/poems/edit`
stops returning 500. Full text of all three decisions: `docs/handoffs/AUTHORIZATIONS.md`.
