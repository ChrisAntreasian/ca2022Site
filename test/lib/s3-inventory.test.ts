import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { localStateAvailable } from "./support/localState";

import { S3Client } from "@aws-sdk/client-s3";

import {
  CONTENT_KEY_NAMES,
  DEFAULT_INVENTORY_PREFIXES,
  JUNK_CANDIDATE_BYTES,
  READ_ONLY_COMMANDS,
  classifyInventoryKey,
  classifyInventoryRows,
  inventoryTargets,
  junkCandidates,
  listRoot,
  main,
  shapeOfKey,
} from "../../scripts/s3-inventory.mjs";

/**
 * Card T13 — the read-only inventory probe.
 *
 * Two things this file has to prove, and they are separate: (1) the classifier reads the bucket's real
 * layout out of a key list without guessing a tier, and (2) the probe cannot write. (2) is proven twice —
 * once by recording every command a fake client is ever handed, and once by reading the script's own text
 * for the commands a bucket deletion needs. A comment saying "read-only" is how this repo gets a bucket
 * deleted, so the rule lives in an assertion instead.
 */

const INVENTORY_SCRIPT = path.join(
  process.cwd(),
  "scripts",
  "s3-inventory.mjs",
);

const fakeClient = (pages) => {
  const commands = [];
  let index = 0;

  return {
    commands,
    send: async (command) => {
      commands.push(command);

      const page =
        pages[
          typeof index === "number" && index < pages.length
            ? index
            : pages.length - 1
        ];
      index += 1;

      return page ?? { Contents: [], IsTruncated: false };
    },
  };
};

/** The 2026-11-28 `dev-data/` root, as the dry runs measured it: 7 draft, 7 live, 3 history/draft. */
const DEV_DATA_ROWS = [
  ...CONTENT_KEY_NAMES.map((name) => ({
    key: `dev-data/draft/${name}.json`,
    size: 600,
  })),
  ...CONTENT_KEY_NAMES.map((name) => ({
    key: `dev-data/live/${name}.json`,
    size: 600,
  })),
  { key: "dev-data/history/draft/poems/400.json", size: 74 },
  {
    key: "dev-data/history/draft/terms-of-service/1790467200000.json",
    size: 676,
  },
  { key: "dev-data/history/draft/layout/1686461314503.json", size: 2951 },
];

const SYNTHETIC_ROWS = [
  { key: "data/draft/poems.json", size: 1000 },
  { key: "data/live/poems.json", size: 1200 },
  { key: "data/history/draft/poems/1795888556651.json", size: 900 },
  { key: "data/history/legacy/poems/1785422044766.json", size: 800 },
  { key: "data/history/live/poems/1700000000000.json", size: 700 },
  { key: "data/layout.json", size: 500 },
  { key: "data/about/1668876785081.json", size: 300 },
  { key: "data/history/draft/about/1668876785081.json", size: 300 },
  { key: "data/history/scratch/poems/1700000000000.json", size: 100 },
  { key: "data/draft/poems.json", size: 1000 },
];

describe("s3-inventory read-only rule", () => {
  it("constructs only read-only commands, so nothing in this file can write a byte to the bucket", async () => {
    const s3 = fakeClient([{ Contents: DEV_DATA_ROWS, IsTruncated: false }]);

    await listRoot(s3, "ca2022s3", "dev-data");

    const constructed = s3.commands.map((command) => command.constructor.name);

    for (const name of constructed) {
      expect(READ_ONLY_COMMANDS).toContain(name);
    }

    expect(constructed.length).toBeGreaterThan(0);
  });

  it("imports no S3 write command and no fs writer anywhere in its own source", () => {
    const source = fs.readFileSync(INVENTORY_SCRIPT, "utf8");
    const forbidden = [
      "PutObjectCommand",
      "DeleteObjectCommand",
      "DeleteObjectsCommand",
      "GetObjectCommand",
      "HeadObjectCommand",
      "CopyObjectCommand",
      "CreateBucketCommand",
      "writeFile",
      "mkdirSync",
      "appendFile",
      "rmSync",
    ];

    for (const name of forbidden) {
      expect(source).not.toContain(name);
    }

    expect(source).toContain("ListObjectsV2Command");
  });

  it("has no --apply, --delete, --overwrite or --yes flag for a later card to reach for", () => {
    const targets = inventoryTargets(
      ["--apply", "--delete", "--overwrite", "--yes"],
      {},
    );

    expect(targets.prefixes).toEqual(DEFAULT_INVENTORY_PREFIXES);
    expect(targets.prefixSource).toContain("default roots");
  });
});

