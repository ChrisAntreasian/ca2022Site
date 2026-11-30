---
description: Put the first spec in the empty test/e2e directory - the editor gate driven through a real browser Cookie jar, from the unlock POST to the Edit link - and land the CI job that runs it, so `npm run test:e2e` stops exiting 1 on "No tests found"
---

Run this card **after** `T18` (`bb5fc79`). `T10`'s report still outranks everything written on the branch. This
card adds one test file, one CI job and one `playwright.config.ts` decision - no app seam, and no review of one.

## Why this card exists

AGENTS.md fact 15 measures the two halves of the gap this card closes. `test/e2e/` does not exist as a directory
(`ls test/e2e` → "No such file or directory", measured 2026-11-30) while `playwright.config.ts:66-67` points
`testDir`/`testMatch` at it, so `npm run test:e2e` exits 1 on "Error: No tests found". And `npm test` — which for
an era of this branch meant the Playwright run, and therefore meant "the command that is always red while the
suite next to it is green" — became `vitest run` on 2026-11-30 at the user's words "i would like npm test to mean
the green thing". The browser is not the blocker any more: `npx playwright install chromium` ran on 2026-11-29 at
the user's authorization ("I am authorizing the chromium playwright install"), and the config's own header comment
carries the numbers that run produced (chromium 1248 and chromium_headless_shell-1248 landed, a throwaway
`page`-fixture spec under `scratch/` measured `page.goto("/the-souljuicer")` at 200 with `h1` visible, 1 passed in
11.9s, dev server started and shut down again by Playwright itself). That spec was deleted without ever being
committed.

The second reason is honest scope, not tidiness. The gate and the restore click-throughs are covered at unit level
already, in depth: `test/lib/editor-auth.test.ts` (242 lines), `test/lib/editor-gate-trace.test.ts` (152),
`test/routes/editor-unlock-route.test.ts` (212), `test/routes/editor-gate-direct-url.test.ts` (243),
`test/lib/poems-restore-ui.test.ts`, `test/lib/poems-restore.test.ts`, `test/lib/editor-restore.test.ts`,
`test/lib/editor-restore-rollout.test.ts`, `test/lib/editor-whole-record-restore.test.ts`,
`test/routes/home-and-layout-edit-link.test.ts`, `test/routes/home-edit-link-css.test.ts`. A targeted run naming
thirteen of them measured **13 files / 324 tests** on 2026-11-30; the full suite measures 72 files / 1119 tests.
A page smoke test would repeat all of that at browser speed.

What the unit suites cannot do is the specific thing this chain depends on. Those suites run the unlock action and
read the result back through `test/routes/fakeCookies.ts`, which is a plain object shaped like Kit's cookie
interface — `test/routes/editor-gate-direct-url.test.ts:229` even admits a genuine session that way. They never
see the **attributes** the server sets, because a fake cookie jar does not enforce attributes. In a browser they
are the chain: `src/lib/editing/core/session.server.ts:130-136` sets `httpOnly: true`, `sameSite: "lax"`,
`path: "/"`, a 12-hour `maxAge` (`:20`), and `secure: isSecureRequestDefault()` — a function (`:117-126`) that
returns **false under `import.meta.env.DEV`** and refuses non-localhost http elsewhere. If that value were wrong,
the cookie would never be stored, and every page would render as if the editor did not exist
(`isEditorUnlockedForRequest`, `:186-202`, is flag AND configured key AND session, and it logs which of the three
closed at `:184`). No unit test can tell you that a browser refused to keep the cookie. That is the link this card
pins, and it is why the card has three tests rather than a suite. Its shape, with the measured anchors:

```
_editor/unlock/+page.server.ts  POST ?/unlock  editKey  ->  verifyEditorEditKey (:235-249, timingSafeEqual at :244)
        :39-43  cookies.set(editorSessionCookieOptions, :130-136)
                                          v
        +layout.server.ts:39   editorEnabled: isEditorUnlockedForRequest(cookies)   [session.server.ts:186-208]
        src/routes/_modules/Header.svelte:122-124   {#if editorEnabled} -> <a href="/layout/edit">
                                          v
        a locked request renders no editor affordance at all, and a browser must be the one to say so
```

## What is already measured (re-measure it; do not quote it as if this card did the measuring)

