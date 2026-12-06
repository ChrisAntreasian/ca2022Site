import { existsSync } from "node:fs";

import type { PlaywrightTestConfig } from "@playwright/test";

// The spec and the dev server must resolve the same value; Kit reads EDITOR_EDIT_KEY from $app/env/private,
// and Playwright's own process does not inherit .env.local. The precedence was measured on 2026-12-05 before
// believing any of this: `ENABLE_CONTENT_EDITOR=false npm run dev` logged `[editor] Edit link hidden: flag-off`
// for a request, so the parent process's env wins over .env.local for $app/env/private reads on this Kit 3. A
// second probe with `CONTENT_LIVE_SOURCE=""` and the AWS names blanked served `/` and `/terms-of-service` at
// 200 - local-disk mode, no bucket - which is what webServer.env below forces.
if (!process.env.EDITOR_EDIT_KEY && existsSync(".env.local"))
  process.loadEnvFile(".env.local");

// Card T17 put `testDir` and `testMatch` here, and that is the whole reason `npm test` stopped being a
// vitest crash. Before this file had only `webServer`: with no `testDir`, Playwright searched the repo from
// the working directory, found the vitest suites under `test/**/*.test.ts`, tried to load them as Playwright
// specs, and died on them - "Vitest mocker was not initialized in this environment. vi.queueMock() is
// forbidden." then "Error: No tests found" (measured again on 2026-11-29 with `npx playwright test --list`
// before this file changed, and measured again after it). Scoping the search to `test/e2e` means a Playwright
// run can never reach a vitest file, so the mocker error cannot recur from this direction either.
//
// `testMatch` is `*.e2e.ts`, not the customary `*.spec.ts`, for a reason that has to be written down:
// vitest.config.ts's own include pattern is `test/**{test,spec}.{js,ts}`, so a Playwright spec named
// `poems.e2e.spec.ts` in this directory would be collected by BOTH runners - Playwright driving it in a
// browser, vitest trying to run the same file in happy-dom, where `test/page` fixtures don't exist. A suffix
// neither runner claims separates the two suites by filename instead of by a config argument nobody reads.
//
// As of 2026-11-29 `test/e2e` holds zero spec files: the repo has no Playwright specs at all - `git ls-files`
// finds no `*.spec.ts` and `npx playwright test --list` reports `Total: 0 tests in 0 files` - which is why
// AGENTS.md fact 15 used to describe "16 specs in test/e2e" and cannot any more.
//
// `webServer` is `npm run dev` on :5173, which the user decided on 2026-11-29: "i guess we can just do npm
// run dev unless there is a compeling resaon otherwise". There is one reason worth naming against that, and it
// is a reason to keep the dev server rather than argue with it: `npm run build && npm run preview` is not a
// run this laptop can do at all. AGENTS.md bans `npm run build` here because `adapter-vercel` uses symlinks
// and Windows without Developer Mode dies with `EPERM`, so the old config named a server nothing on this
// machine can start and no CI on this branch can start either.
//
// What a browser run writes changed on 2026-12-05 (card T19), and the sentence this comment used to carry -
// "a spec driven against :5173 reads and writes the dev root" - is gone with it. `.env.local` puts the dev
// server in S3 mode against `dev-data/`, and a page view can be a write, so the run no longer inherits that:
// `webServer.env` forces local-disk mode (`CONTENT_LIVE_SOURCE: ""`, which src/env.ts's schema trims to
// unset) and blanks the three AWS names so a bucket write is impossible rather than merely unfashionable.
// `CONTENT_S3_PREFIX` is deliberately NOT blanked - the store's default is `data`, a run that lost its
// prefix while keeping credentials would point at production's root. Confirmed read-only before and after
// the first suite run with `scripts/s3-inventory.mjs`: the `dev-data/` object count did not move.
//
// `url` rather than `port`, plus an explicit `use.baseURL`, is where this paragraph gets measured instead of
// guessed. Three throwaway Playwright runs under `scratch/` (gitignored, not part of the suite) measured it on
// 2026-11-29, on the repo's Playwright 1.64.1 against a SvelteKit 2.5.1 dev server:
//
// - `webServer.url: "http://localhost:5173"` starts `npm run dev` and waits for it, and a `request` fixture got
//   200 for `/` and for `/the-souljuicer`. Playwright started the server and shut it down again.
// - `use.baseURL` is required, not decoration. A run with `webServer.url` set and no `use.baseURL` failed with
//   "TypeError: apiRequestContext.get: Invalid URL" - Playwright 1.64.1 does not derive `use.baseURL` from
//   `webServer.url`, so a spec that does `page.goto("/")` would fail before it ever reached the app.
// - A second throwaway run using `port: 5173` instead of `url` also passed (1 passed, 5.1s), so a port-named
//   wait is not broken here after all. What is broken on this laptop is the dev server's own bind: `netstat`
//   reports `TCP [::1]:5173 LISTENING` and `curl -4 http://127.0.0.1:5173/` answers 000, which is why plain
//   curl against IPv4 fails while Playwright's wait succeeds. `url` is kept because it names the address the
//   server answers on and because it is the same string as `use.baseURL`, not because `port` was measured to fail.
//
// The gap a card map should not paper over was this: a `page` fixture could not run. Measured failure -
// "browserType.launch: Executable doesn't exist at
// C:\Users\chris\AppData\Local\ms-playwright\chromium_headless_shell-1248\...\chrome-headless-shell.exe" -
// because the machine holds chromium 1194, 1208 and 1243 from other Playwright installs and 1.64.1 wants 1248.
// That gap is closed: `npx playwright install chromium` ran on 2026-11-29 on the user's authorization ("I am
// authorizing the chromium playwright install"), chromium 1248 and chromium_headless_shell-1248 landed in
// `C:\Users\chris\AppData\Local\ms-playwright\`, and a throwaway `page`-fixture spec under `scratch/` (gitignored,
// never committed) measured `page.goto("/the-souljuicer")` at 200 with `h1` visible, 1 passed in 11.9s, dev server
// shut down afterwards with nothing left on :5173. AGENTS.md fact 15 carries those numbers.
//
// The other half of the gap closed on 2026-12-05 too: card T19 landed the first spec,
// `test/e2e/editor-gate.e2e.ts`, and with it the answer to how a spec obtains `EDITOR_EDIT_KEY`. The dev
// server has it - `.env.local` carries it, and `src/env.ts` + `defineEnvVars` read it at runtime through
// `$app/env/private`, which is why `src/lib/editing/core/session.server.ts:177` can warn "Vite reads .env files
// only at startup". Playwright's own Node process does not inherit it, so the `loadEnvFile` guard above hands
// the runner the value, `webServer.env` hands the dev server the same value, and the spec reads
// `process.env.EDITOR_EDIT_KEY`. The value on this branch is the throwaway T19 invented (decided 2026-11-30:
// "ok use a throwaway") - it is a test value written down in the open in `.github/workflows/ci.yml`, never a
// deployment key, and the deployment's own key is in the deployment's environment settings, which nothing in
// this repo reads or copies.

