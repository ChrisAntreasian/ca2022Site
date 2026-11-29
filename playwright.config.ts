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
// finds no `*.spec.ts` and `npx playwright test --list` reports none - which is why AGENTS.md fact 15 used to
// describe "16 specs in test/e2e" and cannot any more. `webServer` is left untouched on purpose: switching
// from `npm run build && npm run preview` (a production preview on :4173) to `npm run dev` (a dev server on
// :5173) decides *which build an e2e suite tests*, and nothing in this repo can answer that while the suite
// holds no tests. AGENTS.md's `npm run build` ban is the other half of the same fact - a build-and-preview
// run is not something this laptop can do, because `adapter-vercel` uses symlinks and Windows without
// Developer Mode dies with `EPERM` - so whoever writes the first spec answers both halves. Recorded in
// AGENTS.md fact 15.

const config: PlaywrightTestConfig = {
  testDir: "./test/e2e",
  testMatch: "**/*.e2e.ts",
  webServer: {
    command: "npm run build && npm run preview",
    port: 4173,
  },
};

export default config;
