---
description: Rewrite AGENTS.md facts 3, 4, 5 and 11 against a fresh read-only inventory, and record the two things a later agent cannot see from git alone
---

Run this card **after** `T17` (`1a576ca`), not before. `T10`'s report still outranks everything written on the branch. No new seam and nothing new to review.

## Why this card exists

`AGENTS.md`'s "Understand these facts" section says its own numbers are 2026-11-28 measurements. They were true then. They are not true now, and the file says so itself - "The numbers above went stale in the direction of **growth**" - while still holding the stale numbers in facts 3, 4 and 5 and in the opening paragraph.

Card `T17`'s closing session measured the probe on 2026-11-29 and wrote the results down rather than quoting them, so a later session has something to re-measure against instead of a second hand to guess at:

- `node --env-file=.env.local scripts/s3-inventory.mjs` (root from `CONTENT_S3_PREFIX`, so `dev-data/` only): **17 objects, 471.7 kB** - `draft` 7 / 233.7 kB, `live` 7 / 233.7 kB, `history/draft` 3 / 4.2 kB, stamps 1686461314503 .. 1795887288700. Matches what fact 4 quotes for `dev-data/`, so `dev-data/` did not move.
- `node --env-file=.env.local scripts/s3-inventory.mjs --prefix=data`: **81 objects, 3096.7 kB** - `draft` 7 / 233.7 kB, `live` 7 / 233.7 kB, `history/draft` 7 / 233.7 kB, **`history/legacy` 60 / 2395.5 kB**, stamps 1686461314503 .. 1793775110415. Fact 3 and fact 4 and the opening paragraph all say **21 objects** for `data/`, and fact 4 says "no legacy tier": `data/` grew by 60 objects, all of them `history/legacy`, and it happened in `T15`'s applied run.
- `find src/data/history -name '*.json'` measures **78** files, 61 in the flat layout and 17 in the tiered layout. Fact 5 says 75 (61 + 14), and the three that arrived are `T15`'s pull landing tiered copies on 2026-11-29 11:57: `draft/poems/1793775110415.json` 30,193 B, `draft/web-experience/1790024094694.json` 53,666 B, `draft/terms-of-service/1790467200000.json` 676 B.
- `npx vitest run` on this tree measures **72 test files / 1,119 tests / 1 failing**. Fact 11 now carries that (rewritten by `T17`); the opening paragraph's "69 test files / 1,075 tests, all passing" is `T10`'s number and is quoted nowhere else, so keep it out of any new sentence. That one failing test was re-pinned afterwards, at the user's instruction, in `45a5d1c`: the same command against the committed tree now measures **72 test files / 1,119 tests / 0 failing** (serial run, 11.05s, measured 2026-11-29). Re-measure it before writing a number down, and name the commit you measured.

The second half of this card is what a git-only reader cannot find out:

- Commit `547c34f` ("chore(s3): the released copies in the bucket are on local disk and in git") contains,
  verbatim, the parenthetical `(card T15 step A, committed separately with the backfill run)`. **Nothing was
  committed separately with the backfill run.** `T15`'s run window is `73aa8bf` (the `T13` probe), `7d6a79f` (the
  `T14` gate), `547c34f` and `66d51b6` - and `66d51b6`'s own message says "No bucket step was run by this
  session", because it ran before them. `git log --all --oneline -i --grep=backfill` names only older `T13`-era
  work: `1923d8e` adding the dry-run-by-default backfill script, `bd30a7d` teaching the store the legacy tier, and
  `fe0ad1f` writing fact 5's dry-run note. `547c34f` itself committed the applied pull's 7 `src/data/live/*.json`
  files and nothing else (`git show --name-only 547c34f`). The applied backfill - the 60 `data/history/legacy/...`
  objects it wrote into the bucket - left no git-visible trace at all, and neither did the local tree it copied
  from: `git log --all --oneline -- src/data/history` ends at `4a542dc unstage history`, so the 61 flat copies and
  the 17 tiered copies have been gitignored ever since they were deliberately unstaged. A later agent reading git
  alone is told to look for a commit that is not there, and is told the local tree is evidence when it never was.
- The run records `AGENTS.md` tells you to trust - `docs/handoffs/PROGRESS.md` and `docs/handoffs/AUTHORIZATIONS.md`
  - are **gitignored**, and `git check-ignore -v docs/handoffs/PROGRESS.md` proves it. The bucket runs are therefore
    git-invisible: what a later agent can see in git is commit messages and `AGENTS.md`, and one of those messages
    currently says something false. This card records which one, and does not fix it - git history on a pushed branch
    is not rewritten from a card like this one.

Re-measure all of it. Do not quote the measurements above as written here.

## Steps

