#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";

const CONTENT_KEYS = [
  "cloud-magician-prelims",
  "landing",
  "layout",
  "lego-mocs",
  "poems",
  "terms-of-service",
  "the-cloud-magician",
  "the-quintuplapus",
  "the-souljuicer",
  "web-experience",
];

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
