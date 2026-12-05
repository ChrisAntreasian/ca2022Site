#!/usr/bin/env node
/**
 * Card T13 — a read-only S3 inventory probe, so bucket counts are measured in one command instead of
 * remembered from a 2026-11-22 scratch run.
 *
 * `AGENTS.md` facts 3, 4 and 5 quote counts that were measured by hand months ago and are stale today.
 * This script exists so every later card, and the next handoff, can print the truth instead of quoting a
 * card. It is read-only **in code, not in comment**: the only S3 command this file may construct is
 * `ListObjectsV2Command`, and it writes nothing to the filesystem. Sizes come from the LIST's own `Size`,
 * which is why not even a GET is needed. `test/lib/s3-inventory.test.ts` pins that rule by recording
 * every command a fake client is handed and failing if a write command is ever constructed.
 *
 *   node scripts/s3-inventory.mjs                     # both roots (data/ and dev-data/)
 *   node scripts/s3-inventory.mjs --prefix=dev-data   # one root
 *   node scripts/s3-inventory.mjs --tiny              # add the sub-200-byte junk candidates, read-only
 *   npm run inventory:s3                              # the same, both roots
 *
 * Credentials are optional here for exactly one thing: without them the probe says it could not reach the
 * bucket instead of printing `0 objects`. A count that is quietly wrong is worse than a count that fails,
 * so a client error exits non-zero wearing the SDK's own shape (`name`, `Code`, `$metadata`) rather than
 * swallowing itself into a zero.
 */
import process from "node:process";

import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";

/** The seven content keys a public page reads. Mirrors `ContentKey` in `src/lib/content.server.ts`. */
export const CONTENT_KEY_NAMES = [
  "landing",
  "layout",
  "poems",
  "terms-of-service",
  "the-quintuplapus",
  "the-souljuicer",
  "web-experience",
];

/** The only three words that name a tier. Anything else in that slot is a content key, or a mistake. */
export const HISTORY_TIERS = ["draft", "live", "legacy"];

/** The two roots this repo uses: the production one, and the scratch one the dev runs write into. */
export const DEFAULT_INVENTORY_PREFIXES = ["data", "dev-data"];

/** A listed object under this many bytes is reported as a junk candidate. */
export const JUNK_CANDIDATE_BYTES = 200;

/** S3 caps a single listing at 1000 keys. Card rule 6: never pretend a truncated list is a count. */
export const LIST_PAGE_LIMIT = 1000;

/** The only read commands this probe is allowed to build. Nothing else, ever. */
export const READ_ONLY_COMMANDS = Object.freeze(["ListObjectsV2Command"]);

/**
 * Which roots to measure, and where the request came from. Pure so a test can prove `--prefix` narrows
 * the run and that `CONTENT_S3_PREFIX` is only honoured when `--prefix` is absent.
 */
export const inventoryTargets = (args = [], env = process.env) => {
  const flags = args.filter((arg) => arg.startsWith("--prefix="));
  const fromFlag = flags.map((arg) => arg.slice("--prefix=".length));
  const configured = env.CONTENT_S3_PREFIX ?? env.S3_DATA_PREFIX;

  if (fromFlag.length > 0) {
    return {
      prefixes: fromFlag,
      prefixSource: "--prefix",
      requestedOnly: true,
    };
  }

  if (configured) {
    return {
      prefixes: [configured],
      prefixSource: env.CONTENT_S3_PREFIX
        ? "CONTENT_S3_PREFIX"
        : "S3_DATA_PREFIX (this repo's older name for it)",
      requestedOnly: true,
    };
  }

  return {
    prefixes: [...DEFAULT_INVENTORY_PREFIXES],
    prefixSource: `the default roots ${DEFAULT_INVENTORY_PREFIXES.join(", ")}`,
    requestedOnly: false,
  };
};

/**
 * Classify a listed key into a tier the stores actually read. Pure, over `{ key, size }`, so the whole
 * classifier is testable without a client — the same trick `historyUploadPlan` uses.
 *
 * Recognised shapes, all relative to the root:
 *   <name>.json                              pre-tiering flat copy
 *   draft/<name>.json                        current draft
 *   live/<name>.json                         current live
 *   history/<tier>/<name>/<stamp>.json       tiered snapshot
 * Anything else is a stranger and is reported as such, never counted into a tier.
 */
