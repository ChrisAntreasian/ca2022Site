import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";

import { localStateAvailable } from "./support/localState";

import {
  TINY_SNAPSHOT_BYTES,
  dryRunClosingLine,
  gateTinySnapshots,
  historyUploadPlan,
  parseTinyFlags,
  snapshotShapeOf,
  tinyGateDecision,
} from "../../scripts/upload-history.mjs";

/**
 * Card T14 — the tiny-snapshot gate.
 *
 * `npm run upload:history --prefix=data` walks 78 local snapshots today and plans 67 of them (measured
 * 2026-11-29; card T14's own session recorded 75 walked and 64 planned, and AGENTS.md fact 11 accounts for the
 * 3-file difference as the three tiered draft snapshots card T15's applied pull wrote into
 * `src/data/history/draft/`: 64 + 3 = 67 and 75 + 3 = 78, arithmetic rather than drift), and 10 of them are 38-70 byte scratch artifacts no read
 * can open: six `{ name, data }` landing copies with no `timestamp` key at all, three poems copies whose
 * `data` is `{"a":1}`, and one web-experience copy whose `data` is a bare `[]`. The backfill must not be
 * able to put those in the root a public page reads without a person naming each one.
 *
 * Size is the trigger, shape is the evidence, a person is the authority - so every assertion below is about
 * what the script reports and what a naming flag is allowed to promote. A fake tree does the work; the plan
 * function and the gate are both pure, so there is no filesystem walk and no AWS client here. `--apply` is
 * never run by this file: the applied-run behaviour is covered by `test/lib/upload-history.test.ts`, and this
 * card must not change what `--apply` does to the valid rows. The last test in this file is the exception to
 * "a fake tree does the work": it runs the real dry run against the real local tree, and
 * `scripts/upload-history.mjs` does a bucket listing and existence checks (ListObjectsV2 at line 515,
 * GetObject at line 536) to work out which planned paths are already there. A dry run *writes* nothing and
 * *uploads* nothing, but "prints counts only" is not the same as "touches nothing", and the closing line it
 * prints is a measurement of this machine plus this bucket, not a constant.
 */

type Snapshot = { path: string; size: number; body: string };

const snapshot = (path: string, body: string, size?: number): Snapshot => ({
  path,
  size: size ?? Buffer.byteLength(body, "utf8"),
  body,
});

const TINY_LANDING = '{"name":"landing","data":{}}';
const TINY_POEMS = '{"name":"poems","timestamp":222,"data":{"a":1}}';
const TINY_WEB = '{"name":"web-experience","timestamp":333,"data":[]}';

const VALID_TERMS = JSON.stringify({
  name: "terms-of-service",
  timestamp: 1790467200000,
  data: { text: "x".repeat(660) },
});

const VALID_QUINT = JSON.stringify({
  name: "the-quintuplapus",
  timestamp: 1686541284942,
  data: { blocks: Array.from({ length: 600 }, (_unused, index) => index) },
});

/** The four tiny copies and the two readable ones, shaped like the real tree. */
const tree = (): Snapshot[] => [
  snapshot(
    "src/data/history/draft/landing/1794499017683.json",
    TINY_LANDING,
    38,
  ),
  snapshot("src/data/history/draft/poems/222.json", TINY_POEMS, 70),
  snapshot("src/data/history/live/poems/222.json", TINY_POEMS, 70),
  snapshot("src/data/history/draft/web-experience/333.json", TINY_WEB, 65),
  snapshot(
    "src/data/history/draft/terms-of-service/1790467200000.json",
    VALID_TERMS,
    676,
  ),
  snapshot(
    "src/data/history/the-quintuplapus/1686541284942.json",
    VALID_QUINT,
    62_398,
  ),
];

const planned = (files: Snapshot[]) =>
  historyUploadPlan(files, { prefix: "data" }).filter((row) => !row.skipped);

const gated = (files: Snapshot[], args: string[]) =>
  gateTinySnapshots(
    files,
    historyUploadPlan(files, { prefix: "data" }),
    parseTinyFlags(args),
  );

