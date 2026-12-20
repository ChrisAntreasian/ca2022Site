import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const RESOURCE_TO_KEY = {
  "cloud-magician": "the-cloud-magician",
  "cloud-magician-prelims": "cloud-magician-prelims",
  landing: "landing",
  layout: "layout",
  "lego-mocs": "lego-mocs",
  poems: "poems",
  "terms-of-service": "terms-of-service",
  quintuplapus: "the-quintuplapus",
  souljuicer: "the-souljuicer",
  "web-experience": "web-experience",
};

const TINY_BYTES = 200;

const PATTERNS = [
  "\u00e2\u20ac\u2122",
  "\u00e2\u20ac\u02dc",
  "\u00e2\u20ac\u0153",
  "\u00e2\u20ac\u009d",
  "\u00e2\u20ac\u201c",
  "\u00e2\u20ac\u201d",
  "\u00e2\u20ac\u00a6",
  "\u00c2",
  "\u0393\u00c7\u00d6",
  "\u0393\u00c7\u00a3",
  "\u0393\u00c7\u00a5",
  "\u00c3\u00a9",
  "\u00c3\u00a8",
  "\u00c3\u00a2",
  "\ufffd",
];

function parseRootArg(argv) {
  const arg = argv.find((entry) => entry.startsWith("--root="));
  if (arg === undefined) {
    return path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "src",
      "data",
    );
  }
  return path.resolve(arg.slice("--root=".length));
}

async function jsonFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }
    const full = path.join(dir, entry.name);
    const info = await stat(full);
    files.push({ name: entry.name, bytes: info.size });
  }
  return files;
}

async function fileState(file) {
  try {
    const info = await stat(file);
    let timestamp = null;
    try {
      const parsed = JSON.parse(await readFile(file, "utf8"));
      if (
        parsed !== null &&
        typeof parsed === "object" &&
        typeof parsed.timestamp === "number"
      ) {
        timestamp = parsed.timestamp;
      }
    } catch {
      timestamp = null;
    }
    return { present: true, bytes: info.size, timestamp };
  } catch {
    return { present: false, bytes: 0, timestamp: null };
  }
}

async function countMojibakeHits(file) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return 0;
  }
  return PATTERNS.filter((pattern) => text.includes(pattern)).length;
}

function cell(state) {
  if (!state.present) {
    return "absent";
  }
  return `${state.bytes} B @${state.timestamp ?? "?"}`;
}

async function auditKey(root, key) {
  const draftFile = path.join(root, "draft", `${key}.json`);
  const liveFile = path.join(root, "live", `${key}.json`);
  const draft = await fileState(draftFile);
  const live = await fileState(liveFile);
  const flat = await jsonFiles(path.join(root, "history", key));
  const tieredDraft = await jsonFiles(path.join(root, "history", "draft", key));
  const tieredLive = await jsonFiles(path.join(root, "history", "live", key));
  const allHistory = [...flat, ...tieredDraft, ...tieredLive];
  const tiny = allHistory.filter((file) => file.bytes < TINY_BYTES).length;
  const draftMojibake = draft.present
    ? await countMojibakeHits(draftFile)
    : null;
  const liveMojibake = live.present ? await countMojibakeHits(liveFile) : null;
  const delta = draft.present && live.present ? draft.bytes - live.bytes : null;
  return {
    key,
    draft,
    live,
    delta,
    flatCount: flat.length,
    tieredDraftCount: tieredDraft.length,
    tieredLiveCount: tieredLive.length,
    tiny,
    draftMojibake,
    liveMojibake,
  };
}

function formatRow(row) {
  const keyCell = `${row.key}`;
  const draftCell = cell(row.draft);
  const liveCell = cell(row.live);
  const deltaCell =
    row.delta === null ? "-" : `${row.delta > 0 ? "+" : ""}${row.delta} B`;
  const historyCell = `${row.flatCount}/${row.tieredDraftCount}/${row.tieredLiveCount}`;
  const tinyCell = String(row.tiny);
  const mojibakeCell =
    row.draftMojibake === null && row.liveMojibake === null
      ? "-"
      : `${row.draftMojibake ?? "-"}/${row.liveMojibake ?? "-"}`;
  return [
    keyCell.padEnd(26),
    draftCell.padEnd(26),
    liveCell.padEnd(26),
    deltaCell.padEnd(10),
    `hist ${historyCell}`.padEnd(16),
    `tiny ${tinyCell}`.padEnd(9),
    `mojibake ${mojibakeCell}`,
  ].join(" ");
}

async function main() {
  const root = parseRootArg(process.argv.slice(2));
  const keys = Object.values(RESOURCE_TO_KEY).sort();
  console.log("Local content audit (read-only; nothing is written).");
  console.log(`Root: ${root}`);
  console.log("");
  console.log(
    [
      "key".padEnd(26),
      "draft".padEnd(26),
      "live".padEnd(26),
      "delta".padEnd(10),
      "history (flat/tiered-draft/tiered-live)".padEnd(16),
      "tiny (<200 B)".padEnd(9),
      "mojibake (draft/live)",
    ].join(" "),
  );

  const rows = [];
  for (const key of keys) {
    const row = await auditKey(root, key);
    rows.push(row);
    console.log(formatRow(row));
  }

  const withDraft = rows.filter((row) => row.draft.present).length;
  const withLive = rows.filter((row) => row.live.present).length;
  const tinyTotal = rows.reduce((sum, row) => sum + row.tiny, 0);
  const mojibakeFiles = rows.reduce(
    (sum, row) => sum + (row.draftMojibake ?? 0) + (row.liveMojibake ?? 0),
    0,
  );
  console.log("");
  console.log(
    `Keys audited: ${rows.length}; draft copies: ${withDraft}; live copies: ${withLive}; tiny history copies: ${tinyTotal}; mojibake-flagged draft/live files: ${mojibakeFiles}.`,
  );
  console.log("Audit complete. Exit 0: the audit reports; it never fixes.");
}

main().catch((error) => {
  console.error("Local content audit crashed:", error);
  process.exitCode = 1;
});