- `src/routes/_editor/unlock/+page.svelte`: `:24` `<p class="message" role="alert">`, `:27` the form's
  `method="POST" action="?/unlock"`, `:29-31` `name="editKey"` with `label="Edit key"`.
- `src/routes/_editor/unlock/+page.server.ts` (73 lines): `:28` the 403 `fail` whose message is
  `"The editor is not available."`; `:36` the 401 `fail` whose message is `"That edit key was not accepted."`,
  with the file's own `:32-33` comment explaining "One generic message for a wrong key and a missing one, so the
  page cannot be used to probe whether a key is configured at all"; `:39-43` the `cookies.set` call, naming
  `editorSessionCookieName` at `:40`; `:45-48` a `redirectTo` read from the form, passed through
  `isSafeRedirectTarget` and then `throw redirect(303, target)` with `/poems` as the fallback; and
  `isSafeRedirectTarget` itself at `:58-73`, rejecting `//host`, `/\host`, any `//`, and control characters
  (`:70`). The unlock `+page.svelte` is 73 lines too.
- `src/lib/editing/core/session.server.ts` (251 lines by `wc -l`): `:17` `SESSION_COOKIE = "editor_session"`,
  `:20` a 12-hour TTL, `:117-126` `isSecureRequestDefault()`, `:130-136` the set options, `:138-145` the delete
  options with the comment "Must carry the same attributes as the set options, or the browser keeps a copy it
  cannot overwrite", `:177` the advice string that names the restart requirement, `:186-208`
  `isEditorUnlockedForRequest` (flag gate `:187`, key gate `:191`, session gate `:196`, `return true` `:208`),
  `:235-249` `verifyEditorEditKey` (unequal lengths return false rather than throwing). **The unlock route has no
  rate limit and no attempt lockout anywhere in it** — searched 2026-11-30: neither that file, `session.server.ts`
  nor `+page.server.ts` contains an `attempt`/`lockout`/throttle mechanism, and there is no attempt-limit test
  file. The route's tests are `test/routes/editor-unlock-route.test.ts:132-133`, `:139-140`, `:148`, `:164` (a
  wrong key gives 401 and no cookie, four different ways of pinning it). Reuse that wording so the two suites agree
  about what a rejected key means, and do not tell a later session that a lockout is waiting.
- Env is read through **`$app/env/private`, not `process.env`**: `src/env.ts:13`/`:46` declare
  `ENABLE_CONTENT_EDITOR` and `EDITOR_EDIT_KEY`, `src/lib/content.server.ts:1-6` imports them, and `:109-112` says
  why — "Kit 3 publishes private variables through the env module and no longer mirrors them onto `process.env`,
  so a `process.env` read resolved to `undefined` even when `.env.local` set the flag - the switch was silently
  off and every read stayed on the filesystem store." That sentence is why step 2 is a probe and not a guess.
  `isLiveContentFromS3` is `:114-115`, and `:120-126` records that "the store's own default stays `data`".
  `src/env.ts:22` is `CONTENT_LIVE_SOURCE`'s schema, `value?.trim() || undefined`, which is why an empty string
  counts as unset. `src/lib/content.server.ts` is 245 lines; `src/lib/image.ts:4` is `safeImageString` and
  `#lib/typing/art.ts:41` is `StrapiImageData`.
- `.env.local` (untracked; values of the secrets not printed anywhere here) carries `ENABLE_CONTENT_EDITOR=true`,
  `CONTENT_LIVE_SOURCE=s3`, `CONTENT_S3_PREFIX=dev-data`, both editor secrets and the S3 credentials.
  `.env.example` (tracked) carries the same eight names with empty values. A dev server started on this laptop is
  therefore in bucket mode against `dev-data/`, and AGENTS fact 13 is blunt: **a page view is a write.** A browser
  run makes page views. `playwright.config.ts`'s own header comment already assumes that ("a spec driven against
  :5173 reads and writes the dev root and never the root a public page reads") — step 2b reconciles that claim
  with what the run actually does.
- The IPv6 quirk fact 15 records: `npm run dev` binds `[::1]:5173`, so an IPv4 `curl` gets `000`/`ECONNREFUSED`
  while Playwright's wait succeeds. Both `webServer.url` and `use.baseURL` name `http://localhost:5173`.
