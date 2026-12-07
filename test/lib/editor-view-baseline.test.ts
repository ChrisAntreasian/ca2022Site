import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeCookies } from "../routes/fakeCookies";
import { loadResult } from "../routes/loadResult";
import { guardDataTree } from "./support/dataTree";

/** The pinned stamp every seeded draft in this file carries. */
const SEEDED_STAMP = 1793775110415;

/** A wall-clock stamp well clear of the seeded one, so a save's own number is recognisable as not-seeded. */
const SAVE_WALL_CLOCK = 1799999999999;

const EDITOR_EDIT_KEY = "view-baseline-stationary-key";
const EDITOR_SESSION_SECRET = "view-baseline-signing-secret";

const KEYS = {
  terms: "terms-of-service",
  poems: "poems",
} as const;

const env: Record<string, string | undefined> = {};

const privateEnvModule = () => ({
  get ENABLE_CONTENT_EDITOR() {
    return env.ENABLE_CONTENT_EDITOR;
  },
  get CONTENT_LIVE_SOURCE() {
    return env.CONTENT_LIVE_SOURCE;
  },
  get CONTENT_S3_PREFIX() {
    return env.CONTENT_S3_PREFIX;
  },
  get CONTENT_LOCAL_MIRROR() {
    return env.CONTENT_LOCAL_MIRROR;
  },
  get EDITOR_EDIT_KEY() {
    return env.EDITOR_EDIT_KEY;
  },
  get EDITOR_SESSION_SECRET() {
    return env.EDITOR_SESSION_SECRET;
  },
  get AWS_ACCESS_KEY_ID() {
    return env.AWS_ACCESS_KEY_ID;
  },
  get AWS_ACCESS_SECRET() {
    return env.AWS_ACCESS_SECRET;
  },
  get AWS_BUCKET() {
    return env.AWS_BUCKET;
  },
  get AWS_REGION() {
    return env.AWS_REGION;
  },
  get VITE_AWS_ACCESS_KEY_ID() {
    return env.VITE_AWS_ACCESS_KEY_ID;
  },
  get VITE_AWS_ACCESS_SECRET() {
    return env.VITE_AWS_ACCESS_SECRET;
  },
  get VITE_AWS_BUCKET() {
    return env.VITE_AWS_BUCKET;
  },
  get VITE_AWS_REGION() {
    return env.VITE_AWS_REGION;
  },
});

/** Names this suite counts as bucket contact, so "no bucket was touched" is a measured fact and not a mode guess. */
let s3Contacts: string[] = [];

const s3TrapModule = () => {
  const contact = (name: string) => {
    throw new Error(
      `bucket contact attempted by a filesystem-store suite: #lib/s3 ${name}`,
    );
  };

  const trap = (name: string) => () => {
    s3Contacts.push(name);
    contact(name);
  };

  return {
    initS3: trap("initS3"),
    getS3Client: trap("getS3Client"),
    getOptionalS3Bucket: trap("getOptionalS3Bucket"),
    s3BodyToString: trap("s3BodyToString"),
    getS3File: trap("getS3File"),
    uploadS3File: trap("uploadS3File"),
    deleteS3File: trap("deleteS3File"),
    headS3File: trap("headS3File"),
  };
};

const originalCwd = process.cwd();
let sandbox = "";

guardDataTree("editor-view-baseline.test.ts");

const draftPath = (key: string) =>
  path.join(sandbox, "src", "data", "draft", `${key}.json`);

const draftHistoryDir = (key: string) =>
  path.join(sandbox, "src", "data", "history", "draft", key);

const readDraftStamp = (key: string): number =>
  JSON.parse(fs.readFileSync(draftPath(key), "utf8")).timestamp as number;

const readDraftBytes = (key: string): string =>
  fs.readFileSync(draftPath(key), "utf8");

/** Every file under `src/data`, as `relative path -> bytes`, which is what "byte-identical" is compared on. */
const treeSnapshot = (
  relative = path.join("src", "data"),
): Record<string, string> => {
  const root = path.join(sandbox, relative);

  if (!fs.existsSync(root)) return {};

  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        walk(full);
        continue;
      }

      out[path.relative(sandbox, full).split(path.sep).join("/")] =
        fs.readFileSync(full, "utf8");
    }
  };

  walk(root);

  return out;
};

/** The filed history copies under a key's draft history tier, newest-first by name. */
const filedCopies = (key: string): string[] => {
  const dir = draftHistoryDir(key);

  if (!fs.existsSync(dir)) return [];

  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
};

const seedDraft = (key: string, stamp = SEEDED_STAMP) => {
  const bundled = JSON.parse(
    fs.readFileSync(
      path.join(originalCwd, "src", "data", `${key}.json`),
      "utf8",
    ),
  ) as { name: string; timestamp: number; data: unknown };

  bundled.timestamp = stamp;

  fs.mkdirSync(path.dirname(draftPath(key)), { recursive: true });
  fs.writeFileSync(draftPath(key), `${JSON.stringify(bundled, null, 2)}\n`);
};

