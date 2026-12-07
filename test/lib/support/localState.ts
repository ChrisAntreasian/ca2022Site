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
