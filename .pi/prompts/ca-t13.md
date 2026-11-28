---
description: Card T13 — a tracked read-only S3 inventory probe, so the bucket's counts are measured and not copied out of AGENTS.md
argument-hint: "[extra instructions]"
---

Card **T13** on `feature/s3-json-data-store` — a follow-on written after the ten-card run closed. It is the cheapest
of the follow-ons and it makes the other three (and any future card) measurable: it writes nothing, to the bucket or
to `src/data/`. It may be run before or after `T10`, and it pairs well with `T14`. Do only this card.

${@:-}

## Goal

1. `AGENTS.md` facts 3, 4 and 5 quote bucket and disk counts from 2026-11-22/23/24 read probes. Today a re-measure
   says several of them are stale. Put a **tracked, read-only** probe in the repo so every later number is measured
   in one command instead of remembered.
2. Fix the one place a dry run currently prints a number that reads like a lie: `scripts/upload-history.mjs`'s
   closing line.

## Facts this card was written against (measured 2026-11-28 with the repo's own read-only dry runs; re-measure them)

- `scripts/pull-content.mjs --prefix=dev-data` (dry): **17 objects** under `dev-data/` — 7 draft, 7 live, 3
  `history/draft/…` (`poems/400.json` 74 B, `terms-of-service/1790467200000.json` 676 B, `layout/1686461314503.json`
  2,951 B). 16 planned (438.8 kB), 1 skipped byte-identical, 7 of them live-tier writes. `AGENTS.md` fact 3 says
  `dev-data/` holds **14** objects and fact 4 says `dev-data/history/` holds **0** — both are wrong today, and the
  dev root's two `poems` objects are 74-byte probe drafts (`timestamp: 222`) that an editor can actually open.
- `scripts/pull-content.mjs --prefix=data` (dry): **21 objects** under `data/` — 7 draft, 7 live, 7
  `history/draft/…`, **zero** legacy-tier and **zero** live-tier history. 17 planned (550.0 kB), 4 skipped
  byte-identical.
- `scripts/upload-history.mjs --prefix=data` (dry): **75 files walked** under `src/data/history/` — 61 in the flat
  legacy layout (60 content-key + `about/1668876785081.json`, which is reported and not uploaded) and 14 in the
  tiered layout (13 draft-tier + 1 live-tier). Plan: **74 uploads** (60 legacy, 13 draft, 1 live), 4 of them
  byte-identical to an object already in the bucket, so **70 would be new**. Its header and `AGENTS.md` fact 5 quote
  72 files / 71 uploads / 67 new — stale today.
- The bug this card fixes: that same dry run prints `Planned uploads (74)`, 70 lines reading
  `…: would be uploaded`, 4 reading `already there, left alone` — and then its last line prints
  `Dry run done. 0 to upload, 4 already there.` (`scripts/upload-history.mjs:518` interpolates the _written_ count,
  which is always 0 in a dry run). A human reads the last line first. In a dry run that line must state the plan, not
  the writes.
- **10 of the 70 are unreadable probe junk**, each under 200 bytes, and the backfill would push all of them into the
  root a public page reads: six 38-byte `history/draft/landing/` copies (`1794499017683`, `1794499017685`,
  `1794524536985`, `1795852338238`, `1795852686288`, `1795852699017` — bytes `{ "name": "landing", "data": {} }`,
  no `timestamp` key, which is exactly what the landing schema refuses with `Missing key at ["timestamp"]`),
  `history/draft/poems/111.json` 70 B, `history/draft/poems/222.json` 70 B, `history/live/poems/222.json` 70 B,
  `history/draft/web-experience/333.json` 65 B. Three of the six landing copies were filed on 2026-11-28 by the
  scratch writes that killed the T9 session. This card names them; card `T14` is where they are dealt with.