const configureEditorEnv = () => {
  env.ENABLE_CONTENT_EDITOR = "true";
  env.EDITOR_EDIT_KEY = EDITOR_EDIT_KEY;
  env.EDITOR_SESSION_SECRET = EDITOR_SESSION_SECRET;
  env.CONTENT_LIVE_SOURCE = undefined;
  env.CONTENT_S3_PREFIX = undefined;
  env.CONTENT_LOCAL_MIRROR = undefined;
  env.AWS_ACCESS_KEY_ID = undefined;
  env.AWS_ACCESS_SECRET = undefined;
  env.AWS_BUCKET = undefined;
  env.AWS_REGION = undefined;
};

const unlockedSession = async () => {
  const gate = await import("#lib/editing/core/session.server");

  return fakeCookies({
    [gate.editorSessionCookieName]: gate.createEditorSession(),
  });
};

/** Run a key's REAL editor `load`, with the route module read the way a page server read would. */
const loadEditorPage = async (key: string) => {
  if (key === KEYS.terms) {
    const route =
      await import("../../src/routes/terms-of-service/edit/+page.server");

    return loadResult(
      await route.load({
        cookies: await unlockedSession(),
        url: new URL("http://localhost/terms-of-service/edit"),
      } as never),
    );
  }

  const route =
    await import("../../src/routes/poems/edit/[...pid]/+page.server");

  return loadResult(
    await route.load({
      cookies: await unlockedSession(),
      params: {},
      url: new URL("http://localhost/poems/edit"),
    } as never),
  );
};

/** The stamp the page a load just produced names for the forms it builds. */
const carriedDraftVersion = (
  loaded: Awaited<ReturnType<typeof loadEditorPage>>,
) => {
  const carried = (loaded as { draftVersion?: number }).draftVersion;

  if (typeof carried !== "number") {
    throw new Error("load produced no draftVersion to carry");
  }

  return carried;
};

const guard = () => import("#lib/editing/core/draftGuard.server");

beforeEach(() => {
  // Mocks are re-registered inside `beforeEach` behind `vi.resetModules()`, never at module
  // scope: a module-scope mock leaks into the next file sharing this worker's module graph.
  vi.resetModules();
  vi.doMock("$app/env/private", privateEnvModule);
  vi.doMock("#lib/s3", s3TrapModule);

  configureEditorEnv();
  s3Contacts = [];

  sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "ca2022-view-baseline-"));

  // `fsDataStore` builds every path as `./src/data/...`, so this is what pointing the real store at a throwaway
  // directory means for it — the same lever `test/lib/dataStore.mirror.test.ts` pulls.
  process.chdir(sandbox);
});

afterEach(() => {
  process.chdir(originalCwd);
  vi.resetModules();
  vi.doUnmock("$app/env/private");
  vi.doUnmock("#lib/s3");
  fs.rmSync(sandbox, { recursive: true, force: true });
  sandbox = "";

  expect(s3Contacts).toEqual([]);
});

describe("terms-of-service — a whole-record key", () => {
  it("files the draft's own stamp on the first load and files nothing more on the second", async () => {
    seedDraft(KEYS.terms);
    const before = readDraftBytes(KEYS.terms);

    await loadEditorPage(KEYS.terms);

    // The filing the card calls a write: a copy carrying the draft's own stamp, and the draft record itself
    // byte-identical.
    expect(readDraftBytes(KEYS.terms)).toBe(before);
    expect(readDraftStamp(KEYS.terms)).toBe(SEEDED_STAMP);
    expect(filedCopies(KEYS.terms)).toEqual([`${SEEDED_STAMP}.json`]);
    expect(Object.keys(treeSnapshot())).toEqual(
      expect.arrayContaining([
        `src/data/draft/${KEYS.terms}.json`,
        `src/data/history/draft/${KEYS.terms}/${SEEDED_STAMP}.json`,
      ]),
    );

    const filed = treeSnapshot();

    await loadEditorPage(KEYS.terms);

    // Second load: the copy is already filed under that stamp, so nothing is filed and nothing moves.
    expect(readDraftBytes(KEYS.terms)).toBe(before);
    expect(readDraftStamp(KEYS.terms)).toBe(SEEDED_STAMP);
    expect(filedCopies(KEYS.terms)).toEqual([`${SEEDED_STAMP}.json`]);
    expect(treeSnapshot()).toEqual(filed);
  });

  it("re-files a copy only when the record is genuinely re-stamped by a save", async () => {
    seedDraft(KEYS.terms);
    await loadEditorPage(KEYS.terms);
    expect(filedCopies(KEYS.terms)).toEqual([`${SEEDED_STAMP}.json`]);

    const terms =
      await import("#lib/editing/resources/terms-of-service/terms-of-service.server");
    await terms.saveTermsOfServiceEditorValue(
      {
        title: "Terms the save wrote",
        bodyMarkdown: "Body the save wrote.",
      },
      new Date(SAVE_WALL_CLOCK),
    );

    const savedStamp = readDraftStamp(KEYS.terms);

    // Measured: the seam stamps the record with the `Date` it was given, exactly.
    expect(savedStamp).toBe(SAVE_WALL_CLOCK);
    // The copy the save replaced is filed, and it carries the stamp the draft held before the save.
    expect(filedCopies(KEYS.terms)).toEqual([
      `${SEEDED_STAMP}.json`,
      `${savedStamp}.json`,
    ]);

    // A view of the record the save left behind adds no third copy and moves nothing.
    const afterSave = treeSnapshot();
    await loadEditorPage(KEYS.terms);
    await loadEditorPage(KEYS.terms);

    expect(readDraftStamp(KEYS.terms)).toBe(savedStamp);
    expect(filedCopies(KEYS.terms)).toEqual([
      `${SEEDED_STAMP}.json`,
      `${savedStamp}.json`,
    ]);
    expect(treeSnapshot()).toEqual(afterSave);
  });

  it("leaves two views of the same draft able to save each other's work", async () => {
    seedDraft(KEYS.terms);
    const { draftChangedSince, draftConflictMessage, refuseIfDraftChanged } =
      await guard();

    const tabA = await loadEditorPage(KEYS.terms);
    const tabB = await loadEditorPage(KEYS.terms);

    const stamp = readDraftStamp(KEYS.terms);
    const aCarries = carriedDraftVersion(tabA);
    const bCarries = carriedDraftVersion(tabB);

    // The card's claim, measured where the guard makes its decision: neither view moved anything.
    expect(aCarries).toBe(SEEDED_STAMP);
    expect(bCarries).toBe(SEEDED_STAMP);
    expect(stamp).toBe(SEEDED_STAMP);
    expect(draftChangedSince(aCarries, stamp)).toBe(false);
    expect(
      refuseIfDraftChanged({
        submitted: aCarries,
        current: stamp,
        overwrite: false,
        message: draftConflictMessage("save"),
      }),
    ).toBeNull();
  });
});

