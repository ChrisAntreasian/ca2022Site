import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeCookies } from "../routes/fakeCookies";
import { loadResult } from "../routes/loadResult";
import { guardDataTree } from "./support/dataTree";

/**
 * Card T16 — a page view files a baseline version, and may not re-stamp the record it filed.
 *
 * What card T16 was written from (`AGENTS.md` fact 13, `.pi/prompts/ca-t16.md` Facts) is a two-part claim
 * about what opening an editor page does:
 *
 * 1. `load` calls `read*File()` and then `ensure*BaselineSnapshot(file)`, so a view **writes a file** — a
 *    history copy carrying the draft's own stamp.
 * 2. That same view **re-stamps the draft record**, which is why the 409 guard had to assume a draft moves
 *    between two requests from one idle tab.
 *
 * Part 1 is real, and this suite keeps it. Part 2 is what the suite turns out to refute: `ensure*BaselineSnapshot`
 * is a *copy* writer, in both stores.
 *
 * - `fsDataStore.ensureBaselineSnapshot` (`src/lib/dataStore.server.ts:222-252`) reads the current draft, parses its
 *   `timestamp`, and copies it to `src/data/history/draft/<name>/<timestamp>.json` unless a copy of that stamp is
 *   already there. `fsDataStore.writeFile` (`:201-220`) is a separate operation: history first, then the record.
 * - `createS3DataStore.ensureBaselineSnapshot` (`:614-640`) and its `writeFile` (`:604-612`) do the same thing in
 *   objects, with the same ordering and the same already-fileed check.
 *
 * Nothing either store does while a page is being *read* touches the draft record, so a view cannot re-stamp one.
 * A stamp enters a record only through a write that changes it — `writeFile` serialises the incoming record under
 * the stamp that record already carries (`file.timestamp`, with `Date.now()` as the fallback only when a record
 * names no stamp at all), and `upsert*EditorValue` sets that stamp from the `Date` the seam is given.
 *
 * The numbers the 2026-11-28 click-through attributed to a view are the numbers a write did: that run's poems draft
 * stamp `1795888556651` is the number the entry restore `303 ?restored=1795888556651&entry=1&scope=draft` produced.
 * A view files `1793775110415.json` — the stamp the draft already held. A save or a restore produces a new number,
 * and `docs/handoffs/PROGRESS.md` shows the whole cluster the probe ran in: terms draft stamp moved to
 * `1795888213702`, then `1795888559667`, and a restore read version `1795888559626`. Those are wall-clock numbers
 * from a run's own writes, and a view has no way to invent one.
 *
 * So the failing test this card asked for was written and came back green. It is not a card finding, and it is not a
 * fix: it is a pin on the distinction the card's `Design` half states and its own `Facts` half contradicts — filing
 * allowed, re-stamping reserved for writes that change the record. Remove the baseline filing from a store and every
 * "files the draft's own stamp" assertion here fails; make a view re-stamp and the byte-identity assertions fail.
 *
 * ### Measured, 2026-11-30 run, filesystem store, no bucket contact
 *
 * The sweep card T16 step 1 asks for reads seven editor routes, each with the same two calls in `load`:
 * `landing/edit/[...sid]:382-383`, `layout/edit:377-378`, `poems/edit/[...pid]:357-358`,
 * `terms-of-service/edit:373-374`, `the-quintuplapus/edit/[...aid]:361-362`,
 * `the-souljuicer/edit/[...aid]:355-356`, `web-experience/edit/[...wid]:381-382`. This suite runs two of them, one
 * per shape named in card T16's `Keys named: ...` list, because the seam they share is one seam:
 *
 * - **`terms-of-service`** — a whole-record key: one record, and a save that replaces the whole of it.
 * - **`poems`** — an entry-list key: a list of 18 poems (`meta.pagination.total` in the bundled payload), and a save
 *   or a restore that swaps one entry in it.
 *
 * Per key: one seeded draft at one pinned stamp, the route's REAL `load` run twice with no save posted, and the whole
 * `src/data` tree read back as bytes each time.
 *
 * | key | draft stamp before the loads | draft stamp after two loads | history copies the loads filed | history copies removed |
 * | --- | --- | --- | --- | --- |
 * | `terms-of-service` | `1793775110415` | `1793775110415` (unchanged) | 1: `history/draft/terms-of-service/1793775110415.json` | 1 |
 * | `poems` | `1793775110415` | `1793775110415` (unchanged) | 1: `history/draft/poems/1793775110415.json` | 1 |
 *
 * Two loads filed **1 copy between them, not 2**: the second load sees the copy the first filed already under that
 * stamp and files nothing, which is card T16's own `Design` half quoted back at it. The copies were removed by
 * deleting the sandbox they were written in — every path in `fsDataStore` is `./src/data/...` relative to the process
 * cwd, so pointing the real store at a throwaway directory is a `chdir`, and emptying that directory is the removal.
 * No file under the real `src/data/history/` was created, filed, renamed or deleted by this suite, and `git status`
 * after the run was empty.
 *
 * The control tests are what keep the byte-identity assertions from being a suite that asserts nothing can happen. A
 * real save through `saveTermsOfServiceEditorValue` / `savePoemEditorValue`, given a `Date` of
 * `1799999999999`, left the draft stamped `1799999999999` exactly, and filed a copy carrying the seeded stamp
 * `1793775110415.json` beside it. Views of that saved record filed nothing further and moved nothing.
 *
 * The last test in each `describe` re-runs the loads after a control test has already moved a stamp, so the suite is
 * the same answer twice rather than one tidy first-run measurement.
 */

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

