import { defineConfig } from "vitest/config";
import { sveltekit } from "@sveltejs/kit/vite";

export default defineConfig({
  plugins: [sveltekit()],
  resolve: {
    // "browser" first so Svelte resolves its client build; happy-dom cannot run the server one.
    conditions: ["browser"],
  },
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./test/setup.ts"],
    include: ["test/**/*.{test,spec}.{js,ts}"],
    // Isolation must stay ON (module-scope mocks leak across files in a shared worker), and the
    // default forks pool must stay: process.chdir is process-global, so the chdir'ing suites
    // compete for the cwd under the threads pool.
    isolate: true,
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
