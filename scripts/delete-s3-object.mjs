#!/usr/bin/env node
/**
 * scripts/delete-s3-object.mjs - the repo's first bucket DELETE tool.
 *
 * It exists because card T15 was authorized to remove two named objects and the repo had no way to name one.
 * Everything about it is deliberately narrow:
 *
 * - One object per `--key`, and `--key` is required in front of `--apply`. There is no `--all`, no
 *   `--recursive`, no prefix delete: a prefix is never an object.
 * - The key must sit inside the `--prefix` root it is named with, and must end in `.json`. A key outside the
 *   root, or a root itself, is refused with a message that says what was refused.
 * - A dry run confirms the key exists by LISTing the root - the tool never guesses a key out of nowhere, and
 *   never issues a DELETE for something it has not confirmed is there.
 * - Deleted keys are printed one per line, and the closing line counts them. Reversal is not possible from
 *   this repo: a deleted bucket object is gone, and the only way to put a content draft back is
 *   `node --env-file=.env.local scripts/seed-s3.mjs --prefix=<root>`, which seeds from the bundled payloads.
 */

import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";

const CONTENT_KEYS = [
  "about",
  "contact",
  "landing",
  "layout",
  "poems",
  "privacy-policy",
  "terms-of-service",
  "the-quintuplapus",
  "the-souljuicer",
  "web-experience",
];

const envName = "AWS_ACCESS_KEY_ID";
const bucketEnvName = "AWS_BUCKET";
const secretEnvName = "AWS_ACCESS_SECRET";
const regionEnvName = "AWS_REGION";

const die = (message) => {
  console.error(message);
  process.exit(1);
};

const envValue = (name) => process.env[name]?.trim() ?? "";

const stripJson = (value) =>
  value.toLowerCase().endsWith(".json") ? value.slice(0, -5) : value;

export const parseDeleteArgs = (args = []) => {
  const keys = [];
  let prefix = null;
  let apply = false;

  for (const arg of args) {
    if (arg === "--help" || arg === "-h")
      return { help: true, keys, prefix, apply };

    if (arg === "--apply") {
      apply = true;
      continue;
    }

    if (arg.startsWith("--key=")) {
      keys.push(arg.slice("--key=".length).trim());
      continue;
    }

    if (arg.startsWith("--prefix=")) {
      prefix = arg
        .slice("--prefix=".length)
        .trim()
        .replace(/^\/+|\/+$/gu, "");
      continue;
    }

    throw new Error(`Unrecognised argument: ${arg}\n\n${helpText}`);
  }

  return { help: false, keys, prefix, apply };
};

/**
 * A key is deletable only when it is a full object key inside the root it was named under. Two refusals do
 * the work: a key outside the root (which would be someone else's object), and a key that is the root or a
 * directory-style prefix (which would be a request to delete many objects at once).
 */
export const deleteKeyDecision = (key, prefix) => {
  const cleaned = String(key ?? "")
    .trim()
    .replace(/^\/+/, "");

  if (cleaned.length === 0)
    return { allowed: false, key: cleaned, reason: "empty key" };

  if (!cleaned.endsWith(".json"))
    return {
      allowed: false,
      key: cleaned,
      reason:
        "not a full object key: a delete names one object, and objects here end in .json",
    };

  const root = String(prefix ?? "")
    .trim()
    .replace(/^\/+|\/+$/gu, "");

  if (root.length === 0)
    return {
      allowed: false,
      key: cleaned,
      reason: "no --prefix root was named",
    };

  if (!cleaned.startsWith(`${root}/`))
    return {
      allowed: false,
      key: cleaned,
      reason: `outside the named root "${root}/": this tool deletes only objects inside the root it was given`,
    };

  const segments = cleaned
    .slice(root.length + 1)
    .split("/")
    .map((segment) => stripJson(segment));
  const named = segments.find((segment) => CONTENT_KEYS.includes(segment));

  if (named === undefined)
    return {
      allowed: false,
      key: cleaned,
      reason: `no content key appears in the path (this repo's keys: ${CONTENT_KEYS.join(", ")})`,
    };

  return {
    allowed: true,
    key: cleaned,
    reason: "one object, inside the named root, named by a person",
  };
};