const config: PlaywrightTestConfig = {
  testDir: "./test/e2e",
  testMatch: "**/*.e2e.ts",
  use: {
    baseURL: "http://localhost:5173",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    timeout: 120_000,
    env: {
      // The same value the spec reads from process.env, so a spec-driven unlock posts the key the running
      // server will actually verify. On CI this resolves from the job's own env block instead (.env.local is
      // not in a checkout); the precedence probe above is why passing it here works at all.
      EDITOR_EDIT_KEY: process.env.EDITOR_EDIT_KEY ?? "",
      // Local-disk mode for the run: src/env.ts's schema trims an empty CONTENT_LIVE_SOURCE to unset, so
      // the dev server reads the tracked src/data/live/ copies and any page-view write lands in gitignored
      // src/data/history/ instead of the dev-data bucket. The three AWS names are blanked so a bucket write
      // is impossible even if the mode flag were wrong. CONTENT_S3_PREFIX is deliberately left alone: the
      // store's default root is "data", and a run that lost its prefix while keeping credentials would be
      // pointed at production's objects.
      CONTENT_LIVE_SOURCE: "",
      AWS_ACCESS_KEY_ID: "",
      AWS_ACCESS_SECRET: "",
      AWS_BUCKET: "",
    },
  },
};

export default config;
