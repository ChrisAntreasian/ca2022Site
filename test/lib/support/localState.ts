/**
 * The CI gate ticket 001 puts in the suite.
 *
 * Four test files measure state a fresh checkout cannot hold: `.env`, `.env.local` and the git-ignored
 * `src/data/history/` + `src/data/draft/` trees (AGENTS fact 21: `git ls-tree -r HEAD -- src/data` carries 15 of
 * the 100 files that exist under `src/data` on a dev machine, and `.gitignore:8` `.env.*` keeps the env files
 * off every remote). That made CI's `Unit tests` job red on gates that are correct locally and impossible on a
 * runner.
 *
 * The mechanism: a test that measures local state carries `it.skipIf(!localStateAvailable(...))`, so its
 * assertions still run in full where the inputs exist and are visibly skipped where they do not. Nothing is
 * weakened - when the inputs are present the test body is byte-for-byte what it always was. This helper only
 * answers the existence question and prints the reason once, so a skipped run reports _why_ a gate went dark
 * instead of leaving a silent count.
 *
 * The root is resolved from this file's own location rather than `process.cwd()`, the same rule
 * `test/lib/support/dataTree.ts` follows: a file that `process.chdir`s mid-run cannot move the gate off the
 * real tree.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

let warned = false;

/** True when every repo-relative path exists in this checkout. */
export const localStateAvailable = (...paths: string[]): boolean => {
  const missing = paths.filter(
    (relative) => !fs.existsSync(path.join(repoRoot, relative)),
  );

  if (missing.length > 0 && !warned) {
    warned = true;
    // Printed so a CI run shows the gate's reason next to the skipped tests instead of an unexplained gap.
    console.warn(
      `[local-state gate] skipping tests gated on: ${missing.join(", ")}. ` +
        "These are git-ignored local files (dev laptop only - see AGENTS fact 21); " +
        "a fresh checkout cannot hold them, so the gate stays dark here by design.",
    );
  }

  return missing.length === 0;
};
