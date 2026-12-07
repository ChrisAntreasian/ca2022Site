import { describe, it, expect, vi, beforeEach } from "vitest";
import { isHttpError } from "@sveltejs/kit";

import {
  createS3DataStore,
  fsDataStore,
  type DataStore,
} from "#lib/dataStore.server";

// Regression tests for the two data-store majors from the 2026-12-06 PR #25 review:
// M1 - the bundled fallback fired on any live-scope error, so an outage answered "bundled";
// M2 - `release` swallowed a failed read of the outgoing live copy, leaving two "current"
// live objects behind a reported success. A new file because both nearest homes
// (`dataStore.s3.test.ts` at 818 lines, `dataStore.test.ts` at 472) exceed the 450-line
// discipline limit, and neither mock shape (fake S3 client vs mocked `fs`) fits the other.
// Nothing here touches the real bucket or the real `src/data/` tree: the S3 client is a fake
// and `fs` is mocked whole.

vi.mock("#lib/s3", async () => {
  // Spread the real module and override only the client accessors, so `s3BodyToString` stays
  // real: a wrong-shape body must fail the same loud way it does in production.
  const actual = await vi.importActual<typeof import("#lib/s3")>("#lib/s3");

  return {
    ...actual,
    initS3: vi.fn(),
    getS3Client: () => harness.fake,
    getOptionalS3Bucket: () => BUCKET,
    getS3File: vi.fn(),
    uploadS3File: vi.fn(),
    deleteS3File: vi.fn(),
  };
});

// The whole `fs` surface the fs store touches, so the fs-store half of this file runs on mocks.
vi.mock("fs", () => ({
  promises: {
    writeFile: vi.fn(),
    readFile: vi.fn(),
    mkdir: vi.fn(),
    access: vi.fn(),
    readdir: vi.fn(),
  },
  constants: {
    F_OK: 0,
  },
}));

import * as fs from "fs";
import type { Mock } from "vitest";

const BUCKET = "test-bucket";

const DRAFT_KEY = "data/draft/poems.json";
const LIVE_KEY = "data/live/poems.json";
// Stamped with the outgoing live copy's own timestamp (200), not the draft's.
const LIVE_HISTORY_KEY = "data/history/live/poems/200.json";

const DRAFT_JSON = JSON.stringify({
  name: "poems",
  timestamp: 300,
  data: { poems: ["new"] },
});
const OLD_LIVE_JSON = JSON.stringify({
  name: "poems",
  timestamp: 200,
  data: { poems: ["old"] },
});

const notFoundError = () =>
  Object.assign(new Error("NotFound"), {
    name: "NoSuchKey",
    code: "NoSuchKey",
    $metadata: { httpStatusCode: 404 },
  });

const accessDeniedError = () =>
  Object.assign(new Error("Access Denied"), {
    name: "AccessDenied",
    code: "AccessDenied",
    $metadata: { httpStatusCode: 403 },
  });

const fsError = (code: string, message = code) =>
  Object.assign(new Error(message), { code });

type FakeOptions = {
  objects?: Record<string, string>;
  /** A Get that throws this for the named key - an outage, a denial, a throttle. */
  getErrors?: Record<string, Error>;
  /** A Get that answers with this exact body - for the wrong-shape-body case. */
  getBodies?: Record<string, unknown>;
  /** A Put that throws this for the named key. */
  putErrors?: Record<string, Error>;
};

