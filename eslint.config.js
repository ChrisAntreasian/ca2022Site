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

  // ---- .svelte files, added by card T17 -------------------------------------
  // Until now `eslint .` reported nothing for a `.svelte` file: the config had no rule set that matched
  // them, so 54 tracked components were silently unlinted. `eslint-plugin-svelte` 3.24.1 (dev-only, the user
  // authorized it) supplies the parser and the rule set. Flat config order is the whole trick: the plugin's
  // blocks are appended *after* the JS/TS blocks so its parser wins for `.svelte`, and `flat/prettier` is
  // appended after `flat/recommended` so every formatting rule Prettier disagrees with is switched off
  // rather than argued with. `prettier --check .` decides layout; eslint decides code.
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

  // ---- card T17 debt ledger -------------------------------------------------
  // `npx eslint .` measured 88 problems across 29 files the moment `.svelte` files started being linted.
  // This card dealt with all 88: 13 fixed in source (3 `no-useless-mustaches`, 7 `no-unused-vars`, 3
  // `no-explicit-any`), 2 left in place with an in-source `eslint-disable` naming why (the two write-only
  // `$state` values in `src/lib/Article/Shell.svelte` and `src/lib/Fullscreen/index.svelte`), 5 kept visible
  // as warnings through the file-scoped carve-outs below, and 68 switched off as the three repo-scale rules
  // whose every site needs a source rewrite this card is not allowed to attempt. `npx eslint .` now reports
  // 0 errors / 5 warnings. AGENTS.md fact 16 carries the same ledger with the counts.
  {
    rules: {
      // 51 sites in 25 files, measured 2026-11-29. Every one is a site-absolute path ("/poems/edit/…") or a
      // `goto()` on one; `src/lib/history.ts:26` is even a `.ts` file the rule reached. Turning to
      // `resolve()`/`$derived`-relative navigation is a repo-wide change to how the site routes and
      // re-renders, which is a card of its own - not something a lint card smuggles in.
      "svelte/no-navigation-without-resolve": "off",
      // 10 sites, 6 of them the entry lists of the editor pages cards T11/T12/T16 are about to edit. A keyed
      // `{#each}` changes which component state survives a reorder, and the editor lists have ids a snapshot
      // restore can hand twice - a duplicate `key` is a render error, not a lint error. Fix it on a card that
      // can test the reorder, not on one that only reads counts.
      "svelte/require-each-key": "off",
      // 7 sites: `EditorShell.svelte:47` plus the six editor pages that render it. The rule wants
      // `$state` + `$effect` replaced by writable `$derived`, which is a rewrite of the `isDirty` /
      // `requestNavigation` seam AGENTS.md fact 9 and cards T11/T16 both name as finished work. Off by
      // decision, not by omission.
      "svelte/prefer-writable-derived": "off",
    },
  },
  // Four per-file carve-outs used to sit here, one per rule, holding five warnings visible: 2 sites in
  // `src/routes/+layout.svelte`, 1 in `src/lib/Article/Shell.svelte`, 1 in
  // `src/lib/editing/HistoryDialog.svelte`, 1 in `src/routes/_modules/Header.svelte`. AGENTS.md fact 16 has
  // the reasoning that made each one a carve-out. All five are now fixed in source (measured 2026-11-30):
  // `npx eslint .` reports 0 errors and 0 warnings across the repo, and
  // `npx svelte-check --tsconfig ./tsconfig.json` reports 0 errors and 0 warnings. A new violation of any of
  // the four rules now behaves the way eslint-plugin-svelte configures it, with no file exempted.
  //
  // The `logo: any` one needed a type fix, not a component rewrite: `src/routes/+layout.server.ts` declared
  // its own `LayoutFile` with `attributes.image: string`, while the editor resource
  // `src/lib/editing/resources/layout/layout.ts` (`layoutFileC`) and the served JSON both hold the full Strapi
  // media envelope `safeImageString()` consumes. That is why the props block said `any`.
  //
  // A measured gotcha for whoever types a route load next: `npx svelte-check` reads the generated proxy
  // copies in `.svelte-kit/types/src/routes/proxy+*.ts`, and only `npm run dev`, `npm run build` or
  // `npx svelte-kit sync` rewrite them. A stale copy made a correct `+layout.server.ts` type change look like
  // a type error in `+layout.svelte` until `npx svelte-kit sync` ran. Run it after touching a load signature.
];