export const deleteClosingLine = ({ deleted, refused, missing }) =>
  `Done: deleted ${deleted}, refused ${refused}, not-found ${missing}. A bucket delete has no undo in this repo: a content draft comes back only through seed-s3.mjs.`;

const helpText = `
Usage: node --env-file=.env.local scripts/delete-s3-object.mjs --prefix=<root> --key=<exact object key> [--key=...] [--apply]

  --prefix=<root>   Required. The root the named key must sit inside, for example --prefix=dev-data.
  --key=<key>       Required, repeatable. The full object key, for example dev-data/draft/poems.json.
  --apply           Run the DELETE. Without it the tool lists what it found and what it would delete.

There is no --all and no prefix delete: a prefix is not an object.
`.trim();

export const main = async (args = process.argv.slice(2)) => {
  let parsed;

  try {
    parsed = parseDeleteArgs(args);
  } catch (error) {
    die(error instanceof Error ? error.message : String(error));
    return;
  }

  const { help, keys, prefix, apply } = parsed;

  if (help) {
    console.log(helpText);
    return;
  }

  const root = String(prefix ?? "")
    .trim()
    .replace(/^\/+|\/+$/gu, "");

  if (root.length === 0)
    die(`A --prefix root is required. Try --prefix=dev-data.\n\n${helpText}`);

  if (keys.length === 0)
    die(
      `No --key was named. Name one object: --key=${root}/draft/poems.json\n\n${helpText}`,
    );

  if (apply && !envValue(envName))
    die(
      `--apply was passed without ${envName}. Refusing to write. Add --env-file=.env.local`,
    );

  const credsOk =
    Boolean(envValue(envName)) &&
    Boolean(envValue(secretEnvName)) &&
    Boolean(envValue(bucketEnvName));

  if (!credsOk) {
    die(
      `Missing S3 credentials. ${[envName, secretEnvName, bucketEnvName, regionEnvName].filter((name) => !envValue(name)).join(", ")} not found in this environment. Add --env-file=.env.local`,
    );
  }

  const client = new S3Client({
    region: envValue(regionEnvName) || "us-east-1",
    credentials: {
      accessKeyId: envValue(envName),
      secretAccessKey: envValue(secretEnvName),
    },
  });

  const bucket = envValue(bucketEnvName);
  const prefixWithSlash = `${root}/`;
  const listed = new Map();

  let continuation = undefined;

  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefixWithSlash,
        ContinuationToken: continuation,
      }),
    );

    for (const item of page.Contents ?? [])
      listed.set(item.Key, { size: item.Size ?? 0 });

    continuation = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuation);

  let deleted = 0;
  let refused = 0;
  let missing = 0;

  console.log(
    `Bucket: s3://${bucket}  Root: ${root}/  Objects under the root: ${listed.size}  Key(s) named: ${keys.length}${apply ? "  APPLY" : "  (dry run, nothing deleted)"}`,
  );

  for (const key of keys) {
    const decision = deleteKeyDecision(key, root);

    if (!decision.allowed) {
      refused += 1;
      console.log(`  REFUSED ${key}: ${decision.reason}`);
      continue;
    }

    const found = listed.get(decision.key);

    if (!found) {
      missing += 1;
      console.log(
        `  NOT THERE ${decision.key}: nothing under ${root}/ carries that key.`,
      );
      continue;
    }

    if (!apply) {
      console.log(`  WOULD DELETE ${decision.key}  ${found.size} B`);
      continue;
    }

    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: decision.key }),
    );
    deleted += 1;
    console.log(`  DELETED ${decision.key}  (was ${found.size} B)`);
  }

  console.log(deleteClosingLine({ deleted, refused, missing }));

  if (apply && deleted > 0)
    console.log(
      `Re-measure with: node --env-file=.env.local scripts/s3-inventory.mjs --prefix=${root}`,
    );
};

const entry = process.argv[1] ?? "";

if (
  entry.endsWith("delete-s3-object.mjs") ||
  entry.endsWith("delete-s3-object")
)
  main().catch((error) =>
    die(`AWS could not finish the request: ${error?.name ?? error}`),
  );
