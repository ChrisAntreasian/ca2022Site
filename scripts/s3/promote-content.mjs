#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

// The content-key list and the prefix rule are imported, not rewritten: a promote that accepted a
// different set of keys than the editor writes would elevate a set the app does not serve.
import { CONTENT_KEY_NAMES, PREFIX_RX } from "./upload-history.mjs";

/** Where dev edits land (`.env.local` sets CONTENT_S3_PREFIX to this) and where production reads. */
export const DEFAULT_PROMOTE_FROM = "dev-data";
export const DEFAULT_PROMOTE_TO = "data";

export const liveKeyFor = (prefix, name) => `${prefix}/live/${name}.json`;

export const historyTargetKeyFor = (sourceKey, fromPrefix, toPrefix) => {
  const marker = `${fromPrefix}/history/`;

  if (!sourceKey.startsWith(marker)) return null;

  return `${toPrefix}/history/${sourceKey.slice(marker.length)}`;
};

// ---------------------------------------------------------------------------
// The pure part: argument resolution, the per-key plan, the history plan, the apply gate.
// Everything below `main` is testable without a bucket, and the tests in
// `test/lib/promote-content.test.ts` never open a connection.
// ---------------------------------------------------------------------------

const USAGE =
  "Usage: promote-content.mjs [--from=<root>] [--to=<root>] [--apply] [--include-history] [--help]";

export const parseArgs = (argv = [], env = {}) => {
  let from;
  let to;
  let apply = false;
  let overwrite = false;
  let includeHistory = false;
  let help = false;

  for (const arg of argv) {
    if (arg === "--apply") {
      apply = true;
      continue;
    }

    if (arg === "--overwrite") {
      overwrite = true;
      continue;
    }

    if (arg === "--include-history") {
      includeHistory = true;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }

    if (arg.startsWith("--from=")) {
      from = arg.slice("--from=".length);
      continue;
    }

    if (arg.startsWith("--to=")) {
      to = arg.slice("--to=".length);
      continue;
    }

    throw new Error(`Unknown option "${arg}".\n${USAGE}`);
  }

  if (overwrite && !apply) {
    throw new Error(
      "--overwrite only means something with --apply: a dry run writes nothing, so nothing is replaced.",
    );
  }

  const envPrefix = env.CONTENT_S3_PREFIX?.trim() || undefined;
  const fromRoot = from ?? envPrefix ?? DEFAULT_PROMOTE_FROM;
  const toRoot = to ?? DEFAULT_PROMOTE_TO;

  const fromSource =
    from !== undefined
      ? "--from"
      : envPrefix
        ? "CONTENT_S3_PREFIX"
        : `the default root "${DEFAULT_PROMOTE_FROM}"`;
  const toSource =
    to !== undefined ? "--to" : `the default root "${DEFAULT_PROMOTE_TO}"`;

  for (const [label, value] of [
    ["--from", fromRoot],
    ["--to", toRoot],
  ]) {
    if (typeof value !== "string" || !PREFIX_RX.test(value)) {
      throw new Error(
        `${label}="${value}" is not a valid root: a prefix must be one lowercase path segment.`,
      );
    }
  }

  if (fromRoot === toRoot) {
    throw new Error(
      `--from and --to are both "${fromRoot}". Promoting a root onto itself would copy every object onto its own copy.`,
    );
  }

  return {
    apply,
    overwrite,
    includeHistory,
    help,
    from: fromRoot,
    to: toRoot,
    fromSource,
    toSource,
  };
};

