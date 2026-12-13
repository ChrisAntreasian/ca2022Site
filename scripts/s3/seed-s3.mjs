#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";

/** Every key public pages read - mirrors ContentKey in src/lib/content.server.ts. */
const CONTENT_KEYS = [
  "landing",
  "layout",
  "lego-mocs",
  "poems",
  "terms-of-service",
  "the-quintuplapus",
  "the-souljuicer",
  "web-experience",
];

// The same prefix the app writes under, or the app and this seed would disagree about where
// objects live. S3_DATA_PREFIX is this script's older name, kept for existing run commands.
const PREFIX =
  process.env.CONTENT_S3_PREFIX?.trim() ||
  process.env.S3_DATA_PREFIX?.trim() ||
  "data";

const requireEnv = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    console.error(
      `Missing ${name}. Pass --env-file=.env.local (or export the variable first).`,
    );
    process.exit(1);
  }

  return value;
};

const s3 = new S3Client({
  region: process.env.AWS_REGION?.trim() || "us-east-1",
  credentials: {
    accessKeyId: requireEnv("AWS_ACCESS_KEY_ID"),
    secretAccessKey: requireEnv("AWS_ACCESS_SECRET"),
  },
});

const bucket = requireEnv("AWS_BUCKET");

/** True when the object already exists in the bucket. Any other failure is fatal - never treat an
 *  outage as "absent", or a re-run would overwrite live content blind. */
const objectExists = async (key) => {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (err) {
    const name = err?.name ?? "";
    const code = err?.$metadata?.httpStatusCode;

    if (
      name === "NotFound" ||
      name === "NoSuchKey" ||
      code === 404 ||
      code === "404"
    ) {
      return false;
    }

    throw err;
  }
};

const seedKey = async (name, { overwrite }) => {
  const file = path.join("src", "data", `${name}.json`);

  if (!fs.existsSync(file)) {
    console.log(`  ${name}: no bundled file at ${file}`);
    return;
  }

  // Store the raw repo copy verbatim - it is already { name, timestamp, data }, the exact envelope a
  // public read expects. Re-serializing here would risk drift against what the build ships as fallback.
  const body = fs.readFileSync(file, "utf8");

  for (const scope of ["draft", "live"]) {
    const key = `${PREFIX}/${scope}/${name}.json`;

    if (!overwrite && (await objectExists(key))) {
      console.log(`  ${key}: already present (use --overwrite to replace)`);
      continue;
    }

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: "application/json",
      }),
    );

    console.log(`  ${key}: seeded`);
  }
};

const args = process.argv.slice(2);
const overwrite = args.includes("--overwrite");
// Positional names (no leading dash) restrict which keys to seed; otherwise all keys.
const selected = args.filter((a) => !a.startsWith("--"));
const keys = selected.length ? selected : CONTENT_KEYS;

console.log(`Seeding s3://${bucket}/${PREFIX}/ from src/data/`);
console.log(`Keys: ${keys.join(", ")}`);
console.log(
  overwrite
    ? "Mode: overwrite existing objects"
    : "Mode: skip existing objects",
);

for (const name of keys) {
  await seedKey(name, { overwrite });
}

console.log("Done.");