- The scripts that actually exist are `scripts/check-mojibake.mjs` (97 lines), `scripts/seed-s3.mjs` (153),
  `scripts/upload-history.mjs` (529) and `scripts/pull-content.mjs` (875), with npm scripts `check:encoding`,
  `check:encoding:all`, `seed:s3`, `upload:history`, `pull:s3`. The `apply:s3:data` script and
  `scripts/apply-s3-data.mjs` that `docs/handoffs/PROGRESS.md`'s T5/T7 entries mention **do not exist**, and neither
  has ever been run. Likewise the probe card `T10` step 9 points at —
  `C:/Users/chris/Sites/scratch/s3-inventory-2022-11-22.mjs`, spelled `s3-inventory-2026-11-22.mjs` in `ca-t10.md` —
  does not exist: that outside-repo scratch dir holds `s3-state.mjs` (2,424 B, 2026-11-15). Both stale references
  belong in this card's report so `T10`'s runbook does not repeat them.
- House pattern this card copies: the two ops scripts export named pure functions, and gate their runnable half on
  the entry check (`upload-history.mjs:523-525`, `pull-content.mjs:854-858`), so a test file can import them
  (`test/lib/upload-history.test.ts:11`, `test/lib/pull-content.test.ts:10`).

## Design (already decided, do not redesign)

1. **New `scripts/s3-inventory.mjs`, and it is read-only in code, not in comment.** It may construct
   `ListObjectsV2Command` and `HeadObjectCommand` and nothing else: no `GetObject`, no `PutObject`, no
   `DeleteObject`, no `DeleteObjects`, no `fs.writeFile`. Sizes come from the LIST's own `Size`, which is why no GET
   is needed. There is no `--apply`, no `--delete`, no `--overwrite` and no `--yes`; a card that wants content from
   the bucket already has `pull-content.mjs`, and a card that wants to write already has `upload-history.mjs`. Pin
   the rule with a test, because a comment claiming read-only is how this repo gets a bucket deleted.
2. **Two roots by default, one root when asked.** Default = `both` (`data/` and `dev-data/`), printed one block per
   root. `--prefix=<root>` narrows it to one. `CONTENT_S3_PREFIX` is honoured only when `--prefix` is absent, and in
   that case the line `Prefix from: CONTENT_S3_PREFIX` says so — the same honesty `pull-content.mjs` shows with
   `Prefix from: --prefix`. A root that holds nothing prints `0 objects`, loudly, and is not an error: an empty root
   is a fact about a bucket, not a failure.
