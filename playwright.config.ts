import { existsSync } from "node:fs";

import type { PlaywrightTestConfig } from "@playwright/test";

// The spec and the dev server must resolve the same EDITOR_EDIT_KEY; Kit reads it from $app/env/private,
// where the parent process's env wins over .env.local, so the value is loaded explicitly here.
if (!process.env.EDITOR_EDIT_KEY && existsSync(".env.local"))
  process.loadEnvFile(".env.local");

// `testDir` is required: without it Playwright searches the repo from the working directory, collects the
// vitest suites under `test/**/*.test.ts` as specs, and fails on them (their module-scope mocks are not
// initialized under a Playwright runner).
//
// `testMatch` is `*.e2e.ts`, not the customary `*.spec.ts`, because vitest.config.ts's include pattern is
// `test/**{test,spec}.{js,ts}`: a `.spec.ts` file in this directory would be collected by BOTH runners -
// Playwright driving it in a browser, vitest trying to run it in happy-dom, where Playwright's fixtures
// don't exist. The suffix keeps the two suites separate by filename.
//
// `webServer` is the dev server, not `npm run build && npm run preview`: the production build fails on
// Windows without Developer Mode (`adapter-vercel` needs symlink privileges), so the dev server is the only
// option that works everywhere this suite runs.
//
// `webServer.env` forces local-disk mode (`CONTENT_LIVE_SOURCE: ""`, which src/env.ts's schema trims to
// unset) and blanks the three AWS names, so a browser run cannot write to any bucket even though
// `.env.local` otherwise puts the dev server in S3 mode. `CONTENT_S3_PREFIX` is deliberately NOT blanked:
// the store's default is `data`, and a run that lost its prefix while keeping credentials would point at
// production's root.
//
// `use.baseURL` is required, not decoration: Playwright does not derive it from `webServer.url`, so a spec
// that calls `page.goto("/")` fails with "Invalid URL" without it.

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
      // not in a checkout).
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