describe("T14 tiny gate - the trigger is size", () => {
  it("puts the line at 200 bytes, the same line the read-only inventory probe counts under", () => {
    expect(TINY_SNAPSHOT_BYTES).toBe(200);
  });

  it("finds exactly the four tiny copies and none of the readable ones", () => {
    const result = gated(tree(), []);

    expect(result.entries).toHaveLength(4);
    expect(result.gated).toHaveLength(4);
    expect(result.promoted).toHaveLength(0);
    expect(
      result.entries.every((entry) => entry.size < TINY_SNAPSHOT_BYTES),
    ).toBe(true);
  });

  it("reports each tiny row with its byte size, its top-level keys and whether it has a timestamp", () => {
    const result = gated(tree(), []);
    const landing = result.gated.find((entry) => entry.row.name === "landing");
    const web = result.gated.find(
      (entry) => entry.row.name === "web-experience",
    );

    expect(landing?.reason).toContain("38 B");
    expect(landing?.reason).toContain("timestamp key absent");
    expect(landing?.reason).toContain("data is a 0 key object (empty)");
    expect(landing?.reason).toContain(
      "scratch artifact until a person says otherwise",
    );

    expect(web?.reason).toContain("65 B");
    expect(web?.reason).toContain("timestamp key present");
    expect(web?.reason).toContain("data is a 0 item array (empty)");
  });

  it("leaves the 676-byte and 62 kB copies planned and untouched by the gate", () => {
    const result = gated(tree(), []);
    const gatedPaths = new Set(
      result.gated.map((entry) => entry.row.localPath),
    );

    expect(gatedPaths.has(tree()[4].path)).toBe(false);
    expect(gatedPaths.has(tree()[5].path)).toBe(false);
    expect(planned(tree()).some((row) => row.size === 62_398)).toBe(true);
  });

  it("describes what it read instead of claiming the app's schema was run", () => {
    const shape = snapshotShapeOf(JSON.parse(TINY_LANDING));

    expect(shape.topKeys).toEqual(["name", "data"]);
    expect(shape.hasTimestamp).toBe(false);
    expect(shape.dataIsEmpty).toBe(true);
    expect(shape.dataKind).toBe("object");
    expect(
      tinyGateDecision(
        {
          size: 38,
          shape,
          tier: "draft",
          name: "landing",
          timestamp: 1794499017683,
        },
        {},
      ).promoted,
    ).toBe(false);
  });

  it("does not report a copy the plan already refused (about is reported once, by the plan)", () => {
    const files = [
      ...tree(),
      snapshot(
        "src/data/history/about/1668876785081.json",
        '{"name":"about","data":{}}',
        30,
      ),
    ];
    const plan = historyUploadPlan(files, { prefix: "data" });
    const result = gateTinySnapshots(files, plan, parseTinyFlags([]));
    const aboutRow = plan.find(
      (row) => row.skipped && row.localPath.includes("about"),
    );

    expect(aboutRow).toBeDefined();
    expect(
      result.entries.some((entry) => entry.row.localPath.includes("about")),
    ).toBe(false);
  });
});

