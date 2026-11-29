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
  {
    // Four rules with one or two real sites each are kept on as warnings instead of off, so a new violation
    // in the same file still shows up and the existing one stays named where a reader can argue with it.
    // `npx eslint .` exits 0 on warnings, so these do not break AGENTS.md's finish-every-card gate.
    files: ["src/routes/+layout.svelte"],
    rules: {
      // 2 sites, lines 22-23: `headerHeight` and `footerHeight` are `$bindable()` in the root layout and get
      // their value from `bind:` on `<Header>`/`<Footer>` (lines 43, 48), then reach pages through the layout
      // context (lines 33-34). The rule reads them as Kit route components receiving props from Kit, which is
      // not how this app uses them; re-typing the height chain is a layout card.
      "svelte/valid-prop-names-in-kit-pages": "warn",
    },
  },
  {
    files: ["src/lib/Article/Shell.svelte"],
    rules: {
      // 1 site, line 53: `<window onresize={checkIsAbsolute}>`, special-element syntax Svelte 5 deprecated in
      // favour of `<svelte:window>`. The component is the sidebar shell the web-experience / quintuplapus /
      // souljuicer pages render; swapping a deprecated element for its replacement changes resize behaviour in
      // three content pages and belongs on a card that can see them render.
      "svelte/no-raw-special-elements": "warn",
    },
  },
  {
    files: ["src/lib/editing/HistoryDialog.svelte"],
    rules: {
      // 1 site, line 172: a `{:snippet children()}` wrapping the body of the restore confirm dialog (line 165
      // `<UnsavedChangesDialog …>`). Removing the explicit snippet changes how that component is called, and
      // card T12 owns this file - it is where the "this saved version cannot be read" marker lands.
      "svelte/no-useless-children-snippet": "warn",
    },
  },
  {
    files: ["src/routes/_modules/Header.svelte"],
    rules: {
      // 1 site, line 11: `logo: any` is the one hole in an otherwise typed props block. `logo` comes from
      // `src/routes/+layout.server.ts:26` (`d.data[0].attributes.image`) into `safeImageString()`
      // (`src/lib/image.ts:6`, which wants a `StrapiImageData`), so typing it here means typing the content
      // data the load hands the layout - a content-typing card, and this rule is otherwise clean repo-wide.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];
