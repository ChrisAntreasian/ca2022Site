---
description: Card T14 — stop the history backfill from being able to ship unreadable junk snapshots into the root a public page reads
argument-hint: "[extra instructions]"
---

Card **T14** on `feature/s3-json-data-store` — a follow-on written after the ten-card run closed. Runs after `T13`
(`npm run inventory:s3`, the read-only probe): this card measures with that probe and writes no bucket. `T15`
(`/ca-t15`) is the card that actually runs `--apply`, and only with your authorization quoted. Do only this card.

${@:-}

## Goal

1. `npm run upload:history` is a dry run today that plans **70 new uploads** against the production root `data/`, and
   **10 of them are 38–70-byte scratch artifacts** no read can open. The backfill must not be able to put those in a
   bucket without a person naming each one.
2. Add the rule as code and tests, measured, in a card that **PUTs nothing**.

## Facts this card was written against (measured 2026-11-28; `T13`'s probe re-measures them in one command)

- `node --env-file=.env.local scripts/upload-history.mjs --prefix=data` (dry run): 75 files walked, 74 planned
  (60 legacy-tier + 13 draft-tier + 1 live-tier), 4 byte-identical to existing objects so 70 new, 1 reported-and-not-
  uploaded (`src/data/history/about/1668876785081.json`: `about` is not a content key). None of those 70 is refused
  for being small or unreadable — today the only refusal in the script is the `about` one, and the tiny-snapshot
  question is never asked.