/** The live-shape check: the bytes parse as JSON and resolve to a plain object, nothing narrower. */
export const inspectSourceBody = (body) => {
  let parsed;

  try {
    parsed = JSON.parse(String(body ?? ""));
  } catch (cause) {
    return {
      ok: false,
      bytes: Buffer.byteLength(String(body ?? ""), "utf8"),
      reason: `does not parse as JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }

  const isPlainObject =
    parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);

  if (!isPlainObject) {
    return {
      ok: false,
      bytes: Buffer.byteLength(String(body ?? ""), "utf8"),
      reason: `parses as ${Array.isArray(parsed) ? "an array" : parsed === null ? "null" : typeof parsed}, not the object a live content record is`,
    };
  }

  return {
    ok: true,
    bytes: Buffer.byteLength(String(body ?? ""), "utf8"),
    reason: "",
  };
};

/**
 * One row per content key. `source`/`target` are `{ body }` when the GET found the object and
 * `null` when it did not. Verdicts: `would-write`, `identical`, `refused`.
 */
export const buildPromotePlan = (
  entries = [],
  { fromPrefix = DEFAULT_PROMOTE_FROM, toPrefix = DEFAULT_PROMOTE_TO } = {},
) =>
  entries.map(({ name, source, target }) => {
    const sourceKey = liveKeyFor(fromPrefix, name);
    const targetKey = liveKeyFor(toPrefix, name);

    if (source === null) {
      return {
        name,
        sourceKey,
        targetKey,
        sourceBytes: null,
        targetBytes: null,
        verdict: "refused",
        reason: `absent from the source root: nothing at ${sourceKey} to promote`,
      };
    }

    const inspection = inspectSourceBody(source.body);

    if (!inspection.ok) {
      return {
        name,
        sourceKey,
        targetKey,
        sourceBytes: inspection.bytes,
        targetBytes: target
          ? Buffer.byteLength(String(target.body ?? ""), "utf8")
          : null,
        verdict: "refused",
        reason: `the source at ${sourceKey} is refused: ${inspection.reason}`,
      };
    }

    const targetBytes = target
      ? Buffer.byteLength(String(target.body ?? ""), "utf8")
      : null;

    if (target === null) {
      return {
        name,
        sourceKey,
        targetKey,
        sourceBytes: inspection.bytes,
        targetBytes: null,
        verdict: "would-write",
        reason: `absent from the target root (${inspection.bytes} B would be written)`,
      };
    }

    if (String(source.body) === String(target.body)) {
      return {
        name,
        sourceKey,
        targetKey,
        sourceBytes: inspection.bytes,
        targetBytes,
        verdict: "identical",
        reason: `byte-identical to the target (${inspection.bytes} B), nothing to do`,
      };
    }

    return {
      name,
      sourceKey,
      targetKey,
      sourceBytes: inspection.bytes,
      targetBytes,
      verdict: "would-write",
      reason: `differs from the target (${targetBytes} B there, ${inspection.bytes} B here)`,
    };
  });

/**
 * History promotion is additive: without `overwrite` an existing target object is skipped, and
 * `parseArgs` refuses `--overwrite` without `--apply`, so a dry run can never plan a replacement.
 */
export const planHistoryPromotion = ({
  sourceKeys = [],
  existingTargetKeys = new Set(),
  fromPrefix,
  toPrefix,
  overwrite = false,
} = {}) =>
  sourceKeys.map((sourceKey) => {
    const targetKey = historyTargetKeyFor(sourceKey, fromPrefix, toPrefix);

    if (targetKey === null) {
      return {
        sourceKey,
        targetKey: null,
        verdict: "refused",
        reason: `not under ${fromPrefix}/history/, so there is no target to map it onto`,
      };
    }

    const exists = existingTargetKeys.has(targetKey);

    if (!exists) {
      return {
        sourceKey,
        targetKey,
        verdict: "would-write",
        reason: `absent from ${toPrefix}/history/`,
      };
    }

    if (overwrite) {
      return {
        sourceKey,
        targetKey,
        verdict: "would-overwrite",
        reason: `already in ${toPrefix}/history/, replaced because --overwrite was passed with --apply`,
      };
    }

    return {
      sourceKey,
      targetKey,
      verdict: "skipped-exists",
      reason: `already in ${toPrefix}/history/, left alone (history promotion is additive)`,
    };
  });

/**
 * The all-or-nothing rule, stated in the help text: `--apply` refuses the WHOLE run before writing
 * when ANY key is refused, rather than writing what it could. A half-promoted root is a root where
 * the site serves some keys from dev and some from before.
 */
export const applyGate = (planRows = [], historyRows = []) => {
  const refused = [
    ...planRows.filter((row) => row.verdict === "refused"),
    ...historyRows.filter((row) => row.verdict === "refused"),
  ];

  return {
    canWrite: refused.length === 0,
    refused,
  };
};

export const dryRunClosingLine = ({
  wouldWrite,
  identical,
  refused,
  historyPlanned,
  historySkipped,
}) =>
  [
    "Dry run done.",
    `${wouldWrite} live key(s) would be written,`,
    `${identical} identical,`,
    `${refused} refused,`,
    `history: ${historyPlanned} would be written, ${historySkipped} skipped or refused.`,
    "Nothing written.",
  ].join(" ");

// ---------------------------------------------------------------------------
// The part below is the only part that talks to the bucket, and it only runs when this file is invoked.
// ---------------------------------------------------------------------------

const optionalEnv = (name) => {
  const value = process.env[name]?.trim();

  return value ? value : null;
};

const requireEnv = (name) => {
  const value = optionalEnv(name);

  if (!value) {
    console.error(
      `Missing ${name}. Pass --env-file=.env.local (or export the variable first).`,
    );
    process.exit(1);
  }

  return value;
};

const makeClient = () => {
  const accessKeyId = optionalEnv("AWS_ACCESS_KEY_ID");
  const secretAccessKey = optionalEnv("AWS_ACCESS_SECRET");
  const bucket = optionalEnv("AWS_BUCKET");

  if (!accessKeyId || !secretAccessKey || !bucket) {
    requireEnv("AWS_ACCESS_KEY_ID");
  }

  return {
    bucket,
    s3: new S3Client({
      region: optionalEnv("AWS_REGION") ?? "us-east-1",
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
};

const isNotFound = (err) => {
  const name = err?.name ?? "";
  const code = err?.$metadata?.httpStatusCode;

  return (
    name === "NotFound" ||
    name === "NoSuchKey" ||
    name === "NoSuchKeyException" ||
    code === 404 ||
    code === "404"
  );
};

const getObjectBody = async (s3, bucket, key) => {
  try {
    const result = await s3.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    const body = result.Body;

    if (body && typeof body.transformToString === "function") {
      return await body.transformToString();
    }

    return String(body ?? "");
  } catch (err) {
    if (isNotFound(err)) return null;

    throw err;
  }
};

/** One LIST for a whole prefix, paged. Read-only. */
const listKeys = async (s3, bucket, prefix) => {
  const keys = [];
  let continuation = undefined;

  do {
    const page = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuation,
      }),
    );

    for (const item of page.Contents ?? []) keys.push(item.Key);

    continuation = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuation);

  return keys;
};

const printHelp = () => {
  console.log(
    [
      "promote-content.mjs - promote the live tier of one bucket root onto another (dev-data/ -> data/ by default).",
      "",
      "  (no flags)     LIST both roots, GET each source and target object, print a per-key plan, write nothing",
      "  --apply        PUT the live keys the plan lists as would-write (never a partial run - see below)",
      '  --from=<root>  source root (default: CONTENT_S3_PREFIX, else "dev-data")',
      '  --to=<root>    target root (default: "data", the root production reads)',
      "  --include-history  also promote <from>/history/** under the same <to>/history/ tree, additive:",
      "                   an existing target object is skipped unless --overwrite is passed, and --overwrite",
      "                   only means something with --apply",
      "  --overwrite     with --apply, replace a history target that already exists (off: it is skipped)",
      "",
      "  ALL-OR-NOTHING: if ANY key's source is absent or fails the JSON/live-shape check, --apply refuses the",
      "  whole run before writing anything. A half-promoted root serves some keys from dev and some from before.",
      "",
      `  npm run promote:s3                       # dry run, ${DEFAULT_PROMOTE_FROM}/ -> ${DEFAULT_PROMOTE_TO}/`,
      `  node --env-file=.env.local scripts/s3/promote-content.mjs --apply   # write, under the user's authorization`,
    ].join("\n"),
  );
};

