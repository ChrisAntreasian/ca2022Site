import { defineConfig } from "vitest/config";
import { sveltekit } from "@sveltejs/kit/vite";

export default defineConfig({
  plugins: [sveltekit()],
  /**
   * Svelte's package exports resolve `default` (and therefore bare `node`) to `src/index-server.js`, so a
   * happy-dom run imports the server build. Component rendering then dies with `lifecycle_function_unavailable`
   * - the stack shows `Module.mount -> svelte/src/index-server.js` - because mount is a no-op stub there.
   * Requesting "browser" first makes Svelte resolve `src/index-client.js`, which is what happy-dom can run.
   *
   * This only affects condition ordering: 483 tests across 48 files pass identically with it, and it is what
   * lets `test/routes/component-integration.test.ts` load at all.
   */
  resolve: {
    conditions: ["browser"],
  },
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./test/setup.ts"],
    include: ["test/**/*.{test,spec}.{js,ts}"],
    /**
     * Isolation is ON, and it is written out rather than left to the default because switching it off is the mistake
     * this line used to be. Card `T20` (2026-11-30) is the card that measured its way back here.
     *
     * The claim this comment used to make - that `isolate: false` is "safe for this suite because every file that
     * mocks modules calls `vi.resetModules()` in `beforeEach`, ... and no test file shares module state with
     * another" - is measured false on both halves. AGENTS fact 20's own count says **13** mocking files never call
     * `vi.resetModules()`, and a scratch probe (since deleted, as AGENTS requires of probes) showed the app module
     * under test keeping another file's mock of `#lib/s3` while a freshly-collected file got an unmocked copy of
     * the same specifier. What `isolate: false` buys is exactly the sharing those measurements say is dangerous:
     * several files in one worker, sharing one module graph.
     *
     * What that costs and what it protects against, measured 2026-11-30 on a 32-CPU machine (AGENTS fact 21):
     * - unisolated, default worker count: 73 files / 1125 tests green in 11.17s - and green only because 32 CPUs
     *   give ~31 workers for 73 files, which is wide enough apart that the collision does not land;
     * - unisolated at `--maxWorkers=4`, the shape a 4-vCPU CI runner runs: **5 files / 49 tests red of 1125**;
     * - unisolated and `--no-file-parallelism`, the pair reproducer: **32 of 64** or **3 of 64**, unstable;
     * - isolated: 73 / 1125 green in 19.82s, `--maxWorkers=4` green, `--maxWorkers=2` green, the pair's
     *   `--no-file-parallelism` shape green 64 of 64.
     * The price is about 8.7s on this machine, paid for a suite that stops depending on how many CPUs it happens to
     * have. CI is the reason to pay it: CI is red at HEAD on both jobs (fact 21), and the CI unit-test shape is the
     * one configuration that was red locally at four workers.
     *
     * The original reason for `isolate: false` was the per-file `happy-dom` startup named above - 46 creations,
     * about half the suite's tracked time - which pushed slow files against the default 5s per-test timeout. With
     * isolation back on, that startup cost is back too (measured in the durations above), but it does not bring the
     * timeout failures with it: the isolated full suite was run three times on 2026-11-30 with no timeout raised,
     * no retry and no test near the 5s ceiling. The honest reading is that the ceiling this line was added to
     * dodge was never the ceiling isolation-on could not survive.
     *
     * One more warning while the config is being edited: isolation alone does not make the `threads` pool safe.
     * `--pool=threads --isolate` is red, and red on exactly the two files that `process.chdir`
     * (`test/lib/dataStore.mirror.test.ts:137,141` and `test/lib/editor-view-baseline.test.ts:345,349`) - `chdir`
     * is process-global, so two chdir-ing files in one thread compete for the cwd no matter what `isolate` says.
     * The default `forks` pool is part of what keeps those two files' sandboxes honest.
     */
    isolate: true,
    /**
     * `Article.test.ts` and `Gallery.test.ts` are excluded because rendering those components standalone is
     * not currently possible, not because the runner chose wrong:
     *
     * - Both read layout context. `src/routes/+layout.svelte:32` calls `setContext(contextHeightKey, ...)`,
     *   and `Article.svelte:42` / `Gallary/Article.svelte:92` destructure `getHeaderHeight` from it. Rendering
     *   the component alone gives no layout ancestor, so `getContext()` returns undefined and the render throws
     *   `Cannot destructure property 'getHeaderHeight' of 'getContext(...)' as it is undefined`. A test wrapper
     *   that calls `setContext` first is required before either can run.
     * - `Article.svelte:172` renders `svelte-exmarkdown@5.0.2`, whose bundled `dist/Renderer.svelte` throws
     *   `Cannot read properties of undefined (reading 'p')` from its own `resolveComponent(map, ...)` under
     *   Vitest. That is inside the dependency's bundle, so fixing it needs a separate investigation.
     *
     * `component-integration.test.ts` is NOT excluded: it imports no component and passes once Svelte resolves
     * to the client build (see the `resolve.conditions` note above). It was previously listed here for no
     * reason and therefore ran nowhere.
     */
    exclude: ["test/**/Gallery.test.ts", "test/**/Article.test.ts"],
    coverage: {
      reporter: ["text", "json", "html"],
      exclude: [
        "node_modules/",
        "test/",
        "**/*.d.ts",
        "**/*.config.*",
        "build/",
        ".svelte-kit/",
      ],
    },
  },
});