const makeFakeS3 = (options: FakeOptions = {}) => {
  const calls: Array<{ op: string; key: string }> = [];
  const store = new Map(Object.entries(options.objects ?? {}));

  const fake = {
    send: async (command: {
      input: { Key?: string; Body?: unknown };
      constructor: { name: string };
    }) => {
      const Key = command.input.Key ?? "";
      const name = command.constructor.name;

      if (name === "PutObjectCommand") {
        calls.push({ op: "put", key: Key });

        if (options.putErrors?.[Key]) {
          throw options.putErrors[Key];
        }

        store.set(Key, String(command.input.Body));
        return {};
      }

      if (name === "GetObjectCommand") {
        calls.push({ op: "get", key: Key });

        if (options.getErrors?.[Key]) {
          throw options.getErrors[Key];
        }
        if (options.getBodies && Key in options.getBodies) {
          return { Body: options.getBodies[Key] };
        }
        if (!store.has(Key)) {
          throw notFoundError();
        }
        return { Body: store.get(Key) };
      }

      throw new Error(`Unexpected command sent by the data store: ${name}`);
    },
  };

  return { fake, calls };
};

// Rebuilt per test, exactly as `dataStore.s3.test.ts` does, so a release is asserted against
// the calls that test made.
let harness = makeFakeS3({});

beforeEach(() => {
  harness = makeFakeS3({});
  vi.clearAllMocks();
  vi.mocked(fs.promises.mkdir).mockResolvedValue(undefined);
  vi.mocked(fs.promises.writeFile).mockResolvedValue(undefined);
});

describe("the bundled fallback only fires on a genuine miss (M1)", () => {
  const BUNDLED = "BUNDLED-POEMS-PAYLOAD";
  const makeStore = () =>
    createS3DataStore({ fallbacks: { poems: BUNDLED } }) as DataStore;

  it("surfaces an AccessDenied live read instead of answering bundled", async () => {
    harness = makeFakeS3({ getErrors: { [LIVE_KEY]: accessDeniedError() } });

    // The pre-fix code returned the bundled payload here and let `publicReadScope` report
    // "bundled" for a merely-unavailable bucket; the locked decision allows a fallback only
    // on a real miss.
    await expect(makeStore().readFile("poems", "live")).rejects.toThrow(
      "Access Denied",
    );
  });

  it("surfaces a network failure on a live read instead of answering bundled", async () => {
    harness = makeFakeS3({
      getErrors: { [LIVE_KEY]: new Error("socket hang up") },
    });

    await expect(makeStore().readFile("poems", "live")).rejects.toThrow(
      "socket hang up",
    );
  });

  it("surfaces a wrong-shape body on a live read instead of answering bundled", async () => {
    harness = makeFakeS3({ getBodies: { [LIVE_KEY]: 42 } });

    // `s3BodyToString` fails loudly on a body it cannot read, and a loud failure is not a miss.
    // An `e500` HttpError carries no message (AGENTS fact 6), so the status is the assertion.
    const err = await makeStore()
      .readFile("poems", "live")
      .then(
        () => null,
        (thrown: unknown) => thrown,
      );

    expect(isHttpError(err)).toBe(true);
    expect((err as { status?: number }).status).toBe(500);
  });

  it("keeps a draft-scope failure a failure even with a fallback registered", async () => {
    harness = makeFakeS3({ getErrors: { [DRAFT_KEY]: accessDeniedError() } });

    await expect(makeStore().readFile("poems", "draft")).rejects.toThrow(
      "Access Denied",
    );
  });

  it("still falls back to the bundled payload on a real miss", async () => {
    // No objects at all: the live Get reports a genuine NoSuchKey, which is the one case the
    // fallback exists for.
    await expect(makeStore().readFile("poems", "live")).resolves.toBe(BUNDLED);
  });
});