const main = async () => {
  const args = process.argv.slice(2);
  const parsed = parseArgs(args, process.env);

  if (parsed.help) {
    printHelp();

    return;
  }

  const {
    apply,
    overwrite,
    includeHistory,
    from: fromRoot,
    to: toRoot,
  } = parsed;
  const { bucket, s3 } = makeClient();

  console.log(`Bucket: s3://${bucket}/`);
  console.log(
    `Promote: ${fromRoot}/ -> ${toRoot}/  (from: ${parsed.fromSource}, to: ${parsed.toSource})`,
  );
  console.log(
    `Mode: ${
      apply
        ? "APPLY - live keys the plan lists would be PUT"
        : "dry run - nothing will be written (pass --apply to write)"
    }`,
  );

  if (toRoot === "data") {
    console.log(
      `Note: "data" is the root a public page reads. Objects written here are the objects the live site serves from.`,
    );
  }

  // 1. The live tier: one GET per side of the seven keys.
  const entries = [];

  for (const name of CONTENT_KEY_NAMES) {
    const [sourceBody, targetBody] = await Promise.all([
      getObjectBody(s3, bucket, liveKeyFor(fromRoot, name)),
      getObjectBody(s3, bucket, liveKeyFor(toRoot, name)),
    ]);

    entries.push({
      name,
      source: sourceBody === null ? null : { body: sourceBody },
      target: targetBody === null ? null : { body: targetBody },
    });
  }

  const plan = buildPromotePlan(entries, {
    fromPrefix: fromRoot,
    toPrefix: toRoot,
  });

  console.log(`\nLive keys (${plan.length}):`);

  for (const row of plan) {
    const targetText =
      row.targetBytes === null ? "absent" : `${row.targetBytes} B`;

    console.log(
      `  ${row.name}: ${row.sourceBytes === null ? "absent" : `${row.sourceBytes} B`} -> ${targetText}  [${row.verdict}] ${row.reason}`,
    );
  }

  // 2. Optional history promotion: two LISTs, no GETs, verdicts are additive.
  let historyRows = [];

  if (includeHistory) {
    const [sourceKeys, targetKeys] = await Promise.all([
      listKeys(s3, bucket, `${fromRoot}/history/`),
      listKeys(s3, bucket, `${toRoot}/history/`),
    ]);
    const existingTargets = new Set(targetKeys);

    historyRows = planHistoryPromotion({
      sourceKeys,
      existingTargetKeys: existingTargets,
      fromPrefix: fromRoot,
      toPrefix: toRoot,
      overwrite,
    });

    console.log(
      `\nHistory objects under ${fromRoot}/history/ (${sourceKeys.length}), additive into ${toRoot}/history/:`,
    );

    for (const row of historyRows) {
      console.log(
        `  ${row.sourceKey} -> ${row.targetKey ?? "(no target)"}  [${row.verdict}] ${row.reason}`,
      );
    }
  }

  // 3. The gate. Refused rows block the whole apply run, before any PUT.
  const gate = applyGate(plan, historyRows);
  const refused = gate.refused;

  if (refused.length > 0) {
    console.log(`\nRefused (${refused.length}):`);

    for (const row of refused) {
      console.log(`  REFUSED ${row.name ?? row.sourceKey}: ${row.reason}`);
    }
  }

  const wouldWrite = plan.filter((row) => row.verdict === "would-write");
  const identical = plan.filter((row) => row.verdict === "identical");
  const historyPlanned = historyRows.filter(
    (row) => row.verdict === "would-write" || row.verdict === "would-overwrite",
  );
  const historySkipped = historyRows.length - historyPlanned.length;

  if (!apply) {
    console.log(
      "\n" +
        dryRunClosingLine({
          wouldWrite: wouldWrite.length,
          identical: identical.length,
          refused: plan.filter((row) => row.verdict === "refused").length,
          historyPlanned: historyPlanned.length,
          historySkipped,
        }),
    );

    if (refused.length > 0) {
      console.log(
        "Note: --apply would refuse the whole run while any key above is refused - fix the source before applying.",
      );
    }

    return;
  }

  if (!gate.canWrite) {
    console.error(
      `\nApply refused: ${refused.length} key(s) are bad (listed above). Nothing was written - promote is all-or-nothing.`,
    );
    process.exitCode = 1;

    return;
  }

  let written = 0;

  for (const row of wouldWrite) {
    const body = await getObjectBody(
      s3,
      bucket,
      liveKeyFor(fromRoot, row.name),
    );

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: liveKeyFor(toRoot, row.name),
        Body: body,
        ContentType: "application/json",
      }),
    );

    written += 1;
    console.log(`  ${liveKeyFor(toRoot, row.name)}: written`);
  }

  for (const row of historyPlanned) {
    const body = await getObjectBody(s3, bucket, row.sourceKey);

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: row.targetKey,
        Body: body,
        ContentType: "application/json",
      }),
    );

    written += 1;
    console.log(`  ${row.targetKey}: written`);
  }

  console.log(
    `Done. Wrote ${written} object(s) (${wouldWrite.length} live key(s)${includeHistory ? `, ${historyPlanned.length} history object(s)` : ""}), ${identical.length} identical left alone.`,
  );
};

const invokedDirectly =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
  await main();
}