describe("poems — an entry-list key", () => {
  it("files the draft's own stamp on the first load and files nothing more on the second", async () => {
    seedDraft(KEYS.poems);
    const before = readDraftBytes(KEYS.poems);

    await loadEditorPage(KEYS.poems);

    expect(readDraftBytes(KEYS.poems)).toBe(before);
    expect(readDraftStamp(KEYS.poems)).toBe(SEEDED_STAMP);
    expect(filedCopies(KEYS.poems)).toEqual([`${SEEDED_STAMP}.json`]);
    expect(Object.keys(treeSnapshot())).toEqual(
      expect.arrayContaining([
        `src/data/draft/${KEYS.poems}.json`,
        `src/data/history/draft/${KEYS.poems}/${SEEDED_STAMP}.json`,
      ]),
    );

    const filed = treeSnapshot();

    await loadEditorPage(KEYS.poems);

    expect(readDraftBytes(KEYS.poems)).toBe(before);
    expect(readDraftStamp(KEYS.poems)).toBe(SEEDED_STAMP);
    expect(filedCopies(KEYS.poems)).toEqual([`${SEEDED_STAMP}.json`]);
    expect(treeSnapshot()).toEqual(filed);
  });

  it("re-files a copy only when an entry save genuinely re-stamps the list", async () => {
    seedDraft(KEYS.poems);
    await loadEditorPage(KEYS.poems);
    expect(filedCopies(KEYS.poems)).toEqual([`${SEEDED_STAMP}.json`]);

    const poems = await import("#lib/editing/resources/poems/poems.server");
    const entryId = (
      JSON.parse(readDraftBytes(KEYS.poems)).data.data as { id: number }[]
    )
      .map((poem) => poem.id)
      .sort((a, b) => a - b)[0];

    await poems.savePoemEditorValue(
      {
        id: entryId,
        title: "Poem the save wrote",
        bodyMarkdown: "Body the save wrote.",
        sortOrder: 1,
      },
      new Date(SAVE_WALL_CLOCK),
    );

    const savedStamp = readDraftStamp(KEYS.poems);

    // Measured: the seam stamps the record with the `Date` it was given, exactly.
    expect(savedStamp).toBe(SAVE_WALL_CLOCK);
    expect(filedCopies(KEYS.poems)).toEqual([
      `${SEEDED_STAMP}.json`,
      `${savedStamp}.json`,
    ]);

    const afterSave = treeSnapshot();
    await loadEditorPage(KEYS.poems);
    await loadEditorPage(KEYS.poems);

    expect(readDraftStamp(KEYS.poems)).toBe(savedStamp);
    expect(filedCopies(KEYS.poems)).toEqual([
      `${SEEDED_STAMP}.json`,
      `${savedStamp}.json`,
    ]);
    expect(treeSnapshot()).toEqual(afterSave);
  });

  it("leaves the draft tier and history tier byte-identical across two more loads", async () => {
    seedDraft(KEYS.poems);
    await loadEditorPage(KEYS.poems);

    const settled = treeSnapshot();

    await loadEditorPage(KEYS.poems);
    await loadEditorPage(KEYS.poems);
    await loadEditorPage(KEYS.poems);

    // Three more views of a draft that has already been filed: no new bytes anywhere under src/data.
    expect(treeSnapshot()).toEqual(settled);
    expect(filedCopies(KEYS.poems)).toEqual([`${SEEDED_STAMP}.json`]);
  });
});