export const classifyInventoryKey = (key, prefix) => {
  const prefixText = String(key ?? "");
  const root = `${prefix}/`;
  const rest = prefixText.startsWith(root)
    ? prefixText.slice(root.length)
    : prefixText;
  const segments = rest.split("/").filter((segment) => segment.length > 0);
  const isJson = (segment) =>
    typeof segment === "string" && segment.endsWith(".json");

  if (segments.length === 0 || !isJson(segments[segments.length - 1])) {
    return {
      key: prefixText,
      tier: "not-in-any-tier",
      resource: "not-in-any-tier",
      stamp: null,
      stranger: "key does not end in .json",
    };
  }

  const [first, second, third, fourth] = segments;
  const nameOf = (segment) => segment.replace(/\.json$/, "");

  if (segments.length === 1) {
    const resource = nameOf(first);
    const known = CONTENT_KEY_NAMES.includes(resource);

    return {
      key: prefixText,
      tier: known ? "flat-pre-tier" : "not-in-any-tier",
      resource: known ? resource : "not-in-any-tier",
      stamp: null,
      stranger: known
        ? null
        : `pre-tier copy of "${resource}", which is not one of the seven content keys`,
    };
  }

  if ((first === "draft" || first === "live") && segments.length === 2) {
    const resource = nameOf(second);
    const known = CONTENT_KEY_NAMES.includes(resource);

    return {
      key: prefixText,
      tier: known ? first : "not-in-any-tier",
      resource: known ? resource : "not-in-any-tier",
      stamp: null,
      stranger: known
        ? null
        : `${first}/ holds "${resource}", not a content key`,
    };
  }

  if (first === "history") {
    const tier = HISTORY_TIERS.includes(second) ? second : null;
    const resource = tier && third ? nameOf(third) : "not-in-any-tier";
    const known = CONTENT_KEY_NAMES.includes(resource);

    if (!tier) {
      return {
        key: prefixText,
        tier: "not-in-any-tier",
        resource: "not-in-any-tier",
        stamp: null,
        stranger: `history/ tier slot holds "${second ?? "(nothing)"}", not one of ${HISTORY_TIERS.join(", ")}`,
      };
    }

    if (!known) {
      return {
        key: prefixText,
        tier: "not-in-any-tier",
        resource: "not-in-any-tier",
        stamp: null,
        stranger: `history/${tier}/ holds "${nameOf(third)}", not one of the seven content keys`,
      };
    }

    const stamp = fourth ? nameOf(fourth) : null;

    return {
      key: prefixText,
      tier: `history/${tier}`,
      resource,
      stamp: stamp && /^\d+$/.test(stamp) ? stamp : null,
      stranger: fourth
        ? null
        : `history/${tier}/${nameOf(third)} has no stamp segment`,
    };
  }

  return {
    key: prefixText,
    tier: "not-in-any-tier",
    resource: "not-in-any-tier",
    stamp: null,
    stranger: `unrecognised layout under ${prefix}/: "${segments.join("/")}"`,
  };
};

/** The tier names a report prints, in the order it prints them. */
export const INVENTORY_TIER_ORDER = [
  "draft",
  "live",
  "history/draft",
  "history/legacy",
  "history/live",
  "flat-pre-tier",
];

/**
 * Group classified rows per root: per-tier count, total bytes, oldest and newest stamp, plus a
 * `not-in-any-tier` line that is never silently folded into a tier. Pure.
 */
export const classifyInventoryRows = (rows, { prefix }) => {
  const classified = rows.map((row, index) => ({
    ...classifyInventoryKey(row.key, prefix),
    size: Number(rows[index]?.size ?? row.size ?? 0),
  }));
  const tiers = new Map();
  const strangers = [];

  for (const row of classified) {
    const isTier = INVENTORY_TIER_ORDER.includes(row.tier);
    const knownResource = CONTENT_KEY_NAMES.includes(row.resource);

    if (!isTier || !knownResource) {
      strangers.push(row);
      continue;
    }

    const bucketFor = tiers.get(row.tier) ?? { tier: row.tier, rows: [] };
    bucketFor.rows.push(row);
    tiers.set(row.tier, bucketFor);
  }

  const summary = INVENTORY_TIER_ORDER.filter((tier) => tiers.has(tier)).map(
    (tier) => {
      const { rows: tierRows } = tiers.get(tier);
      const stamps = tierRows
        .map((row) => row.stamp)
        .filter((stamp) => typeof stamp === "string")
        .sort((a, b) => Number(a) - Number(b));

      return {
        tier,
        count: tierRows.length,
        bytes: tierRows.reduce((total, row) => total + (row.size ?? 0), 0),
        oldest: stamps[0] ?? null,
        newest: stamps[stamps.length - 1] ?? null,
      };
    },
  );

  return {
    prefix,
    total: classified.length,
    bytes: classified.reduce((total, row) => total + (row.size ?? 0), 0),
    tiers: summary,
    strangers,
    rows: classified,
  };
};

/** Which listed objects are small enough to be probe leftovers. Reported, never touched. */
export const junkCandidates = (report, limit = JUNK_CANDIDATE_BYTES) =>
  report.rows
    .filter((row) => (row.size ?? 0) < limit)
    .map((row) => ({
      key: row.key,
      size: row.size,
      tier: row.tier,
      resource: row.resource,
      stamp: row.stamp,
      shape: shapeOfKey(row),
    }));

/** What the key itself proves about shape, because this probe never GETs a byte and so never sees JSON keys. */
export const shapeOfKey = (row) => {
  const parts = [`${String(row.size ?? 0)} B`];

  parts.push(row.stamp ? `stamped ${row.stamp}` : "no stamp in key");

  if (row.stranger) parts.push(row.stranger);

  return parts.join("; ");
};

const optionalEnv = (name) => {
  const value = process.env[name];

  return typeof value === "string" && value.length > 0 ? value : undefined;
};