1. Run `node --env-file=.env.local scripts/s3-inventory.mjs`, then the same script with `--prefix=data`, and write down the output lines. A run with `CONTENT_S3_PREFIX` set (which `.env.local` does set, to `dev-data`) reports one root and nothing else: say which root each number came from every time you quote one.
2. Measure the local tree with `find src/data/history -name '*.json' | wc -l`, the flat count with `-mindepth 2 -maxdepth 2`, the tiered count with `-mindepth 3`, and name the newest files with `find src/data/history -mindepth 3 -name '*.json' -printf '%TY-%Tm-%Td %TH:%TM %s %p\n' | sort`. Fact 5's job is to carry both layouts and say which store reads which.
3. Rewrite `AGENTS.md` facts 3, 4 and 5 and the opening paragraph's summary of them against steps 1-2, in the section's own voice - a name and a timestamp, not a date range, and the probe is where the numbers get rewritten rather than re-quoted. Say what the growth was (60 `history/legacy` objects written by `T15`'s applied run from the 61 flat local files) and what the pull deliberately did **not** do (map `history/legacy` 1:1 onto the flat layout; 13 of 61 were refused as byte-identical to a copy that already had a local file, and that refusal is the only reason `T14`'s tiny gate exists at all). Record the longest tracked line too: `git ls-files -z | xargs -0 wc -l | sort -n | tail -1` measures the longest tracked file today, and `git ls-files | wc -l` counts the tracked files whose totals fact 11 now quotes.
4. Write the `547c34f` erratum into `AGENTS.md` as its own numbered fact, with the false sentence quoted verbatim and the measurement that disproves it. Say plainly that the git history on this branch is the only durable record the bucket runs have, because the handoff ledgers are gitignored, and that a later agent who trusts a commit message over the probe will be wrong in exactly the way `T15`'s message made this branch wrong. The `docs/handoffs/` question is closed by the user on 2026-11-29 - "it should be ignored if that is the current convention" - and the convention measured in the same session is that it **has never been tracked**: `git log --all -- docs/handoffs` returns empty, and `.gitignore`'s `/docs` line predates this branch. So this card records the git-invisibility as a fact and does not touch `.gitignore`; a later session needs its own quoted authorization before it un-ignores anything.
5. **Resolved 2026-11-29 in `45a5d1c`, and this card may not re-open it.** The question was put to the user in the open: either re-pin the test to the 78-file tree, or treat the three tiered copies `T15`'s pull wrote into gitignored `src/data/history/` as wrong landing artifacts and change `scripts/pull-content.mjs`'s draft-tier mapping instead. The user's answer, quoted verbatim: "please proceed to the next step", taken as approval of the assistant's own stated suggestion to move the harness rather than the script. The harness moved, and `scripts/pull-content.mjs` did not - it still has no authorization for a tier-mapping change, and none was implied by that sentence. What is pinned today is `Planned uploads (67):` and `…, 78 walked`, and the arithmetic behind it - 64 + 3 = 67 and 75 + 3 = 78, the 3 being `T15`'s three tiered copies - is written into that test file's own comments so a later session does not read the numbers as drift. So this step is a confirmation, not a decision: re-measure `node --env-file=.env.local scripts/upload-history.mjs --prefix=data`, check that its `Local snapshots walked`, `Planned uploads (N):` and closing `… walked` lines still match the pins, and if they do not, say which side moved - the local tree, the bucket, or the test. Do not touch `src/data/history/` to make a count agree, and do not change `scripts/pull-content.mjs`'s tier mapping without the user's own words quoted in this card's invocation.
6. Gate before commit: `npx eslint .` (expect 0 errors / 5 warnings, exit 0 - the 5 are `T17`'s carved-out warnings, not new ones), `npx prettier --check .`, `npx svelte-check --tsconfig ./tsconfig.json` (0/0, allow ~3 min cold), `npm run check:encoding`, and `npx vitest run test/lib/agent-record.test.ts test/lib/editor-draft-guard.test.ts test/lib/poems-restore-ui.test.ts test/lib/editor-restore-rollout.test.ts test/lib/editor-whole-record-restore.test.ts test/lib/editor-s3-gate.test.ts test/lib/s3-gate.test.ts test/lib/dataStore.server.test.ts` first. `T17` measured that gate at 8 files / 333 tests passing, not `AGENTS.md`'s 7 files / 206 tests: re-measure it and report the number you see rather than the one the map quotes.

## What this card does not touch

- No `--apply` anywhere, no PUT, no GET, no DELETE, no `cp`, no `rm`, no lifecycle replace in the bucket. The probe script is the only bucket contact this card gets, and it is read-only.
- Facts 1, 2, 6-10, 12-16 are not stale and are not this card's. `T17` rewrote 11, 15 and 16 on 2026-11-29 against its own measurements: re-measure 11 if you change what you ran, and leave 15 and 16 alone unless the tree moved under them.
- `src/routes/+page.legacy.ts` and the old tree stay deleted. Nothing in this card is evidence for putting them back.
- `src/lib/editing/core/EditorShell.svelte`, the `isDirty` derived state `T16` names as finished work, `editing/core/draftGuard.server.ts`, `editing/HistoryDialog.svelte` (card `T12`'s), `scripts/delete-s3-object.mjs` (`T10`'s, unrunnable without written-down dev credentials), `package.json`, `eslint.config.js` and `playwright.config.ts` stay out of reach.
- The 61 flat `src/data/history/*/*.json` copies are gitignored scratch under no VCS: do not "tidy" them, do not rename them, do not delete them to make a count line agree.

## Handoff text to write after committing

> `T18` ran `NN commit`. AGENTS facts 3, 4, 5 and the opening paragraph are rewritten against a same-session `s3-inventory` run (dev-data 17 objects / 471.7 kB, data 81 objects / 3096.7 kB with history/legacy 60, local tree 78 = 61 flat + 17 tiered - re-measure before quoting). Commit `547c34f`'s false sentence is recorded as a fact the next agent reads instead of a footnote. The `test/lib/upload-history-tiny.test.ts` decision is **closed**: the harness was re-pinned in `45a5d1c` at the user's instruction, `scripts/pull-content.mjs` was not touched, and this card confirmed or refuted those pins against a fresh dry run - name which one. Nothing else ran. **`T16`, `T11`, `T12` remain, in that order.** Next session: `/pi "/ca-t16"`.

## Commit

`docs(agents): rewrite the stale bucket and tree numbers against the probe, and record what git alone cannot tell you`

with the user's authorization quoted verbatim if this card was invoked with a `--apply` authorization it did not use, and with the inventory output lines quoted in full. `git push origin feature/s3-json-data-store`. Append ≤5 lines to `docs/handoffs/PROGRESS.md` and **stop**.