- The ten, measured on disk, with the shape each one holds:
  - `src/data/history/draft/landing/1794499017683.json`, `…/1794499017685.json`, `…/1794524536985.json` — 38 B each,
    `{ "name": "landing", "data": {} }`, **no `timestamp` key**: the landing schema refuses exactly that
    (`Missing key at ["timestamp"]`, which is the store's `Invalid landing data file.` sentence).
  - `…/1795852338238.json`, `…/1795852686288.json`, `…/1795852699017.json` — 38 B each, same bytes, filed
    **2026-11-28 02:52/02:58** by the scratch writes the T9 session died mid-cleanup on.
  - `src/data/history/draft/poems/111.json`, `…/222.json` — 70 B each, filed 2026-11-28 02:58; and
    `src/data/history/live/poems/222.json` — 70 B. The dev bucket already carries the two matching junk drafts
    (`dev-data/draft/poems.json` 74 B with `timestamp: 222`, `dev-data/history/draft/poems/400.json` 74 B).
  - `src/data/history/draft/web-experience/333.json` — 65 B (`data` is a bare `[]`; web-experience's codec refuses a
    bare `[]` for the missing `poems` key).
- The real copies those junk versions sit beside, so the reader knows what is actually at risk:
  `src/data/history/draft/landing/1686461314521.json` 19,744 B and `data/history/draft/landing/1686461314521.json`
  19,744 B (byte-identical, one on disk one in the prod bucket); `history/draft/layout/1686461314503.json` 2,951 B;
  `history/draft/the-quintuplapus/1686541284942.json` 62,398 B; `history/draft/the-souljuicer/1686539745964.json`
  69,708 B; `data/history/draft/poems/1793775110415.json` 29.5 kB; `data/history/draft/web-experience/1790024094694.json`
  52.4 kB; `data/history/draft/terms-of-service/1790467200000.json` 676 B. Nothing in `src/data/live/` is at stake:
  the prod bucket holds **21 objects, none under 676 bytes** — the junk is only in the local tree and the dev root.
- 61 legacy flat snapshots — the 60 content-key ones among them — exist in **one place only**, on this laptop, and
  `AGENTS.md` fact 5 says so. This card's whole purpose is to protect that group from being _poisoned_ by the junk
  group on the way into a bucket.
- `scripts/upload-history.mjs` is 529 lines; `test/lib/upload-history.test.ts` is 605 lines, so the new work goes in
  a **new** test file (the nearest relative is over the ~450-line trigger) and the pure-function/export pattern
  (`upload-history.mjs:523-525`) is what the new test imports.

## Design (already decided, do not redesign)

1. **Size is the trigger, shape is the evidence, a person is the authority.** A local snapshot under 200 bytes is
   _reported and not uploaded_ unless the run names it. `upload-history.mjs` gains `--tiny=all` and
   `--tiny=<name>/<ts>` (repeatable), and the reported line states the byte size, the top-level JSON keys it parsed,
   whether a `timestamp` key is present, and whether `data` is empty — printed, not decided in silence. Do **not**
   write a validator that pretends to be the app's schema: the script runs in plain Node with no `#lib` aliases and
   no resource codecs, so its shape line must say what it observed, not claim "this file is invalid". The honest
   wording is `a snapshot this small is a scratch artifact until a person says otherwise`.
2. **The refusal joins the existing reported-not-uploaded block** (`about` is already there, at
   `scripts/upload-history.mjs`'s `Reported, not uploaded (…)` section) rather than becoming a new concept, and the
   dry-run summary line that `T13` just fixed must carry the count of tiny ones alongside planned / already-there /
   refused. Do not re-fix that line here: if `T13` has not landed, this card takes the numbers from
   `npm run inventory:s3` and `upload-history`'s plan lines instead, and says so.
3. **`--tiny=all` is a legitimate answer too, and must be measured.** If a future run decides the 38-byte landing
   copies _should_ be in the bucket (they are, today, `history/draft` versions the picker lists), naming them via
   `--tiny=all` is how that decision is made — in the open, with their bytes printed. This card does not decide that;
   it makes the two paths possible and reports which one `T15` would be choosing.
4. **No bucket write in this card, at all.** Measure with `T13`'s read-only probe and with the two scripts' own dry
   runs. If this card finds a way it must PUT to finish, it stops and says so in `PROGRESS.md` instead of doing it.

## Steps

1. Re-measure, in one line each: `npm run inventory:s3` (both roots), `node --env-file=.env.local
scripts/upload-history.mjs --prefix=data` (dry), `find src/data/history -name '*.json' -size -200c -printf
'%s %p\n' | sort -k2`, and `find src/data/history -name '*.json' | wc -l`. Record the numbers before you change
   anything, in `docs/handoffs/PROGRESS.md` (≤5 lines).
2. Print each sub-200-byte snapshot's actual top-level keys and `data` shape (read the file, do not guess): the ten
   facts above must either match or be corrected in your report.
3. Land the rule in `scripts/upload-history.mjs`: the classifier as a pure function over `{ key, size, parsedTopKeys,
hasTimestamp, dataIsEmpty }`, the `--tiny` flags, the reported-and-not-uploaded line for each tiny row, and the
   summary count. Keep the tier mapping, the `about` refusal, the "already there" rule (line ~307: a successful GET
   is existence) and the `--apply` gate exactly as they are.
4. New `test/lib/upload-history-tiny.test.ts`: a fake local tree containing a 38-byte `{name,data:{}}` landing copy,
   a 70-byte poems copy, a 65-byte bare-`[]` web-experience copy, a 676-byte valid copy and a 62 kB valid copy;
   assert the three tiny ones land in the reported block with their size/shape/timestamp presence in the printed
   reason, the two valid ones are planned untouched, `--tiny=<name>/<ts>` promotes exactly one named row and no
   others, `--tiny=all` promotes all three tiny rows and prints their bytes, a dry run's summary carries the tiny
   count, and `--apply` is still refused without… (read the existing apply-gate tests first: this card must not
   change what `--apply` does to the _valid_ rows.)
5. Prove the gate against the real tree in a **dry** run only: `node --env-file=.env.local
scripts/upload-history.mjs --prefix=data` must now report the same ten, and `--tiny=all --prefix=data` must print
   all ten with bytes and keys — **write nothing in either run**, and say in the report that neither run wrote
   anything (`git status` after the card: nothing under `src/data/` changed, no new history copy, no draft).
6. Finish the card the way `AGENTS.md` says, and append ≤5 lines to `docs/handoffs/PROGRESS.md` stating plainly: the
   number of tiny snapshots, and that they are now gated rather than deleted — that is the line `T15` will read.

## In scope

`scripts/upload-history.mjs` (classifier, `--tiny` flags, reported block, summary line), new
`test/lib/upload-history-tiny.test.ts`, and — only if a test in `test/lib/upload-history.test.ts` asserts output that
this card legitimately changes — a one-assertion edit there, named in the commit body.

## Do not

Do not PUT, GET-then-write, DELETE or otherwise touch a bucket object: this card writes no bucket and no `src/data/`
file, and a run that needs to is a run that must stop. Do not delete, move or rewrite a local snapshot. Do not touch
`scripts/pull-content.mjs`, `seed-s3.mjs`, `check-mojibake.mjs`, `store.server.ts`, `dataStore.server.ts`, any codec
or schema, or any app code. Do not add a `--yes`/`--force` flag that bypasses the gate. Do not edit `AGENTS.md`
(`T10` owns its facts) and do not run the full suite. No new dependencies.

## Done when

`npx vitest run test/lib/upload-history-tiny.test.ts test/lib/upload-history.test.ts test/lib/pull-content.test.ts`
green, `npx svelte-check --tsconfig ./tsconfig.json` 0/0 (no `.svelte` touched), prettier + eslint clean on the
changed files, `npm run check:encoding` clean, the two dry runs recorded in the report, committed, pushed, ≤5 lines
in `docs/handoffs/PROGRESS.md`.

## Commit

`fix(s3): report the unreadable tiny history snapshots instead of planning them into the bucket`

## Report back

- The measured numbers: files walked, planned, already-there, reported-not-uploaded before and after the gate, and
  how many of each are tiny.
- Each of the ten tiny copies, with bytes, top-level keys, `data` shape, whether a `timestamp` key exists, and which
  readable copy of the same resource sits beside it — corrected if the facts block above got any of them wrong.
- Exactly what `--tiny=all` would upload if `T15` ever runs it, and what `--tiny=<name>/<ts>` naming would not.
- Proof that this card wrote nothing: the `git status` line and the two dry runs' closing lines.