- What the config contains today, in full (`playwright.config.ts:66-76`, 78 lines in the file): `testDir`,
  `testMatch`, `use.baseURL`, and `webServer` with `command: "npm run dev"`, `url`, and `timeout: 120_000`. There
  is **no `workers`, no `fullyParallel`, no `reuseExistingServer`, no `projects`, no `webServer.env`, no
  `reuse…`** — measured by reading the file, not by remembering it. A chromium project does not exist either: the
  `page`-fixture probe runs the config's default project against the default browser, and the installed browser is
  chromium 1248 only. Steps 2 and 4 add what they need and say so.
- `vitest.config.ts:22` is `include: ["test/**/*.{test,spec}.{js,ts}"]`. A `*.e2e.ts` file is invisible to it,
  which is the reason `playwright.config.ts:11-15` chose that suffix. The config comment paraphrases the pattern
  as `test/**{test,spec}.{js,ts}` (one slash short of the real one): if you touch that comment, name the pattern
  as the file has it.
- `git grep -n data-testid` reports two hits, both in `test/lib/Article/Article.test.ts:127`/`:135`, where a unit
  fixture renders its own markup. No tracked component today carries an e2e-ready test id, and this card is not
  the card that invents some.
- CI, measured from `.github/workflows/ci.yml` (75 lines): two jobs, `quality` (`name: Typecheck, unit tests, lint`,
  steps `npm ci` / `npm run check` / `npm run test:unit` / `npm run lint` / `npm run check:encoding`) and
  `build` (`name: Production build (Linux)`, `run: npm run build`). The trigger block is `push` to
  `[master, feature/s3-json-data-store]`, `pull_request` to `[master]`, and `workflow_dispatch`; there is **no
  `paths-ignore`**, and `concurrency.cancel-in-progress: true` (line 14) cancels a superseded run on the same
  ref. The `build` job's comment (lines 56-59) is the repo's own words on the Windows blocker: "this is the one
  gate that cannot pass on Windows, because @sveltejs/adapter-vercel maps dynamic routes with fs.symlinkSync and
  unprivileged Windows refuses it (EPERM) … ubuntu-latest is where Vercel itself builds, so this job mirrors
  production." AGENTS fact 19 quotes the same failure from this laptop.
- `node --version` on this machine is `v22.23.4`, and `package.json` declares `engines.node 22.x`. Node 22 ships
  `process.loadEnvFile`.

## The decisions this card owns

Two, both to be measured rather preferred into place.

### a. How the spec gets a key the server will accept

Playwright's own Node process does not inherit `.env.local`. Land this shape and no other, in
`playwright.config.ts`:

```ts
import { existsSync } from "node:fs";

// The spec and the dev server must resolve the same value; Kit reads it from $app/env/private, and
// Playwright's process does not inherit .env.local. Measure the precedence (step 2) before believing it.
if (!process.env.EDITOR_EDIT_KEY && existsSync(".env.local"))
  process.loadEnvFile(".env.local");
```

then give `webServer.env` the `EDITOR_EDIT_KEY` it resolved, and read `process.env.EDITOR_EDIT_KEY` in the spec. In
CI the value comes from the job's own `env:` block (step 4) and is a **test value written down in the open**, never
the deploy key.

**Decided on 2026-11-30, on the user's own words: "ok use a throwaway."** So shape it this way and no other: the
throwaway is a string `T19` invents (any random value that is not this project's, never copied from `.env.local`
and never copied from any deployment environment), carried as the Actions variable `EDITOR_EDIT_KEY` on
`feature/s3-json-data-store`, written into the CI job's `env:` block in the open, and mirrored in this laptop's
`.env.local` so local and CI resolve the same thing. It is public by design and grants nothing: the key the
site itself uses lives in the deployment's own environment settings, which this card does not read, does not
copy, and does not change, and AGENTS must record that separation so a later session does not mistake one for
the other. If the throwaway ever meets an editor it does not own, rotate the throwaway and not the deployment key.

