import { existsSync } from "node:fs";

import type { PlaywrightTestConfig } from "@playwright/test";

// Kit reads EDITOR_EDIT_KEY from $app/env/private, where the parent process's env wins over .env.local.
if (!process.env.EDITOR_EDIT_KEY && existsSync(".env.local"))
  process.loadEnvFile(".env.local");

// testDir + the `*.e2e.ts` suffix keep the two runners apart: without testDir Playwright collects the
// vitest suites as specs, and a `*.spec.ts` here would be collected by both runners.

const config: PlaywrightTestConfig = {
  testDir: "./test/e2e",
  testMatch: "**/*.e2e.ts",
  use: {
    // Required, not decoration: Playwright does not derive it from webServer.url, so page.goto("/")
    // fails with "Invalid URL" without it.
    baseURL: "http://localhost:5173",
  },
  webServer: {
    // The dev server, not `npm run build && npm run preview`: the production build fails on Windows
    // without Developer Mode (adapter-vercel needs symlink privileges).
    command: "npm run dev",
    url: "http://localhost:5173",
    timeout: 120_000,
    env: {
      // Same value the spec reads from process.env, so a spec-driven unlock posts the key the
      // running server will actually verify.
      EDITOR_EDIT_KEY: process.env.EDITOR_EDIT_KEY ?? "",
      // Local-disk mode for the run, and the three AWS names blanked so a bucket write is impossible.
      // CONTENT_S3_PREFIX is deliberately NOT blanked: a run that lost its prefix while keeping
      // credentials would point at production's root.
      CONTENT_LIVE_SOURCE: "",
      AWS_ACCESS_KEY_ID: "",
      AWS_ACCESS_SECRET: "",
      AWS_BUCKET: "",
    },
  },
};

export default config;
