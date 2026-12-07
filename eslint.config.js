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
      // Local env files hold real credentials and must never be committed or linted. `.env.example`
      // is the exception: it carries names only, so a new checkout knows what to fill in. The `**/`
      // form matches nested copies too, which a bare pattern at the repo root does not.
      "**/.env",
      "**/.env.local",
      "**/.env.*",
      "!.env.example",
      "**/!.env.example",
      "pnpm-lock.yaml",
      "package-lock.json",
      "yarn.lock",
      // `scratch/` is gitignored on purpose: the click-through probes a card runs by hand live there and are
      // never committed, so `eslint .` must not read them as repo code. They are also the only thing
      // `npm run lint` has ever reported from a whole-repo run - 21 errors of unused-import and `any` noise in
      // probe scripts that were measuring behavior, not shipping it.
      "scratch/",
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
  // `eslint-plugin-svelte` supplies the parser and the rule set for `.svelte` files. Flat config order is the
  // whole trick: the plugin's blocks are appended *after* the JS/TS blocks so its parser wins for `.svelte`,
  // and `flat/prettier` is appended after `flat/recommended` so every formatting rule Prettier disagrees with
  // is switched off rather than argued with. `prettier --check .` decides layout; eslint decides code.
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
  // Three rules whose every remaining site needs a source rewrite that deserves its own ticket, switched
  // off deliberately. AGENTS.md's fact 16 carries the debt ledger.
  {
    rules: {
      // Every site is a site-absolute path ("/poems/edit/…") or a `goto()` on one. Converting to
      // `resolve()`/`$derived`-relative navigation is a repo-wide change to how the site routes and
      // re-renders.
      "svelte/no-navigation-without-resolve": "off",
      // Most sites are the entry lists of the editor pages. A keyed `{#each}` changes which component
      // state survives a reorder, and the editor lists have ids a snapshot restore can hand twice - a
      // duplicate `key` is a render error, not a lint error.
      "svelte/require-each-key": "off",
      // The rule wants `$state` + `$effect` replaced by writable `$derived`, which is a rewrite of the
      // `isDirty` / `requestNavigation` seam in `EditorShell.svelte`. Off by decision, not by omission.
      "svelte/prefer-writable-derived": "off",
    },
  },
  // Gotcha for whoever types a route load: `npx svelte-check` reads the generated proxy copies in
  // `.svelte-kit/types/src/routes/proxy+*.ts`, and only `npm run dev`, `npm run build` or
  // `npx svelte-kit sync` rewrite them. A stale copy makes a correct `+layout.server.ts` type change look
  // like a type error in `+layout.svelte`. Run `npx svelte-kit sync` after touching a load signature.
];