describe("s3-inventory target selection", () => {
  it("measures both roots when nothing is asked for", () => {
    expect(inventoryTargets([], {})).toEqual({
      prefixes: ["data", "dev-data"],
      prefixSource: expect.stringContaining("default"),
      requestedOnly: false,
    });
  });

  it("narrows to one root when --prefix names it, and says the prefix came from --prefix", () => {
    const targets = inventoryTargets(["--prefix=dev-data"], {
      CONTENT_S3_PREFIX: "data",
    });

    expect(targets.prefixes).toEqual(["dev-data"]);
    expect(targets.prefixSource).toBe("--prefix");
  });

  it("honours CONTENT_S3_PREFIX only when --prefix is absent", () => {
    const fromEnv = inventoryTargets([], { CONTENT_S3_PREFIX: "dev-data" });

    expect(fromEnv.prefixes).toEqual(["dev-data"]);
    expect(fromEnv.prefixSource).toBe("CONTENT_S3_PREFIX");

    const overruled = inventoryTargets(["--prefix=data"], {
      CONTENT_S3_PREFIX: "dev-data",
    });

    expect(overruled.prefixes).toEqual(["data"]);
    expect(overruled.prefixSource).toBe("--prefix");
  });
});

describe("s3-inventory tier classifier", () => {
  it("counts every tier the stores read, and names the stamps the panel needs", () => {
    const report = classifyInventoryRows(SYNTHETIC_ROWS.slice(0, 5), {
      prefix: "data",
    });

    expect(report.total).toBe(5);
    expect(report.tiers.map((tier) => tier.tier)).toEqual([
      "draft",
      "live",
      "history/draft",
      "history/legacy",
      "history/live",
    ]);
    expect(report.tiers[0]).toMatchObject({
      count: 1,
      bytes: 1000,
      oldest: null,
    });
    expect(report.tiers[2].oldest).toBe("1795888556651");
  });

  it("keeps a pre-tier flat copy out of the tiers instead of counting it as a draft", () => {
    const row = classifyInventoryKey("data/layout.json", "data");

    expect(row.tier).toBe("flat-pre-tier");
    expect(row.resource).toBe("layout");

    const report = classifyInventoryRows([row], { prefix: "data" });

    expect(report.tiers.map((tier) => tier.tier)).toEqual(["flat-pre-tier"]);
  });

  it("reports a stranger as a stranger: an about snapshot is not dressed as a valid file", () => {
    const root = classifyInventoryKey("data/about/1668876785081.json", "data");
    const tiered = classifyInventoryKey(
      "data/history/draft/about/1668876785081.json",
      "data",
    );

    expect(root.tier).toBe("not-in-any-tier");
    expect(tiered.tier).toBe("not-in-any-tier");

    const report = classifyInventoryRows([root, tiered], { prefix: "data" });

    expect(report.tiers).toEqual([]);
    expect(report.strangers).toHaveLength(2);
    expect(report.total).toBe(2);
  });

  it("refuses to read a made-up tier word as a tier", () => {
    const row = classifyInventoryKey(
      "data/history/scratch/poems/1700000000000.json",
      "data",
    );

    expect(row.tier).toBe("not-in-any-tier");
    expect(row.stranger).toContain("scratch");
  });

  it("does not fold a stranger into a tier count in the grouped report", () => {
    const report = classifyInventoryRows(SYNTHETIC_ROWS, { prefix: "data" });
    const tierTotal = report.tiers.reduce((sum, tier) => sum + tier.count, 0);

    expect(report.total).toBe(SYNTHETIC_ROWS.length);
    expect(tierTotal + report.strangers.length).toBe(SYNTHETIC_ROWS.length);
    expect(report.strangers.length).toBeGreaterThanOrEqual(3);
  });

  it("counts a byte-identical pair as two objects, because the bucket really holds both", () => {
    const report = classifyInventoryRows(
      [
        { key: "data/draft/poems.json", size: 1000 },
        { key: "data/draft/poems.json", size: 1000 },
      ],
      { prefix: "data" },
    );

    expect(report.tiers[0].count).toBe(2);
    expect(report.bytes).toBe(2000);
  });

  it("counts the 17 dev-data objects the 2026-11-28 dry run measured, with the junk visible", () => {
    const report = classifyInventoryRows(DEV_DATA_ROWS, { prefix: "dev-data" });

    expect(report.total).toBe(17);
    expect(report.tiers.map((tier) => [tier.tier, tier.count])).toEqual([
      ["draft", 7],
      ["live", 7],
      ["history/draft", 3],
    ]);
    expect(report.strangers).toEqual([]);
  });

  it("leaves an empty root at 0 objects, loudly, and not as an error", () => {
    const report = classifyInventoryRows([], { prefix: "data" });

    expect(report.total).toBe(0);
    expect(report.tiers).toEqual([]);
    expect(report.strangers).toEqual([]);
  });
});