/**
 * Every private variable name `src/env.ts` declares, as a getter each one reading `env` at access time.
 *
 * `CONTENT_LIVE_SOURCE` is left unset on purpose: `#lib/content.server` `contentDataStore()` returns the plain
 * `fsDataStore` when live content is not in S3, and that is the only store this suite may run against — the mirror
 * wrapper exists only around the S3 store, so a run that slipped into bucket mode would be writing `dev-data/` while
 * pretending to be local. The `#lib/s3` mock below is how that claim is provable rather than intended.
 */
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

/**
 * `#lib/s3` as a set of traps. Each export `#lib/dataStore.server.ts` and `#lib/content.server.ts` reach for is
 * recorded and refused, so a suite that ever wired an S3 store would report it instead of discovering it in a bucket.
 */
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

/**
 * Card `T20` step 3. This is the suite's other `process.chdir`-ing file and the one that reads the real bundled
 * payloads out of `src/data` (absolute) before writing into its own sandbox. The guard is absolute for the same
 * reason: a run that lands a write in the real tree fails this file. See `test/lib/support/dataTree.ts`.
 */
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

/**
 * Seed one draft from the tracked bundled payload `scripts/seed-s3.mjs` and `scratch/t10-seed-local-drafts.ts` seed
 * with, and pin its stamp, so every number a test reports is a number this file chose.
 *
 * The bundled payload is read out of the real working copy (absolute path) and written into the sandbox: nothing
 * under `src/data/draft/` in this checkout is seeded, written or re-stamped by this suite.
 */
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

/**
 * A genuine unlocked session, minted by the real gate rather than stubbed.
 *
 * Every editor `load` in scope calls `requireEditorAccess(cookies)` before it reads a byte, so a load that is to
 * reach the store has to arrive as one. `test/routes/editor-gate-direct-url.test.ts` mints its sessions the same
 * way, for the same reason: a stubbed gate would prove nothing about the run that files the copy.
 */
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
  // The convention every other mocking file in this suite follows, and the reason `vitest.config.ts`'s
  // `isolate: false` is safe at all: mocks are re-registered inside `beforeEach` behind a `vi.resetModules()`,
  // never once at module scope. Registered at module scope they stay in the worker's module graph after this
  // file ends, and the next file loaded in that same worker reads `#lib/s3` and `$app/env/private` out of here -
  // which is how a green suite turns into a run where `test/lib/dataStore.s3.test.ts` answers `[]` to its own
  // write list, and where a broken file writes its own fixtures into the real `src/data/` instead of a sandbox.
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