3. **Report tiers, not just counts.** Per root, per tier: object count, total bytes, oldest and newest stamp, then
   the tiers themselves — `draft`, `live`, `history/draft`, `history/legacy`, `history/live`, and the pre-tiering
   flat form (`<prefix>/<name>.json` copies that predate the tiers, if any root still has one). Anything that does
   not fit those five names goes in a `not-in-any-tier` line rather than being silently counted into `history`, and
   the same rule covers a snapshot whose key names a resource that is not one of the seven content keys (`about` is
   the living example — fact 7's whole lesson was that a wrong shape must not be dressed as a valid file).
4. **Junk candidates are counted, never touched.** A `--tiny` flag prints, for each root, the objects under 200 bytes
   with size, key and top-level JSON keys, headed `junk candidates: reported, not touched`. Deciding what is junk
   is done by size plus shape, in the open; the probe is not allowed to decide silently, and it is not allowed to
   act. If the shape heuristic is wrong about one of them — a real, short, valid resource — the report says which
   one and why the probe is unsure.
5. **Listing is not assumed complete.** A bucket listing stops at 1,000 keys. This probe either continues with the
   continuation token, or prints `TRUNCATED: only the first N keys were counted` and exits non-zero. A count that is
   quietly wrong is worse than a count that fails. (Seven keys × 74 uploads makes 1,000 plausible one day.)
6. **Errors wear the SDK's own shape** (fact 7): a client error is printed with `name`, `Code`/`code` and
   `$metadata` (request id, http status) and the probe exits non-zero rather than reporting zero objects. Never
   swallow a failure into a `0`.
7. **The `upload-history.mjs` closing line becomes a dry-run honest line**: in a dry run it must print the _plan_
   (`70 would be uploaded, 4 already there, 1 refused, 75 walked`), keeping the written count line for `--apply`
   runs. Change only the line and its wording test, not the plan logic.

## Steps

1. Write `scripts/s3-inventory.mjs` with the export-shape/entry-guard pattern above, `--prefix=<root>|both`,
   `--tiny`, and the tier classifier as a pure function over a list of `{ key, size }` (so it is testable without a
   client, exactly like `upload-history.mjs`'s planner).
2. Add npm script `inventory:s3` (`node scripts/s3-inventory.mjs`; credentials optional, same as `upload-history`'s
   dry run: without them the probe says it could not reach the bucket rather than printing zeros).
3. New `test/lib/s3-inventory.test.ts` — the nearest relatives are 605 and 571 lines (`upload-history.test.ts`,
   `pull-content.test.ts`), so this is a new file, not an extension. Fake client records every command it is handed,
   and assert: **only** read commands are ever constructed; both roots measured by default; `--prefix` narrows to one
   and reports where the prefix came from; tier counts for a synthetic list that has draft, live, `history/draft`,
   `history/legacy`, `history/live`, a pre-tier flat copy, an `about`-shaped stranger, and a byte-identical pair;
   a root with 17 real rows counts 17 with the 2026-11-28 `dev-data` list; `--tiny` lists the ten sub-200-byte
   objects this repo actually has; 1,001 keys trigger continuation or a loud `TRUNCATED`; a thrown
   `{ name: "NoSuchKey", $metadata: {} }` surfaces with its code and `$metadata` and does not print `0 objects`.
4. Extend `test/lib/upload-history.test.ts` only for the closing line (that file is 605 lines, and the change is a
   line of output, not a new behaviour — say so in the commit body); assert a dry run's last line states the plan
   rather than a zero, and assert the plan numbers still come out on a fake bucket.
5. Run the probe for real, both roots, once, and put its measured output in the report and in `PROGRESS.md`. Correct
   the stale numbers in this card's facts block if scratch disagrees, and say which ones you corrected.
6. Finish the card the way `AGENTS.md` says. The probe must leave `src/data/` untouched: `git status` after this card
   shows only `scripts/s3-inventory.mjs`, `package.json`/`package-lock.json` (npm script line), the test file and the
   `upload-history` line change — nothing under `src/data/`, no new draft, no new history copy.

## In scope

New `scripts/s3-inventory.mjs`, new `test/lib/s3-inventory.test.ts`, the `package.json` script line, the closing-line
change in `scripts/upload-history.mjs` (line ~518) plus its test's assertion, and the header comments of both
scripts. Nothing else.

## Do not

Do not write to the bucket: no PUT, no DELETE, no `DeleteObjects`, no GET needed for sizes. Do not change
`upload-history.mjs`'s plan logic, tier mapping, refusal rules or `--apply` behaviour. Do not change
`pull-content.mjs`, `seed-s3.mjs`, `check-mojibake.mjs`, `store.server.ts`, `dataStore.server.ts` or any app code. Do
not delete, rename, prune or re-write a local snapshot — including the ten tiny junk copies: card `T14` decides them
with the user. Do not edit `AGENTS.md` (card `T10` owns its facts — this card's report is what it will refresh them
from). Do not run the full suite. No new npm dependencies.

## Done when

`npx vitest run test/lib/s3-inventory.test.ts test/lib/upload-history.test.ts test/lib/pull-content.test.ts` green,
`npx svelte-check --tsconfig ./tsconfig.json` 0/0 (this card touches no `.svelte`), `npx prettier --check` on the
changed files, `eslint` with 0 errors on them, `npm run check:encoding` clean, the probe run for real against both
roots, committed, pushed, ≤5 lines appended to `docs/handoffs/PROGRESS.md`.

## Commit

`chore(s3): add a read-only inventory probe so the bucket's counts are measured, not quoted`

## Report back

- The probe's real output for both roots, in full, and the diff between what it measured and what `AGENTS.md` facts
  3, 4 and 5 quote today (numbers, not adjectives).
- How `scripts/s3-inventory.test.ts` proves the probe cannot write, and what would have to change for it to be able
  to (say the test name you would have to break).
- The `upload-history.mjs` dry-run line before and after.
- The stale script references you found (`apply:s3:data`, `scripts/apply-s3-data.mjs`, the probe file name `T10`
  cites), so `T10` does not repeat them.