Before the shape is trusted, measure which source Kit's private-env read resolves when parent process env and
`.env.local` disagree — `content.server.ts:109-112` says they used to resolve in the wrong order for
`process.env`, and this card needs to know what `webServer.env` is worth against a `.env.local` the app loads by
itself. Probe with the log the app already writes: `ENABLE_CONTENT_EDITOR=false npm run dev`, one request in, and
read which gate `session.server.ts:184` reports — `flag-off` means the parent's value won, `missing-edit-key` means
`.env.local`'s key is gone but its flag is not, `no-session` means both `.env.local` values won. Write the probe
output into the config comment in the file's own voice (a name, a date, what was seen).

### b. Whether the run is allowed to touch a bucket

This laptop's dev server is in `CONTENT_LIVE_SOURCE=s3` mode against `dev-data/`, and a page view writes
(fact 13). So the card decides the mode instead of inheriting it. Two candidate answers, and the card must pick one
it has measured:

- **Local-disk mode for the run.** Give `webServer.env` `CONTENT_LIVE_SOURCE: ""` — `src/env.ts:22`'s schema maps a
  trimmed empty value to `undefined`, and `content.server.ts:115` then answers false, so the run reads the tracked
  on-disk copies under `src/data/live/` and its page-view writes land in gitignored `src/data/history/`. Contact
  with a bucket: none. No user authorization needed.
- **Dev-root mode, authorized.** Leave the app in the mode `.env.local` puts it in and let the browser's page views
  write to `dev-data/` the way a dev click-through always has. That is a bucket mutation produced by running this
  card, and AGENTS' rule on bucket writes is the user's, not the card's: it needs the user's own words quoted in
  this card's invocation, and without them this card does not run that mode.

Whichever is chosen, **blank `AWS_ACCESS_KEY_ID`, `AWS_ACCESS_SECRET` and `AWS_BUCKET` in the same
`webServer.env` block** so a bucket write is impossible rather than merely unfashionable, and **do not blank
`CONTENT_S3_PREFIX`** — `content.server.ts:120-126` records that the store's default is `data`, and a run that lost
its prefix while keeping its credentials would be pointed at the production root. Then confirm it after the run:
`node --env-file=.env.local scripts/s3-inventory.mjs` before and after, and diff the `dev-data/` object counts. If
the count moved, the isolation did not hold, and the card stops and reports instead of quietly committing.

## Steps

1. Read the seam files named above, `playwright.config.ts` in full, and `.github/workflows/ci.yml` in full. Change
   none of the app. If this card turns out to need an app change, that is a new card with its own decision, not an
   edit to make here.
2. Measure the precedence probe (a) and choose the mode (b). Land the `playwright.config.ts` change: the
   `loadEnvFile` guard, `webServer.env`, and a comment naming what the probe printed and which mode was chosen, in
   the same measured voice the rest of that file's comments use. Re-read the file's header afterwards: it currently
   asserts a spec against :5173 writes the dev root. If the card chose local-disk mode, fix that sentence rather
   than leaving a comment that contradicts the config.
3. Discover the selectors before asserting them. `npm run dev`, then two requests — locked and unlocked, the
   unlocked one with the cookie carried by hand (`node --env-file=.env.local scratch/probe-lockout.mjs` and
   `scratch/probe-live-editor.mjs` did exactly that in an earlier session; both are gitignored scratch). Write down
   what each response actually renders. The card asserts **presence or absence of the editor affordance**, and its
   selector comes from those responses: starting at `src/routes/_modules/Header.svelte:122-124` (`{#if editorEnabled}`
   → `href="/layout/edit"`) and the per-page `editHref` each content page computes
   (`src/routes/+page.svelte:18`, `src/routes/the-souljuicer/[...aid]/+page.svelte:15`,
   `src/routes/terms-of-service/+page.svelte:11`, `src/routes/the-quintuplapus/[...aid]/+page.svelte:20`). If a
   page renders a visible `href`, assert the `href`; if the affordance has no `href`, assert the element, and say
   in the spec's comment which one was chosen and why. Do not add a `data-testid` to a component to make an
   assertion comfortable — the repo has two, both in a unit fixture (`git grep -n data-testid`).