const makeClient = () => {
  const accessKeyId = optionalEnv("AWS_ACCESS_KEY_ID");
  const secretAccessKey = optionalEnv("AWS_ACCESS_SECRET");
  const bucket = optionalEnv("AWS_BUCKET");

  if (!accessKeyId || !secretAccessKey || !bucket) return null;

  return {
    bucket,
    s3: new S3Client({
      region: optionalEnv("AWS_REGION") ?? "us-east-1",
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
};

const describeError = (err) => {
  const name = err?.name ?? err?.constructor?.name ?? "(no name)";
  const code = err?.Code ?? err?.code ?? err?.$metadata?.httpStatusCode;
  const metadata = err?.$metadata
    ? ` http=${err.$metadata.httpStatusCode ?? "?"} requestId=${err.$metadata.requestId ?? "?"}`
    : "";

  return `${name}${code ? ` (${code})` : ""}${metadata}`;
};

/**
 * One root, listed with continuation. Returns `{ ok:false }` rather than a zero count on any client
 * error, and flags a truncated list instead of pretending it is complete.
 */
export const listRoot = async (s3, bucket, prefix) => {
  const rows = [];
  let continuation = undefined;
  let pages = 0;

  do {
    const page = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `${prefix}/`,
        ContinuationToken: continuation,
      }),
    );

    pages += 1;

    for (const item of page.Contents ?? []) {
      rows.push({ key: item.Key, size: item.Size ?? 0 });
    }

    if (page.IsTruncated === true && !page.NextContinuationToken) {
      return {
        ok: false,
        truncated: true,
        counted: rows.length,
        message: `TRUNCATED: only the first ${rows.length} keys were counted`,
      };
    }

    continuation = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuation);

  return {
    ok: true,
    rows,
    pages,
    truncated: false,
    requested: LIST_PAGE_LIMIT,
  };
};

const printReport = (report, { tiny }) => {
  console.log(`\nRoot: ${report.prefix}/`);

  if (report.total === 0) {
    console.log(
      "  0 objects — this root holds nothing, which is a fact and not a failure.",
    );
    return;
  }

  console.log(
    `  ${report.total} objects, ${(report.bytes / 1024).toFixed(1)} kB total`,
  );

  for (const tier of report.tiers) {
    console.log(
      `  ${tier.tier}: ${tier.count} objects, ${(tier.bytes / 1024).toFixed(1)} kB` +
        (tier.oldest || tier.newest
          ? `, stamps ${tier.oldest} .. ${tier.newest}`
          : ", no numeric stamp in key"),
    );
  }

  if (report.strangers.length > 0) {
    console.log(`  not-in-any-tier: ${report.strangers.length}`);

    for (const row of report.strangers) {
      console.log(
        `    ${row.key} (${String(row.size ?? 0)} B) — ${row.stranger}`,
      );
    }
  }

  if (tiny) {
    const tiny_rows = junkCandidates(report);
    console.log(
      `  junk candidates: reported, not touched (${tiny_rows.length} under ${JUNK_CANDIDATE_BYTES} B)`,
    );

    for (const row of tiny_rows) {
      console.log(
        `    ${row.key} — ${row.shape}; contents not read: this probe constructs no GET`,
      );
    }
  }
};

export const main = async (argv = process.argv.slice(2)) => {
  const { prefixes, prefixSource, requestedOnly } = inventoryTargets(argv);
  const tiny = argv.includes("--tiny");
  const client = makeClient();

  console.log(
    "s3-inventory: read-only. No PUT, no GET, no DELETE, no fs write.",
  );
  console.log(
    requestedOnly
      ? `Prefix from: ${prefixSource} (roots measured: ${prefixes.join(", ")})`
      : `Prefix from: ${prefixSource} (no --prefix, no CONTENT_S3_PREFIX)`,
  );

  if (!client) {
    console.log(
      "Could not reach the bucket: no AWS_ACCESS_KEY_ID / AWS_ACCESS_SECRET / AWS_BUCKET in this env.",
    );
    console.log(
      "Reporting nothing rather than zeros. Pass --env-file=.env.local to measure for real.",
    );
    return 1;
  }

  let code = 0;

  for (const prefix of prefixes) {
    let listing;

    try {
      listing = await listRoot(client.s3, client.bucket, prefix);
    } catch (err) {
      console.error(`\nRoot: ${prefix}/ — list failed: ${describeError(err)}`);
      code = 1;
      continue;
    }

    if (!listing.ok) {
      console.error(`\nRoot: ${prefix}/ — ${listing.message}`);
      code = 1;
      continue;
    }

    printReport(classifyInventoryRows(listing.rows, { prefix }), { tiny });
  }

  console.log(
    `\n${code === 0 ? "Inventory done." : "Inventory failed: see the errors above."} Nothing written.`,
  );

  return code;
};

const invokedDirectly =
  typeof process.argv[1] === "string" &&
  process.argv[1].endsWith("s3-inventory.mjs");

if (invokedDirectly) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(`\ns3-inventory: ${describeError(err)}`);
      process.exitCode = 1;
    });
}