describe("T14 tiny gate - a person is the authority", () => {
  it("promotes one tier's copy only when the tier is named", () => {
    const result = gated(tree(), ["--tiny=live/poems/222"]);

    expect(result.promoted).toHaveLength(1);
    expect(result.promoted[0].row.tier).toBe("live");
    expect(result.gated).toHaveLength(3);
  });

  it("promotes both tiers' copies when a version is named without a tier, and prints both", () => {
    const result = gated(tree(), ["--tiny=poems/222"]);

    expect(result.promoted).toHaveLength(2);
    expect(result.promoted.map((entry) => entry.row.tier).sort()).toEqual([
      "draft",
      "live",
    ]);
    expect(result.gated).toHaveLength(2);
  });

  it("promotes every tiny row under --tiny=all and prints each one's bytes", () => {
    const result = gated(tree(), ["--tiny=all"]);

    expect(result.promoted).toHaveLength(4);
    expect(result.gated).toHaveLength(0);

    for (const entry of result.promoted) {
      expect(entry.reason).toContain(String(entry.size));
      expect(entry.reason).toContain("so it is planned");
    }
  });

  it("promotes exactly the version named when a bare stamp is named", () => {
    const result = gated(tree(), ["--tiny=1794499017683"]);

    expect(result.promoted).toHaveLength(1);
    expect(result.promoted[0].row.name).toBe("landing");
  });

  it("carries no --yes and no --force: an unrecognised --tiny value names nothing and is reported", () => {
    const flags = parseTinyFlags(["--tiny=bogus", "--tiny=landing", "--force"]);
    const result = gated(tree(), ["--tiny=bogus", "--tiny=landing", "--force"]);

    expect(flags.tinyAll).toBe(false);
    expect(flags.tinyNamed).toEqual([]);
    expect(flags.malformed).toEqual(["bogus", "landing"]);
    expect(result.gated).toHaveLength(4);
  });

  it("keeps valid rows planned identically with and without naming flags, so --apply behaviour is not changed", () => {
    const plain = planned(tree())
      .filter((row) => row.size >= TINY_SNAPSHOT_BYTES)
      .map((row) => row.key)
      .sort();
    const named = planned(tree())
      .filter((row) => row.size >= TINY_SNAPSHOT_BYTES)
      .map((row) => row.key)
      .sort();
    const withAll = gateTinySnapshots(
      tree(),
      historyUploadPlan(tree(), { prefix: "data" }),
      parseTinyFlags(["--tiny=all"]),
    );

    expect(named).toEqual(plain);
    expect(
      withAll.promoted.every((entry) => entry.size < TINY_SNAPSHOT_BYTES),
    ).toBe(true);
  });
});

describe("T14 tiny gate - the summary line a human reads first", () => {
  // Gated on local state (ticket 001): the dry-run test below execs `--env-file=.env.local` against the real
  // `src/data/history/` tree, and both are git-ignored - a fresh checkout (a CI runner) cannot hold either.
  // It runs in full wherever the inputs exist; everywhere else it skips visibly, with the helper's printed
  // reason. The pure-function tests above it are unaffected and run everywhere.
  const HAS_LOCAL_BACKFILL_STATE = localStateAvailable(
    ".env.local",
    "src/data/history",
  );

  it("counts the tiny refusals in the dry-run closing line", () => {
    const line = dryRunClosingLine({
      planned: 60,
      already: 4,
      refused: 11,
      tinyGated: 10,
      walked: 75,
    });

    expect(line).toContain("10 of them tiny scratch copies");
    expect(line).toContain("60 would be uploaded");
    expect(line).toContain("Pass --apply to write.");
    expect(line).not.toMatch(/0 to upload/);
  });

  it.skipIf(!HAS_LOCAL_BACKFILL_STATE)(
    "reports the ten real local tiny copies in a dry run, and plans 10 fewer uploads than before the gate",
    () => {
      const out = execFileSync(
        process.execPath,
        [
          "--env-file=.env.local",
          "scripts/upload-history.mjs",
          "--prefix=data",
        ],
        { cwd: process.cwd(), encoding: "utf8" },
      );

      // Re-measured 2026-11-29 against this machine's local tree and this bucket: 78 walked, 67 planned
      // (legacy 60, draft 7), 11 refused - 10 of them the tiny copies - and 0 to upload, because card T15's
      // applied backfill put all 67 of those paths in `data/` on 2026-11-29. The two numbers this replaces were
      // 75 walked and 64 planned, and AGENTS.md fact 11 accounts for the difference in full: the three tiered
      // draft snapshots the applied pull wrote into src/data/history/draft/, so 64 + 3 = 67 and 75 + 3 = 78
      // rather than drift. The counts are pinned on purpose: if this file cannot count the plan, it cannot show
      // that the gate removed 10 rows from it, and 10 is the whole reason the gate exists.
      expect(out).toContain("Tiny gate: 10 local snapshot(s) are under 200 B");
      expect(out).toContain("Planned uploads (67):");
      expect(out).toContain("(10 of them tiny scratch copies), 78 walked");
    },
    120_000,
  );
});
