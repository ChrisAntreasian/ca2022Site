import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";
import svelte from "eslint-plugin-svelte";

const nodeAndBrowser = { ...globals.browser, ...globals.node };

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    // Global ignores - the contents of the deleted `.eslintignore`, which
    // ESLint 9 no longer reads. Without these, `eslint .` lints Kit's
    // generated output and every build/test artifact on disk.
    ignores: [
      ".DS_Store",
      "node_modules",
      "build/",
      ".svelte-kit/",
      "package/",
      ".vercel/",
      ".output/",
      "coverage/",
      "test-results/",
      // Local env files hold real credentials: never commit or lint them. `.env.example` is the
      // names-only exception; the `**/` form also matches nested copies.
      "**/.env",
      "**/.env.local",
      "**/.env.*",
      "!.env.example",
      "**/!.env.example",
      "pnpm-lock.yaml",
      "package-lock.json",
      "yarn.lock",
      // `scratch/` is gitignored: the probes a card runs by hand live there, never committed.
      "scratch/",
      // `.worktrees/` holds per-ticket worker checkouts (ticket-manager skill,
      // 2026-12-06). Gitignored too, but ESLint 9+ flat config does not read
      // `.gitignore` — measured: `eslint .` descended into `.worktrees/probe/`
      // and reported its files. This entry is what keeps that from recurring.
      ".worktrees/",
      "**/*.clickthrough.ts",
    ],
  },
  { files: ["**/*.{js,mjs,cjs,ts}"] },
  { languageOptions: { globals: nodeAndBrowser } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // CommonJS tooling is not TS or ESM code: `require`/`module`/`__dirname`
    // are its normal shape, so `no-undef` and the TS `no-require-imports`
    // rule must not apply to it.
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },

  // ---- .svelte files -----------------------------------------------------------
  // Flat config order is the trick: the plugin's blocks come after the JS/TS blocks so its
  // parser wins for `.svelte`, and `flat/prettier` switches off rules Prettier disagrees with.
  ...svelte.configs["flat/recommended"],
  ...svelte.configs["flat/prettier"],
  {
    // `<script lang="ts">` inside a component is parsed by svelte-eslint-parser, which then needs the TS
    // parser for the script content itself.
    files: ["**/*.svelte"],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: [".svelte"],
      },
      globals: nodeAndBrowser,
    },
  },

  // ---- repo-scale rule debts --------------------------------------------------
  // Rules whose every remaining site needs a source rewrite that deserves its own ticket, switched
  // off deliberately.
  {
    rules: {
      // Every site is a site-absolute path or a `goto()` on one; converting to `resolve()`-relative
      // navigation is a repo-wide routing change, not a lint fix.
      "svelte/no-navigation-without-resolve": "off",
    },
  },
  // `svelte/prefer-writable-derived` is off only for the ten sites ticket 037 could not convert
  // without a behavior change (measured 2026-12-20): the `writable_derived` rune the rule asks for
  // exists in no Svelte release from 5.25.0 through 5.63.0 (the installed 5.57.3, the lockfile's
  // 5.60.2 and the newest 5.63.0 all lack it), and the rule's own fix — `$derived` plus effect
  // removal — cannot take a `bind:` ("Cannot bind to constant"), which all nine editor pages use on
  // their draft mirror, and would break `EditorShell.svelte`'s saved-notice dismissal across a
  // dismiss → navigate → save-again cycle. The rule stays on everywhere else.
  {
    files: [
      "src/routes/landing/edit/*/+page.svelte",
      "src/routes/layout/edit/+page.svelte",
      "src/routes/poems/edit/*/+page.svelte",
      "src/routes/terms-of-service/edit/+page.svelte",
      "src/routes/web-experience/edit/*/+page.svelte",
      "src/routes/lego-mocs/edit/*/+page.svelte",
      "src/routes/the-cloud-magician/edit/*/+page.svelte",
      "src/routes/the-cloud-magician/prelims/edit/*/+page.svelte",
      "src/routes/the-souljuicer/edit/*/+page.svelte",
      "src/lib/editing/core/EditorShell.svelte",
    ],
    rules: { "svelte/prefer-writable-derived": "off" },
  },
  // `svelte-check` reads the generated proxy copies in `.svelte-kit/types/`; run
  // `npx svelte-kit sync` after touching a load signature.
];