4. Land `test/e2e/editor-gate.e2e.ts` — the name `testMatch: "**/*.e2e.ts"` already wants — with exactly three
   tests, named so a later run reads them as a chain:
   - `locked: a visitor with no session cookie renders no editor affordance`. `page.goto` one content page, assert
     the nav Edit link and the per-page edit link are absent. Assert on markup, not on form inputs: fact 14 measured
     that editor form inputs render empty in server HTML, so an input-shaped assertion is not evidence.
   - `rejected: a wrong edit key mints no session`. Fill `#editKey` with the deliberately false value the config
     supplies, submit, expect `role="alert"` text `That edit key was not accepted.` (word-for-word with
     `+page.server.ts:36` and with the unit pins), expect the response status to be 401, and expect
     `page.context().cookies()` to contain no `editor_session`. A wrong key does not stay in the jar.
   - `unlocked: the key the server accepts mints the session, and the Edit link appears`. Fill the accepted value,
     submit, follow the 303 to `/poems`, then read the browser's own `Set-Cookie` response for this one response:
     assert `Path=/`, `HttpOnly`, `SameSite=Lax` and **no `Secure` attribute on a dev-server run** — the last one
     is `isSecureRequestDefault()`'s DEV branch (`:117-126`) measured through a browser rather than through a
     unit-test option list, and it is the attribute that makes the whole local chain possible. Then assert the
     cookie is present in `page.context().cookies()` by name, and re-`goto` the page from test one and assert the
     affordance is now there.
     Assert nothing about the cookie's contents: `httpOnly` means page script cannot read them, AGENTS says nothing
     about asserting them, and `context.cookies()` reporting a value is not a thing this card gets to expose.
     No `?/save`, no `?/release`, no `?/delete`, no editor form submission, no history-dialog click-through. That is
     the unit suites' ground, and a browser suite writing a draft is a content change this card has no authorization
     to make.
5. Land the CI job in `.github/workflows/ci.yml`, as a third job with id `e2e` and
   `name: Playwright end-to-end (Linux)` after `build`: `ubuntu-latest`, `actions/checkout@v4`,
   `actions/setup-node@v4` with `node-version: 22`
   and `cache: npm`, `npm ci`, `npx playwright install --with-deps chromium`, `npm run test:e2e`, `needs: quality`
   (the measured id of the first job, not a name you liked), and an `env:` block carrying the values steps 2 and 4
   chose — including the written-down throwaway `EDITOR_EDIT_KEY` decided in (a) and the isolation values. Say in the
   job's comment
   that CI has no `.env.local` and no S3 credentials, so on CI the isolation is the default and this laptop is the
   one that has to be told. Both jobs run on `push` to `feature/s3-json-data-store` and on a PR to `master`, and
   there is no `paths-ignore` to soften that: a push to a card-doc file runs the browser job too, and
   `concurrency.cancel-in-progress` (line 14) means a fix pushed while CI is mid-run cancels the older run. Keep
   the `build` job's existing comment (lines 56-59) readable when the file is reordered.
