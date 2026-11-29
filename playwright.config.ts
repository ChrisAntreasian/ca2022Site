import type { PlaywrightTestConfig } from "@playwright/test";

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
// machine can start and no CI on this branch can start either. A dev run also matches what the click-through
// cards need: `.env.local` sets `CONTENT_S3_PREFIX=dev-data`, so a spec driven against :5173 reads and writes
// the dev root and never the root a public page reads. Production-mode coverage is a CI card, not this one.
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
// The gap a card map should not paper over: a `page` fixture cannot run yet. Measured failure -
// "browserType.launch: Executable doesn't exist at
// C:\Users\chris\AppData\Local\ms-playwright\chromium_headless_shell-1248\...\chrome-headless-shell.exe" -
// because the machine holds chromium 1194, 1208 and 1243 from other Playwright installs and 1.64.1 wants 1248.
// The first real spec needs `npx playwright install chromium`, which is a ~100 MB download rather than an npm
// dependency, and AGENTS.md's dependency rule says nothing about it. It is the user's call to authorize, not a
// card's to make on its own, and it is recorded in AGENTS.md fact 15.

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
  },
};

export default config;
