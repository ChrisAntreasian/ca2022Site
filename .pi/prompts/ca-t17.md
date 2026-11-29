---
description: Card T17 — lint the .svelte files (eslint-plugin-svelte is authorized) and make npm test able to run at all (playwright.config.ts fix authorized)
argument-hint: "[extra instructions]"
---

Card **T17** on `feature/s3-json-data-store`. Run `T10` first; its report outranks anything written below.
Do only this card. Do not touch the bucket: no `--apply`, no PUT/GET/DELETE.

## Authorization this card runs on (recorded in `docs/handoffs/AUTHORIZATIONS.md`)

> "3) i allow the eslint-plugin-svelte, if you can get the playwright tests working thats fine too."

Plus: "1) i authorize your steps for hte backfill" and "2) you can delete the junk" — both already given,
both belong to card `T15`, not to this card.

## Measured starting point (from `T10`)

- `npm run lint` = `prettier --check . && eslint .`; `.svelte` files are never linted. `eslint.config.js`
  currently ignores `scratch/` and `**/*.clickthrough.ts`.
- `npm test` (`playwright test`) cannot run: `playwright.config.ts` has only `webServer` — no `testDir`,
  no `testMatch` — so Playwright loads the vitest suites under `test/**/*.test.ts` and fails with
  "Vitest mocker was not initialized", `vi.queueMock() is forbidden`, then "Error: No tests found".
  16 specs in `test/e2e/` are unrunnable. AGENTS.md's old claim that this suite reports 16 tests / 15 passing
  is already deleted; do not resurrect it.

## Steps

1. Add `eslint-plugin-svelte` as a devDependency. Dev-only dependency — the user asked for it, and `T17` is
   the card that records the ask. Pin it and say which version.
2. Wire it into `eslint.config.js` so `.svelte` files are parsed and linted, with `prettier/svelte` compatibility
   handled rather than guessed. Run `npx eslint .` and report the real error count. If a rule cannot be satisfied
   without changing source, report the count and the rule list; do not mass-`--fix` source.
3. Give `playwright.config.ts` a `testDir`/`testMatch` that points only at `test/e2e/` (or whatever the tracked
   e2e specs actually are — verify with `npx playwright test --list` before running anything), and exclude the
   vitest files so the vitest mocker error cannot recur.
4. Run `npx playwright test` once. Report the passing/failing counts you actually observed. If the config fix
   does not make them pass, report the first real failure per spec and stop — do not chase e2e failures in this
   card, that is a separate card.
5. `npx vitest run`, `npx prettier --check .`, `npx svelte-check --tsconfig ./tsconfig.json` must still be green.
   No `prettier --write .`.
6. Refresh `AGENTS.md`: the lint fact (`.svelte` now linted, with the rule set), the fact that `npm test` runs
   or still does not, and the dependency fact (dev-only, authorized by the user). Keep the numbers honest —
   only state counts you measured in this session.
7. Report: files touched, the dependency and version, the eslint error count before/after, the playwright
   counts before/after, and anything still unrunnable.

## Boundaries

- No bucket writes, no `scripts/*` changes, no `src/lib` behaviour changes beyond what eslint requires of
  `.svelte` linting, no `T15` applies, no `T11`/`T12`/`T16` work.
- Do not delete the `dev-data/` junk here even though it is authorized — that is `T15`'s step.