6. Gate, in this order: `npx prettier --write AGENTS.md playwright.config.ts .github/workflows/ci.yml
test/e2e/editor-gate.e2e.ts` then `npx prettier --check .`; `npx eslint .` (today it exits 0 at **0 errors / 0
   warnings** — fact 16 records the five held warnings fixed in source, so a new warning is this card's
   regression, not background noise); `npx vitest run` (**must still measure 72 files / 1119 tests**: the new
   `test/e2e/editor-gate.e2e.ts` must not be collected, which is confirmed by the number staying what it is —
   fact 16's warning applies here: vitest 5.1.0 treats positional arguments as substring filters, so name no files
   at all here and read the file count); `npx svelte-check --tsconfig ./tsconfig.json` at 0/0, and if anything you
   touched is a load signature, `npx svelte-kit sync` first (fact 16's stale-`proxy+*.ts` trap). Run vitest
   **alone** — fact 16 records an unreproducible 1-failed-of-1119 run whose only difference from the clean runs was
   starting beside a concurrent typecheck.
7. Run the browser suite twice: `npm run test:e2e`, then each test on its own (`npx playwright test -g "rejected"`,
   `-g "unlocked"`, and `-g "locked"`) to prove the chain does not depend on an earlier test's left-over cookie.
   Then do the step-2b inventory diff. Report the timings you actually saw against the 11.9s measurement
   `playwright.config.ts` already carries, and say whether `webServer` restarted between runs.
8. Update AGENTS.md fact 15 with what the landed suite now measures: the file name, the three test names, what the
   run does **not** do (no bucket contact — name the before/after counts), what CI now runs and on which triggers,
   and the mode the run resolved. Fact 19 is where the Windows build story lives and does not need re-writing for
   this card. Keep the measured tone; the fact's value is that a later agent re-measures it instead of re-quoting
   it.

## What this card does not touch

- `src/lib/editing/**`, `src/routes/**`, `vitest.config.ts`, `vite.config.ts`, `package.json`, `scripts/**`,
  `src/data/**`, `eslint.config.js` (installed and at its real levels since 2026-11-30 — fact 16).
  `playwright.config.ts` and `.github/workflows/ci.yml` are this card's to edit, and only in the ways above.
- No `--apply` on any script, no PUT, no GET, no DELETE, no `cp`, no `rm`, no bucket lifecycle. The only bucket
  contact allowed is `scripts/s3-inventory.mjs`, read-only, before and after the run.
- Anything under `src/data/history/`, and the seven repaired `poems/*.json` snapshots in particular (fact 18:
  repaired 2026-11-30, gitignored, never committed, and `test/lib/upload-history-tiny.test.ts` pins the dry-run
  numbers that describe them). Do not re-repair, tidy, rename or delete them.
- No `npm run build` on this laptop, and no attempt to make one work. Fact 19 measures it end to end: `vite build`
  reaches "Generating serverless function" and then `adapter-vercel` 7.0.2's `fs.symlinkSync` (`index.js:316`)
  fails with `EPERM` in this shell; `whoami /priv` shows no `SeCreateSymbolicLinkPrivilege`; the token is Medium
  Mandatory Level with `BUILTIN\Administrators` deny-only; `AppModelUnlock` has no value; hardlinks work and
  symlinks do not; the adapter's own env reads are `VERCEL_SKEW_PROTECTION_ENABLED` and `VERCEL_DEPLOYMENT_ID` and
  neither turns the symlinks off; Docker CLI 28.0.4 exists with a `docker-desktop` WSL distro but its Linux engine
  is not running (`docker info` dies on a missing `//./pipe/dockerDesktopLinuxEngine`). The three ways out —
  an elevated shell, Developer Mode, a started Docker Desktop — are the user's to run, are not measured here, and
  are not this card's fix. CI's `build` job is the build gate. Do not let a "make the build work so I can preview"
  instinct turn this card into a second card.
- No page-smoke suite, no extra chromium project, no `webServer` pointed at `npm run preview` (that needs the build
  above), no change to `testMatch`, no `*.spec.ts` file in `test/e2e/` (see the config's `:11-15` comment and
  `vitest.config.ts:22`), no `workers`/`projects` block invented without a measured reason to want one.
- No new npm dependency. `npx playwright install` is not one: it downloads a browser into
  `C:\Users\chris\AppData\Local\ms-playwright\`, which the user authorized on 2026-11-29 for this branch, and CI
  installing its own browsers is the pattern the `build` job's comment already establishes for CI images.
- Facts 1-14 and 16-19 are not this card's to rewrite. If the run moves something fact 15 or 16 quotes, update
  that fact and name the run that moved it.

## Handoff text to write after committing

> `T19` ran `NN commit`. `test/e2e/editor-gate.e2e.ts` exists — locked / rejected / unlocked — `npm run test:e2e`
> exits 0 here, and CI has a third job that runs it. Quote: the precedence probe output, which mode the run
> resolved, the before/after `dev-data/` object counts, the timings, and the `EDITOR_EDIT_KEY` test value used (a
> test value, named as one). If the before/after counts moved, say so loudly rather than committing quietly. Fact
> 15 updated with the landed suite; facts 16 and 19 otherwise untouched unless the run moved them. `test/e2e/`
> contains one spec, and page smoke tests are **not** owed here — that decision is in AGENTS' Decisions section.
> **`T16`, `T11`, `T12` remain, in that order.** Next session: `/pi "/ca-t16"`.

## Commit

`test(e2e): land the first Playwright spec - the editor gate through a real Cookie jar - and the CI job that runs it`

with the precedence probe quoted, the mode chosen and how it was confirmed, the three timings, the written-down
test key named as a test key, and the before/after inventory counts. `git push origin feature/s3-json-data-store`.
Append ≤5 lines to `docs/handoffs/PROGRESS.md` and **stop**.
