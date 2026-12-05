/**
 * The data-tree guard card `T20` puts in the suite (AGENTS fact 20 records what a run used to cost this repo:
 * 22 invented copies under `src/data/history/` with 38-byte payloads and three drafts truncated to 0 bytes, all of
 * it invisible to `git status` because `src/data/draft/` and `src/data/history/` are git-ignored).
 *
 * The rule this file enforces is that a suite run may not write into the real `src/data/`. It is an assertion, not
 * a warning: `beforeAll` counts the tree, `afterAll` counts it again, and any added copy, removed copy or changed
 * byte size fails the file that ran it. The counts are printed, so a green run still reports what it compared
 * instead of asking a later reader to trust that a guard ran at all.
 *
 * `REAL_SRC_DATA` is resolved from this file's own location rather than `process.cwd()`, because the two files
 * that sandbox `fsDataStore` do it with `process.chdir`, and a guard that reads the cwd would move with them.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

/** The repository's own `src/data`, absolute, immune to a `process.chdir` happening mid-file. */
export const REAL_SRC_DATA = path.join(repoRoot, "src", "data");

export type TreeCount = {
  /** Every file under the root, relative to the root, mapped to its byte size. */
  sizes: Map<string, number>;
  files: number;
  /** Copies under a `history/` tier — the number AGENTS fact 5 pins at 78 (61 flat + 17 tiered). */
  historyCopies: number;
  /** Copies under 100 bytes, which is `T14`'s gate refusal range and the fingerprint of invented payload. */
  tinyCopies: number;
  emptyFiles: number;
  totalBytes: number;
};

const walk = (root: string, relative: string, out: Map<string, number>) => {
  for (const entry of fs.readdirSync(path.join(root, relative), {
    withFileTypes: true,
  })) {
    const next = relative ? `${relative}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      walk(root, next, out);
      continue;
    }

    out.set(next, fs.statSync(path.join(root, relative, entry.name)).size);
  }

  return out;
};

export const snapshotDataTree = (root = REAL_SRC_DATA): TreeCount => {
  const sizes = walk(root, "", new Map<string, number>());
  let historyCopies = 0;
  let tinyCopies = 0;
  let emptyFiles = 0;
  let totalBytes = 0;

  for (const [name, size] of sizes) {
    if (name.startsWith("history/")) historyCopies += 1;
    if (size < 100) tinyCopies += 1;
    if (size === 0) emptyFiles += 1;
    totalBytes += size;
  }

  return {
    sizes,
    files: sizes.size,
    historyCopies,
    tinyCopies,
    emptyFiles,
    totalBytes,
  };
};

export const formatCounts = (count: TreeCount): string =>
  `${count.files} files, ${count.historyCopies} history copies, ` +
  `${count.tinyCopies} under 100 B, ${count.emptyFiles} empty, ${count.totalBytes} bytes`;

/** What one count tells you about where it was taken, so a scratch demo cannot be read as the real tree. */
export const formatCountsAt = (root: string, count: TreeCount): string =>
  `${formatCounts(count)} (root: ${root})`;

export type TreeDamage = {
  added: string[];
  removed: string[];
  changed: Array<{ name: string; from: number; to: number }>;
};

export const compareTrees = (
  before: TreeCount,
  after: TreeCount,
): TreeDamage => {
  const added: string[] = [];
  const removed: string[] = [];
  const changed: TreeDamage["changed"] = [];

  for (const [name, size] of after.sizes) {
    if (!before.sizes.has(name)) added.push(`${name} (${size} B)`);
    else if (before.sizes.get(name) !== size) {
      changed.push({ name, from: before.sizes.get(name) as number, to: size });
    }
  }

  for (const name of before.sizes.keys()) {
    if (!after.sizes.has(name)) removed.push(name);
  }

  return { added, removed, changed };
};

export const describeDamage = (damage: TreeDamage): string =>
  [
    `added ${damage.added.length}${damage.added.length ? `: ${damage.added.join(", ")}` : ""}`,
    `removed ${damage.removed.length}${damage.removed.length ? `: ${damage.removed.join(", ")}` : ""}`,
    `byte-changed ${damage.changed.length}${
      damage.changed.length
        ? `: ${damage.changed.map((c) => `${c.name} ${c.from} -> ${c.to}`).join(", ")}`
        : ""
    }`,
  ].join("; ");

/**
 * Registers the guard in the calling test file. Call it once at module scope.
 *
 * `root` defaults to the real `src/data`. A probe that wants to prove this assertion is not a no-op can point it
 * at a scratch copy of the tree and damage that copy instead of the checkout (card `T20` step 3 does exactly that).
 */
export const guardDataTree = (label: string, root = REAL_SRC_DATA): void => {
  let before: TreeCount;

  beforeAll(() => {
    before = snapshotDataTree(root);
  });

  afterAll(() => {
    const after = snapshotDataTree(root);
    const damage = compareTrees(before, after);

    // Vitest buffers a passing file's console output and only prints it on failure, and this line exists to be
    // seen on the green run too - the card asks the helper to print the counts it compared, not to log them into
    // a reporter that swallows them. `process.stdout.write` is not intercepted by Vitest's console spy.
    process.stdout.write(
      `[dataTree] ${label}: before ${formatCountsAt(root, before)} | after ${formatCountsAt(root, after)} | ${describeDamage(damage)}\n`,
    );

    if (damage.added.length || damage.removed.length || damage.changed.length) {
      throw new Error(
        `[dataTree] ${label} wrote into the data tree it was guarding (${root}): ${describeDamage(damage)}. ` +
          "AGENTS fact 20 is the reason this fails a run instead of logging it: draft and history copies are " +
          "git-ignored, so nothing else in the repo would ever report this damage.",
      );
    }
  });
};
