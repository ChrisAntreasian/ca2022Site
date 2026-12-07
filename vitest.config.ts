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
     * Isolation must stay ON: with `isolate: false` several files share one worker's module graph, and files that
     * mock modules at module scope without `vi.resetModules()` then leak - a cached app module can keep the first
     * file's mock while a later file in the same worker gets an unmocked copy of the same specifier. Several suites
     * in this repo mock `#lib/s3` and `$app/env/private` that way, so the failures depend only on worker count and
     * file ordering; isolated runs are stable at any worker count.
     *
     * Do not switch the pool to `threads` either: `process.chdir` is process-global, so the files that chdir to a
     * sandbox (`dataStore.mirror.test.ts`, `editor-view-baseline.test.ts`) compete for the cwd in one thread no
     * matter what `isolate` says. The default `forks` pool keeps those sandboxes honest.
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
