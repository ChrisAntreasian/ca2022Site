import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

import {
  deleteClosingLine,
  deleteKeyDecision,
  parseDeleteArgs,
} from "../../scripts/delete-s3-object.mjs";

const execFileAsync = promisify(execFile);
const source = readFileSync("scripts/delete-s3-object.mjs", "utf8");

/**
 * Card T15 gave the repo its first bucket DELETE tool, so the safety of that tool is the behaviour this file
 * tests. It runs the script the way the card ran it - dry run, real env file - for the refusal checks, and
 * never reaches the real bucket: the only assertions that could delete something assert the *refusal* before
 * a request is issued.
 */

describe("delete-s3-object: the guard before the delete", () => {
  it("refuses a key that lives outside the root it was named under", () => {
    const decision = deleteKeyDecision("data/draft/poems.json", "dev-data");

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain('outside the named root "dev-data/"');
  });

  it("refuses a root itself, because a prefix is not an object", () => {
    for (const key of [
      "dev-data",
      "dev-data/",
      "dev-data/draft",
      "dev-data/draft/",
    ]) {
      const decision = deleteKeyDecision(key, "dev-data");

      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain("a delete names one object");
    }
  });

  it("refuses a path that carries no content key", () => {
    const decision = deleteKeyDecision(
      "dev-data/history/draft/nonsense/999999.json",
      "dev-data",
    );

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("no content key appears in the path");
  });

  it("accepts the two dev-root objects the card was authorized to remove", () => {
    for (const key of [
      "dev-data/draft/poems.json",
      "dev-data/history/draft/poems/400.json",
    ]) {
      const decision = deleteKeyDecision(key, "dev-data");

      expect(decision.allowed).toBe(true);
      expect(decision.key).toBe(key);
      expect(decision.reason).toContain("named by a person");
    }
  });

  it("parses no flag that means delete-everything", () => {
    expect(() => parseDeleteArgs(["--prefix=dev-data", "--all"])).toThrow(
      /Unrecognised argument/u,
    );
    expect(() => parseDeleteArgs(["--prefix=dev-data", "--recursive"])).toThrow(
      /Unrecognised argument/u,
    );
    expect(parseDeleteArgs(["--prefix=dev-data"]).keys).toEqual([]);
    expect(parseDeleteArgs(["--prefix=dev-data", "--apply"]).apply).toBe(true);
    expect(
      parseDeleteArgs([
        "--prefix=dev-data",
        "--key=dev-data/draft/poems.json",
        "--apply",
      ]).keys,
    ).toEqual(["dev-data/draft/poems.json"]);
  });

  it("dies before a delete when no key was named, and without credentials when --apply was named", async () => {
    const noKey = await execFileAsync(
      process.execPath,
      ["scripts/delete-s3-object.mjs", "--prefix=dev-data"],
      { env: { ...process.env, AWS_ACCESS_KEY_ID: "", AWS_ACCESS_SECRET: "" } },
    ).then(
      () => ({ code: 0, stderr: "" }),
      (error) => ({ code: error.code, stderr: String(error.stderr ?? "") }),
    );

    expect(noKey.code).not.toBe(0);
    expect(noKey.stderr).toContain("No --key was named");

    const applyWithoutCreds = await execFileAsync(
      process.execPath,
      [
        "scripts/delete-s3-object.mjs",
        "--prefix=dev-data",
        "--key=dev-data/draft/poems.json",
        "--apply",
      ],
      { env: { ...process.env, AWS_ACCESS_KEY_ID: "", AWS_ACCESS_SECRET: "" } },
    ).then(
      () => ({ code: 0, stderr: "" }),
      (error) => ({ code: error.code, stderr: String(error.stderr ?? "") }),
    );

    expect(applyWithoutCreds.code).not.toBe(0);
    expect(applyWithoutCreds.stderr).toContain("Refusing to write");
  });

  it("keeps its closing line honest about there being no undo", () => {
    const line = deleteClosingLine({ deleted: 1, refused: 0, missing: 0 });

    expect(line).toContain("deleted 1");
    expect(line).toContain("no undo in this repo");
    expect(line).toContain("seed-s3.mjs");
  });

  it("holds the bulk commands, the write commands, and fs calls out of the file it ships", () => {
    for (const forbidden of [
      "DeleteObjectsCommand",
      "PutObjectCommand",
      "CopyObjectCommand",
      "CreateBucketCommand",
      "writeFile",
      "mkdirSync",
      "rmSync",
      '"--all"',
      '"--recursive"',
    ]) {
      expect(source).not.toContain(forbidden);
    }

    expect(source).toContain("DeleteObjectCommand");
    expect(source).toContain("ListObjectsV2Command");
  });
});