describe("release refuses to skip past an unreadable outgoing live copy (M2)", () => {
  describe("the S3 store", () => {
    it("fails when the previous live copy cannot be read, and does not overwrite it", async () => {
      harness = makeFakeS3({
        objects: { [DRAFT_KEY]: DRAFT_JSON },
        getErrors: { [LIVE_KEY]: accessDeniedError() },
      });

      await expect(createS3DataStore().release("poems")).rejects.toThrow(
        "Access Denied",
      );
      // The new live copy must not be written: doing so would leave two "current" live objects.
      expect(
        harness.calls.filter(
          (call) => call.op === "put" && call.key === LIVE_KEY,
        ),
      ).toEqual([]);
    });

    it("fails when the retiring history copy would not write", async () => {
      harness = makeFakeS3({
        objects: { [DRAFT_KEY]: DRAFT_JSON, [LIVE_KEY]: OLD_LIVE_JSON },
        putErrors: { [LIVE_HISTORY_KEY]: fsError("EIO") },
      });

      await expect(createS3DataStore().release("poems")).rejects.toThrow("EIO");
      expect(
        harness.calls.filter(
          (call) => call.op === "put" && call.key === LIVE_KEY,
        ),
      ).toEqual([]);
    });

    it("still releases when there is no previous live copy to retire", async () => {
      harness = makeFakeS3({ objects: { [DRAFT_KEY]: DRAFT_JSON } });

      await expect(createS3DataStore().release("poems")).resolves.toBe(300);
      expect(harness.calls.map((call) => `${call.op} ${call.key}`)).toEqual([
        `get ${DRAFT_KEY}`,
        `get ${LIVE_KEY}`,
        `put ${LIVE_KEY}`,
      ]);
    });

    it("snapshots the outgoing live copy before replacing it when it can read it", async () => {
      harness = makeFakeS3({
        objects: { [DRAFT_KEY]: DRAFT_JSON, [LIVE_KEY]: OLD_LIVE_JSON },
      });

      await expect(createS3DataStore().release("poems")).resolves.toBe(300);
      expect(harness.calls.map((call) => `${call.op} ${call.key}`)).toEqual([
        `get ${DRAFT_KEY}`,
        `get ${LIVE_KEY}`,
        `put ${LIVE_HISTORY_KEY}`,
        `put ${LIVE_KEY}`,
      ]);
    });
  });

  describe("the fs store", () => {
    const readFileMock = fs.promises.readFile as unknown as Mock;
    const writeFileMock = fs.promises.writeFile as unknown as Mock;

    const draftPath = "./src/data/draft/poems.json";
    const livePath = "./src/data/live/poems.json";
    const liveHistoryPath = "./src/data/history/live/poems/200.json";

    const readMap = (answers: Record<string, string | Error>) =>
      readFileMock.mockImplementation(async (file: unknown) => {
        const answer = answers[String(file)];
        if (answer instanceof Error) {
          throw answer;
        }
        if (answer === undefined) {
          throw fsError("ENOENT");
        }
        return answer;
      });

    const writtenPaths = () =>
      writeFileMock.mock.calls.map((call) => String(call[0]));

    it("fails when the old live copy cannot be read, and does not overwrite it", async () => {
      readMap({ [draftPath]: DRAFT_JSON, [livePath]: fsError("EACCES") });

      await expect(fsDataStore.release("poems")).rejects.toThrow("EACCES");
      expect(writtenPaths()).toEqual([]);
    });

    it("fails when the retiring history copy would not write", async () => {
      readMap({ [draftPath]: DRAFT_JSON, [livePath]: OLD_LIVE_JSON });
      writeFileMock.mockImplementation(async (file: unknown) => {
        if (String(file) === liveHistoryPath) {
          throw fsError("EIO");
        }
      });

      await expect(fsDataStore.release("poems")).rejects.toThrow("EIO");
      // The old live file must survive a failed history copy - no snapshot, no replacement.
      expect(writtenPaths()).toEqual([liveHistoryPath]);
    });

    it("still releases when there is no old live copy (ENOENT skips retiring)", async () => {
      readMap({ [draftPath]: DRAFT_JSON });

      await expect(fsDataStore.release("poems")).resolves.toBe(300);
      expect(writtenPaths()).toEqual([livePath]);
    });

    it("snapshots the old live copy before replacing it when it can read it", async () => {
      readMap({ [draftPath]: DRAFT_JSON, [livePath]: OLD_LIVE_JSON });

      await expect(fsDataStore.release("poems")).resolves.toBe(300);
      expect(writtenPaths()).toEqual([liveHistoryPath, livePath]);
    });
  });
});