describe("s3-inventory listing", () => {
  const bigPage = (count, offset = 0) => ({
    Contents: Array.from({ length: count }, (_unused, index) => ({
      Key: `data/history/draft/poems/${String(1700000000000 + offset + index)}.json`,
      Size: 10,
    })),
    IsTruncated: false,
  });

  it("continues a 1,001-key listing instead of stopping at the first 1,000", async () => {
    const s3 = fakeClient([
      { ...bigPage(1000), IsTruncated: true, NextContinuationToken: "page-2" },
      { ...bigPage(1, 1000), IsTruncated: false },
    ]);

    const listed = await listRoot(s3, "ca2022s3", "data");

    expect(listed.ok).toBe(true);
    expect(listed.rows).toHaveLength(1001);
    expect(s3.commands).toHaveLength(2);
    expect(s3.commands[1].input.ContinuationToken).toBe("page-2");
  });

  it("says TRUNCATED and fails when a truncated page offers no continuation token", async () => {
    const s3 = fakeClient([{ ...bigPage(1000), IsTruncated: true }]);
    const listed = await listRoot(s3, "ca2022s3", "data");

    expect(listed.ok).toBe(false);
    expect(listed.message).toContain("TRUNCATED");
    expect(listed.message).toContain("1000");
  });

  it("carries the SDK's own error shape out of listRoot instead of swallowing it into a zero", async () => {
    const s3 = {
      send: async () => {
        throw Object.assign(new Error("NoSuchKey"), {
          name: "NoSuchKey",
          $metadata: { httpStatusCode: 404, requestId: "REQ-1" },
        });
      },
    };

    await expect(listRoot(s3, "ca2022s3", "data")).rejects.toThrow(/NoSuchKey/);
  });

  it("prints the failure with its code and $metadata when run for real, and never prints 0 objects", async () => {
    const logged: string[] = [];
    const failed: string[] = [];
    const log = vi
      .spyOn(console, "log")
      .mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(" "));
      });
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => {
        failed.push(args.map(String).join(" "));
      });
    const originalSend = S3Client.prototype.send;
    const previousEnv = {
      AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
      AWS_ACCESS_SECRET: process.env.AWS_ACCESS_SECRET,
      AWS_BUCKET: process.env.AWS_BUCKET,
    };

    S3Client.prototype.send = (async () => {
      throw Object.assign(new Error("NoSuchKey"), {
        name: "NoSuchKey",
        $metadata: { httpStatusCode: 404, requestId: "REQ-1" },
      });
    }) as typeof S3Client.prototype.send;

    process.env.AWS_ACCESS_KEY_ID = "test-key";
    process.env.AWS_ACCESS_SECRET = "test-secret";
    process.env.AWS_BUCKET = "ca2022s3";

    const code = await main(["--prefix=data"]);

    S3Client.prototype.send = originalSend;
    Object.assign(process.env, previousEnv);
    log.mockRestore();
    errorLog.mockRestore();

    expect(code).toBe(1);
    expect(failed.join("\n")).toContain("NoSuchKey");
    expect(failed.join("\n")).toContain("404");
    expect(failed.join("\n")).toContain("REQ-1");
    expect(logged.join("\n")).not.toContain("0 objects");
  });
});

describe("s3-inventory junk candidates", () => {
  // Gated on local state (ticket 001): `src/data/history/` is git-ignored, so a fresh checkout - a CI runner -
  // cannot hold the 78 local snapshots the disk-count test below measures. The test skips where the tree is
  // absent; every other test here works off fixed row fixtures and runs everywhere.
  const HAS_LOCAL_HISTORY_TREE = localStateAvailable("src/data/history");

  it("reports the sub-200-byte candidates this repo actually has, without touching them", () => {
    const report = classifyInventoryRows(DEV_DATA_ROWS, { prefix: "dev-data" });
    const candidates = junkCandidates(report);

    expect(JUNK_CANDIDATE_BYTES).toBe(200);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].key).toBe("dev-data/history/draft/poems/400.json");
    expect(candidates[0].shape).toContain("stamped 400");
    expect(candidates[0].shape).toContain("74 B");
  });

  it("says which part of the shape the probe cannot know: it never GETs, so it never sees JSON keys", () => {
    const row = classifyInventoryKey(
      "dev-data/history/draft/poems/400.json",
      "dev-data",
    );

    expect(shapeOfKey(row)).toContain("stamped 400");
    expect(shapeOfKey(row)).not.toContain("data:");
  });

  it.skipIf(!HAS_LOCAL_HISTORY_TREE)(
    "counts the ten sub-200-byte local snapshots the backfill would ship, as measured on disk",
    () => {
      const root = path.join(process.cwd(), "src", "data", "history");
      const tiny = [];

      for (const entry of fs.readdirSync(root, {
        recursive: true,
        withFileTypes: true,
      })) {
        if (!entry.isFile()) continue;

        const file = path.join(entry.parentPath, entry.name);

        if (fs.statSync(file).size < JUNK_CANDIDATE_BYTES) tiny.push(file);
      }

      expect(tiny.length).toBe(10);
      expect(
        tiny.some((file) => file.includes(path.join("draft", "landing"))),
      ).toBe(true);
    },
  );
});
