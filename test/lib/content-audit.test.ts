import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "scripts",
  "content",
  "audit-local.mjs",
);
const REPO_DATA_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "src",
  "data",
);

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

function runAudit(root?: string) {
  const args = [SCRIPT];
  if (root !== undefined) {
    args.push(`--root=${root}`);
  }
  return execFileSync(process.execPath, args, {
    cwd: process.cwd(),
    encoding: "utf8",
  });
}

function rowFor(output: string, key: string) {
  const lines = output.split(/\r?\n/);
  const line = lines.find((entry) => entry.startsWith(`${key} `));
  if (line === undefined) {
    throw new Error(`no audit row for key ${key}`);
  }
  return line;
}

async function writeJson(file: string, value: unknown) {
  await writeFile(file, JSON.stringify(value), "utf8");
}

async function snapshotTree(dir: string) {
  const files: string[] = [];
  async function walk(current: string) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const info = await stat(full);
        files.push(`${path.relative(dir, full)}:${info.size}`);
      }
    }
  }
  await walk(dir);
  return files.sort();
}

let fixtureRoot: string;
let landingDraftBytes: number;
let landingLiveBytes: number;

beforeAll(async () => {
  fixtureRoot = await mkdtemp(path.join(tmpdir(), "content-audit-"));
  await mkdir(path.join(fixtureRoot, "draft"), { recursive: true });
  await mkdir(path.join(fixtureRoot, "live"), { recursive: true });

  const landingDraft = {
    name: "landing",
    timestamp: 111,
    data: "draft".repeat(10),
  };
  const landingLive = {
    name: "landing",
    timestamp: 222,
    data: "live-copy".repeat(50),
  };
  await writeJson(
    path.join(fixtureRoot, "draft", "landing.json"),
    landingDraft,
  );
  await writeJson(path.join(fixtureRoot, "live", "landing.json"), landingLive);
  landingDraftBytes = Buffer.byteLength(JSON.stringify(landingDraft));
  landingLiveBytes = Buffer.byteLength(JSON.stringify(landingLive));

  await writeJson(path.join(fixtureRoot, "draft", "the-quintuplapus.json"), {
    name: "the-quintuplapus",
    timestamp: 333,
    data: "\u00e2\u20ac\u2122corrupt",
  });
  await writeJson(path.join(fixtureRoot, "live", "the-quintuplapus.json"), {
    name: "the-quintuplapus",
    timestamp: 444,
    data: "clean copy",
  });

  await mkdir(path.join(fixtureRoot, "history", "landing"), {
    recursive: true,
  });
  await writeJson(
    path.join(fixtureRoot, "history", "landing", "1600000000000.json"),
    {
      name: "landing",
      timestamp: 1600000000000,
      data: "x".repeat(300),
    },
  );
  await writeFile(
    path.join(fixtureRoot, "history", "landing", "1700000000000.json"),
    "{}",
  );

  await mkdir(path.join(fixtureRoot, "history", "the-quintuplapus"), {
    recursive: true,
  });
  await writeJson(
    path.join(fixtureRoot, "history", "the-quintuplapus", "1600000000001.json"),
    {
      name: "the-quintuplapus",
      timestamp: 1600000000001,
      data: "y".repeat(300),
    },
  );

  await mkdir(path.join(fixtureRoot, "history", "draft", "poems"), {
    recursive: true,
  });
  await writeJson(
    path.join(fixtureRoot, "history", "draft", "poems", "1600000000002.json"),
    {
      name: "poems",
      timestamp: 1600000000002,
      data: "z".repeat(300),
    },
  );
  await writeFile(
    path.join(fixtureRoot, "history", "draft", "poems", "111.json"),
    "{}",
  );

  await mkdir(path.join(fixtureRoot, "history", "live", "the-souljuicer"), {
    recursive: true,
  });
  await writeJson(
    path.join(
      fixtureRoot,
      "history",
      "live",
      "the-souljuicer",
      "1600000000003.json",
    ),
    {
      name: "the-souljuicer",
      timestamp: 1600000000003,
      data: "w".repeat(300),
    },
  );
});

afterAll(async () => {
  if (fixtureRoot !== undefined) {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});

describe("scripts/content/audit-local.mjs", () => {
  it("prints one row per content key and exits 0 against a fixture root", () => {
    const out = runAudit(fixtureRoot);
    expect(out).toContain("Local content audit");
    for (const key of CONTENT_KEYS) {
      expect(rowFor(out, key)).toContain(key);
    }
    expect(out).toContain(`Keys audited: ${CONTENT_KEYS.length}`);
  });

  it("reports draft and live bytes with their timestamps and the delta", () => {
    const out = runAudit(fixtureRoot);
    const landing = rowFor(out, "landing");
    expect(landing).toContain(`${landingDraftBytes} B @111`);
    expect(landing).toContain(`${landingLiveBytes} B @222`);
    const delta = landingDraftBytes - landingLiveBytes;
    expect(landing).toContain(`${delta > 0 ? "+" : ""}${delta} B`);
  });

  it("counts mojibake pattern hits per draft and live file", () => {
    const out = runAudit(fixtureRoot);
    const quintuplapus = rowFor(out, "the-quintuplapus");
    expect(quintuplapus).toMatch(/mojibake 1\/0/);
    expect(rowFor(out, "landing")).toMatch(/mojibake 0\/0/);
  });

  it("counts flat and tiered history copies and flags copies under 200 bytes", () => {
    const out = runAudit(fixtureRoot);
    expect(rowFor(out, "landing")).toMatch(/hist 2\/0\/0/);
    expect(rowFor(out, "landing")).toMatch(/tiny 1/);
    expect(rowFor(out, "the-quintuplapus")).toMatch(/hist 1\/0\/0/);
    expect(rowFor(out, "poems")).toMatch(/hist 0\/2\/0/);
    expect(rowFor(out, "poems")).toMatch(/tiny 1/);
    expect(rowFor(out, "the-souljuicer")).toMatch(/hist 0\/0\/1/);
  });

  it("keeps absent keys in the table instead of dropping them", () => {
    const out = runAudit(fixtureRoot);
    const lego = rowFor(out, "lego-mocs");
    expect(lego).toContain("absent");
    expect(lego).toContain("absent");
    expect(rowFor(out, "the-cloud-magician")).toContain("absent");
  });

  it("summarizes draft, live, tiny and mojibake counts", () => {
    const out = runAudit(fixtureRoot);
    expect(out).toContain("draft copies: 2");
    expect(out).toContain("live copies: 2");
    expect(out).toContain("tiny history copies: 2");
    expect(out).toContain("mojibake-flagged draft/live files: 1");
  });

  it("runs read-only against the real tree and leaves src/data untouched", async () => {
    const before = await snapshotTree(REPO_DATA_ROOT);
    const out = runAudit();
    const after = await snapshotTree(REPO_DATA_ROOT);
    expect(out).toContain("Local content audit");
    expect(out).toContain(`Keys audited: ${CONTENT_KEYS.length}`);
    expect(after).toEqual(before);
  });

  it("never writes a fixture tree it was pointed at", async () => {
    const bare = await mkdtemp(path.join(tmpdir(), "content-audit-bare-"));
    try {
      const before = await snapshotTree(bare);
      runAudit(bare);
      const after = await snapshotTree(bare);
      expect(after).toEqual(before);
      expect(after).toEqual([]);
      const draftDir = await readdir(bare);
      expect(draftDir).toEqual([]);
    } finally {
      await rm(bare, { recursive: true, force: true });
    }
  });
});
