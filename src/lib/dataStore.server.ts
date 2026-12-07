import * as fs from "fs";
import path from "path";

import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

import { e500 } from "#lib/error";
import { getOptionalS3Bucket, getS3Client, s3BodyToString } from "#lib/s3";

export type DataScope = "draft" | "live";

/** A read scope that also admits the build-shipped copy. Storage implementations resolve it. */
export type ReadScope = DataScope | "bundled";

export type SnapshotScope = DataScope | "legacy";

export type HistoryEntry = { timestamp: number; scope: SnapshotScope };

export type HistoryListOptions = {
  /** Which tier to look in. Defaults to `"all"`, which merges the tiers newest-first. */
  scope?: SnapshotScope | "all";
  /** How many versions to return. The store does not decide how many a screen should show. */
  limit?: number;
};

export class MissingSnapshotError extends Error {
  constructor(name: string, timestamp: number, scope: SnapshotScope) {
    super(
      `No ${scope} snapshot of ${name} at version ${timestamp} is held in history.`,
    );
    this.name = "MissingSnapshotError";
  }
}

/** Whether `err` is a store saying the saved version is not there, whichever store raised it. */
export const isMissingSnapshot = (err: unknown): boolean =>
  err instanceof MissingSnapshotError;

export interface DataStore {
  /** Raw JSON text for a content key, as written by `writeFile`. Implementations decide where it lives. */
  readFile(name: string, scope?: ReadScope): Promise<string>;
  /** Serialize and persist a versioned file value for a content key. */
  writeFile(name: string, file: unknown, scope?: DataScope): Promise<void>;
  ensureBaselineSnapshot(name: string, scope?: DataScope): Promise<boolean>;
  release(name: string): Promise<number>;
  listHistory(
    name: string,
    options?: HistoryListOptions,
  ): Promise<HistoryEntry[]>;
  readHistory(
    name: string,
    timestamp: number,
    scope?: SnapshotScope,
  ): Promise<string>;
}

const dataFilePath = (name: string, scope: DataScope) => {
  const directory = scope === "live" ? "live" : "draft";
  return `./src/data/${directory}/${name}.json`;
};
const historyDirPath = (name: string, scope: DataScope) =>
  `./src/data/history/${scope}/${name}`;
const historyFilePath = (name: string, timestamp: number, scope: DataScope) =>
  `${historyDirPath(name, scope)}/${timestamp}.json`;

/** `src/data/history/<name>/` — the flat layout `#lib/file` wrote before draft/live tiers existed. */
const legacyHistoryDirPath = (name: string) => `./src/data/history/${name}`;

const snapshotDirPath = (name: string, scope: SnapshotScope) =>
  scope === "legacy" ? legacyHistoryDirPath(name) : historyDirPath(name, scope);

const snapshotFilePath = (
  name: string,
  timestamp: number,
  scope: SnapshotScope,
) => `${snapshotDirPath(name, scope)}/${timestamp}.json`;

/** Which scope an operation targets when the caller did not say. */
const DEFAULT_SCOPE: DataScope = "draft";

/** The tiers a merged history list reads from, and the only tiers a snapshot can belong to. */
const SNAPSHOT_SCOPES: SnapshotScope[] = ["draft", "live", "legacy"];

/** How many versions a list reads when the caller did not cap it. Keeps a two-deep directory cheap. */
const DEFAULT_HISTORY_LIMIT = 100;

const HISTORY_FILE_RX = /^([1-9]\d*)\.json$/;

const isMissingKey = (err: unknown): boolean => {
  if (err instanceof NoSuchKey || err instanceof NotFound) return true;

  const code = (err as { code?: string }).code;

  return code === "NoSuchKey" || code === "NotFound";
};

const bundledFilePath = (name: string) => `./src/data/${name}.json`;

export const fsDataStore: DataStore = {
  readFile: (name, scope = DEFAULT_SCOPE) =>
    scope === "bundled"
      ? fs.promises.readFile(bundledFilePath(name), "utf8")
      : fs.promises.readFile(dataFilePath(name, scope), "utf8"),

  writeFile: async (name, file, scope = DEFAULT_SCOPE) => {
    const json = `${JSON.stringify(file, null, 2)}\n`;

    // History first, then the current file - reversing the order would leave an overwrite with nothing
    // to recover from.
    await fs.promises.mkdir(historyDirPath(name, scope), { recursive: true });
    await fs.promises.writeFile(
      historyFilePath(
        name,
        (file as { timestamp?: number }).timestamp ?? Date.now(),
        scope,
      ),
      json,
    );
    await fs.promises.mkdir(path.posix.dirname(dataFilePath(name, scope)), {
      recursive: true,
    });
    await fs.promises.writeFile(dataFilePath(name, scope), json);
  },

  ensureBaselineSnapshot: async (name, scope = DEFAULT_SCOPE) => {
    try {
      const currentJson = await fs.promises.readFile(
        dataFilePath(name, scope),
        "utf8",
      );
      const currentData = JSON.parse(currentJson) as { timestamp?: unknown };

      if (typeof currentData.timestamp !== "number") {
        return false;
      }

      await fs.promises.mkdir(historyDirPath(name, scope), { recursive: true });

      try {
        await fs.promises.access(
          historyFilePath(name, currentData.timestamp, scope),
          fs.constants.F_OK,
        );
        return false;
      } catch {
        await fs.promises.writeFile(
          historyFilePath(name, currentData.timestamp, scope),
          `${currentJson.trimEnd()}\n`,
        );
        return true;
      }
    } catch {
      return false;
    }
  },

  release: async (name) => {
    const draft = await fs.promises.readFile(
      dataFilePath(name, "draft"),
      "utf8",
    );
    const draftData = JSON.parse(draft) as { timestamp?: unknown };

    if (typeof draftData.timestamp !== "number") {
      throw e500(`Cannot release ${name}: draft has no numeric timestamp.`);
    }

    // Snapshot the outgoing live version before it is replaced, so the release is undoable. When
    // nothing has ever been released there is nothing to snapshot, which is not an error.
    try {
      const liveJson = await fs.promises.readFile(
        dataFilePath(name, "live"),
        "utf8",
      );
      const liveData = JSON.parse(liveJson) as { timestamp?: unknown };

      if (typeof liveData.timestamp === "number") {
        await fs.promises.mkdir(historyDirPath(name, "live"), {
          recursive: true,
        });
        await fs.promises.writeFile(
          historyFilePath(name, liveData.timestamp, "live"),
          `${liveJson.trimEnd()}\n`,
        );
      }
    } catch (err) {
      const code = (err as { code?: string }).code;

      // No previous live copy is the one failure that is not a failure: nothing has ever been
      // released, so there is nothing to snapshot. Any other error - an unreadable live file, a
      // history copy that would not write - must fail the release: overwriting the live copy on
      // top of it would leave no undoable copy of the version being replaced.
      if (code !== "ENOENT" && code !== "ENOTDIR") {
        throw err;
      }
    }

    await fs.promises.mkdir(path.posix.dirname(dataFilePath(name, "live")), {
      recursive: true,
    });
    await fs.promises.writeFile(
      dataFilePath(name, "live"),
      `${draft.trimEnd()}\n`,
    );

    return draftData.timestamp;
  },

  listHistory: async (name, options = {}) => {
    const scope = options.scope ?? "all";
    const limit = options.limit ?? DEFAULT_HISTORY_LIMIT;
    const tiers = scope === "all" ? SNAPSHOT_SCOPES : [scope];
    const entries: HistoryEntry[] = [];

    for (const tier of tiers) {
      let fileNames: string[];

      try {
        fileNames = await fs.promises.readdir(snapshotDirPath(name, tier));
      } catch (err) {
        const code = (err as { code?: string }).code;

        // A tier with no directory holds no versions - ordinary state, not a failure. Anything
        // else must not read as "no history", or a screen renders "nothing to restore".
        if (code === "ENOENT" || code === "ENOTDIR") continue;

        throw err;
      }

      for (const fileName of fileNames) {
        const match = HISTORY_FILE_RX.exec(fileName);

        if (match) {
          entries.push({ timestamp: Number(match[1]), scope: tier });
        }
      }
    }

    // Numeric, not lexical: history files are named with millisecond timestamps, so a 12-digit name from
    // 2006 would sort after a 13-digit one from 2026 and the five "newest" would be the oldest.
    return entries
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, Math.max(limit, 0));
  },

  readHistory: async (name, timestamp, scope = DEFAULT_SCOPE) => {
    if (!Number.isInteger(timestamp) || timestamp <= 0) {
      throw e500(
        `Cannot read a ${name} version without a valid numeric timestamp.`,
      );
    }

    try {
      return await fs.promises.readFile(
        snapshotFilePath(name, timestamp, scope),
        "utf8",
      );
    } catch (err) {
      const code = (err as { code?: string }).code;

      if (code === "ENOENT" || code === "ENOTDIR") {
        throw new MissingSnapshotError(name, timestamp, scope);
      }

      throw err;
    }
  },
};

export const DEFAULT_S3_PREFIX = "data";

export type S3DataStoreOptions = {
  /** Defaults to `DEFAULT_S3_PREFIX`, giving keys like `data/live/poems.json`. */
  prefix?: string;
  fallbacks?: Partial<Record<string, string>>;
};

const serialize = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export const seedFromBundledData = async (
  store: DataStore,
  names: string[],
  options: { overwrite?: boolean } = {},
) => {
  const results: Array<{ name: string; scope: DataScope; status: string }> = [];

  for (const name of names) {
    for (const scope of ["draft", "live"] as const) {
      const bundledPath = `./src/data/${name}.json`;

      let raw: string;
      try {
        raw = await fs.promises.readFile(bundledPath, "utf8");
      } catch {
        results.push({ name, scope, status: "no bundled file" });
        continue;
      }

      if (
        options.overwrite !== true &&
        (await store
          .readFile(name, scope)
          .then(() => true)
          .catch(() => false))
      ) {
        results.push({ name, scope, status: "already present" });
        continue;
      }

      const parsed = JSON.parse(raw) as { timestamp?: unknown };

      await store.writeFile(
        name,
        {
          name,
          timestamp:
            typeof parsed.timestamp === "number"
              ? parsed.timestamp
              : Date.now(),
          data: (parsed as { data?: unknown }).data ?? parsed,
        },
        scope,
      );

      results.push({ name, scope, status: "seeded" });
    }
  }

  return results;
};

export const createS3DataStore = (
  options: S3DataStoreOptions = {},
): DataStore => {
  const prefix = options.prefix ?? DEFAULT_S3_PREFIX;
  const fallbacks = options.fallbacks ?? {};

  const keyFor = (name: string, scope: DataScope) =>
    `${prefix}/${scope}/${name}.json`;
  const historyKeyFor = (
    name: string,
    timestamp: number,
    scope: SnapshotScope,
  ) => `${prefix}/history/${scope}/${name}/${timestamp}.json`;

  const put = (key: string, body: string) => {
    const bucket = getOptionalS3Bucket();

    if (!bucket) {
      throw e500("Cannot write content data: S3 bucket is not configured.");
    }

    return getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
      }),
    );
  };

  const get = async (key: string) => {
    const bucket = getOptionalS3Bucket();

    if (!bucket) {
      throw e500("Cannot read content data: S3 bucket is not configured.");
    }

    const result = await getS3Client().send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );

    // No body-shape guessing: `s3BodyToString` fails loudly on a body it cannot read, and only a
    // genuine miss (`isNotFound`) reaches the bundled fallback.
    return s3BodyToString(result.Body);
  };

  /** True when the object does not exist. Any other failure propagates rather than reading as "missing". */
  const exists = async (key: string) => {
    const bucket = getOptionalS3Bucket();

    if (!bucket) return false;

    try {
      await getS3Client().send(
        new HeadObjectCommand({ Bucket: bucket, Key: key }),
      );
      return true;
    } catch (err) {
      // v3 reports a missing key as 404 rather than NoSuchKey, so both are checked by identity.
      // Any other failure must propagate: a transient outage is not an absent object.
      if (isMissingKey(err)) return false;

      throw err;
    }
  };

  const listKeys = async (prefix: string): Promise<string[]> => {
    const bucket = getOptionalS3Bucket();

    if (!bucket) {
      throw e500("Cannot read content history: S3 bucket is not configured.");
    }

    const keys: string[] = [];
    let continuationToken: string | undefined;

    for (;;) {
      const listed = await getS3Client().send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );

      for (const object of listed.Contents ?? []) {
        if (object.Key) keys.push(object.Key);
      }

      if (!listed.IsTruncated) return keys;

      continuationToken = listed.NextContinuationToken ?? continuationToken;

      if (!continuationToken) return keys;
    }
  };

  return {
    readFile: async (name, scope = DEFAULT_SCOPE) => {
      // A bundled read never touches the bucket. This is what makes content pinned to the bundle immune
      // to an outage and to missing configuration — a page reads the payload the build ships, full stop.
      if (scope === "bundled") {
        const bundled = fallbacks[name];

        if (bundled === undefined) {
          throw e500(
            `Cannot read ${name} as bundled data: no bundled payload is registered for it.`,
          );
        }

        return bundled;
      }

      try {
        return await get(keyFor(name, scope));
      } catch (err) {
        const fallback = fallbacks[name];

        // Only a live read may degrade to the bundled copy, and only on a genuine miss
        // (`isMissingKey`): a failing draft read must stay a failure, or an editor would see a
        // stale payload and save it over the current one - and an outage, a denial or a wrong-shape
        // body is not a miss, so it surfaces instead of silently answering "bundled".
        if (isMissingKey(err) && scope === "live" && fallback !== undefined) {
          console.error(
            `[dataStore] live read failed for ${name}, using bundled fallback:`,
            err,
          );

          return fallback;
        }

        throw err;
      }
    },

    writeFile: async (name, file, scope = DEFAULT_SCOPE) => {
      const json = serialize(file);
      const timestamp =
        (file as { timestamp?: number }).timestamp ?? Date.now();

      // History first, then the current key. Same ordering as the fs store, for the same reason.
      await put(historyKeyFor(name, timestamp, scope), json);
      await put(keyFor(name, scope), json);
    },

    ensureBaselineSnapshot: async (name, scope = DEFAULT_SCOPE) => {
      try {
        const currentJson = await get(keyFor(name, scope));
        const currentData = JSON.parse(currentJson) as {
          timestamp?: unknown;
        };

        if (typeof currentData.timestamp !== "number") {
          return false;
        }

        if (await exists(historyKeyFor(name, currentData.timestamp, scope))) {
          return false;
        }

        await put(
          historyKeyFor(name, currentData.timestamp, scope),
          `${currentJson.trimEnd()}\n`,
        );

        return true;
      } catch {
        // Baseline snapshots are a precaution, not a gate: the editor already writes history on
        // every save, so a failure here must not block the save itself.
        return false;
      }
    },

    release: async (name) => {
      const draftJson = await get(keyFor(name, "draft"));
      const draftData = JSON.parse(draftJson) as { timestamp?: unknown };

      if (typeof draftData.timestamp !== "number") {
        throw e500(`Cannot release ${name}: draft has no numeric timestamp.`);
      }

      // Snapshot the outgoing live version before replacing it, so the release can be undone. The
      // ordering is not interchangeable: overwriting first leaves nothing to recover from.
      try {
        const liveJson = await get(keyFor(name, "live"));
        const liveData = JSON.parse(liveJson) as { timestamp?: unknown };

        if (typeof liveData.timestamp === "number") {
          await put(
            historyKeyFor(name, liveData.timestamp, "live"),
            `${liveJson.trimEnd()}\n`,
          );
        }
      } catch (err) {
        // Only a genuine miss (no object at the key) means "no previous live version to retire".
        // Anything else - a network failure, AccessDenied, a body that would not parse, a history
        // copy that would not write - must fail the release: writing the new live copy on top of
        // an unreadable old one would leave two "current" live objects and report success.
        if (!isMissingKey(err)) {
          throw err;
        }
      }

      await put(keyFor(name, "live"), `${draftJson.trimEnd()}\n`);

      return draftData.timestamp;
    },

    listHistory: async (name, options = {}) => {
      const scope = options.scope ?? "all";
      const limit = options.limit ?? DEFAULT_HISTORY_LIMIT;

      // A narrower prefix is cheaper, but the parsing is identical either way, so the list stays
      // honest about which tier each key belongs to instead of trusting the prefix it was handed.
      const keys = await listKeys(
        scope === "all"
          ? `${prefix}/history/`
          : `${prefix}/history/${scope}/${name}/`,
      );
      const marker = `${prefix}/history/`;
      const entries: HistoryEntry[] = [];

      for (const key of keys) {
        if (!key.startsWith(marker)) continue;

        const [tier, keyName, fileName] = key.slice(marker.length).split("/");
        const match = HISTORY_FILE_RX.exec(fileName ?? "");

        if (
          !match ||
          keyName !== name ||
          (tier !== "draft" && tier !== "live" && tier !== "legacy") ||
          (scope !== "all" && scope !== tier)
        ) {
          // Not a version this key owns. A tier name nothing wrote is somebody else's object, and
          // claiming it as a saved version would put it on a screen that offers to restore it.
          continue;
        }

        entries.push({ timestamp: Number(match[1]), scope: tier });
      }

      // Same reason as on disk: these are millisecond numbers, and a filename sort puts a 12-digit
      // timestamp after a 13-digit one.
      return entries
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, Math.max(limit, 0));
    },

    readHistory: async (name, timestamp, scope = DEFAULT_SCOPE) => {
      if (!Number.isInteger(timestamp) || timestamp <= 0) {
        throw e500(
          `Cannot read a ${name} version without a valid numeric timestamp.`,
        );
      }

      try {
        return await get(historyKeyFor(name, timestamp, scope));
      } catch (err) {
        if (isMissingKey(err)) {
          throw new MissingSnapshotError(name, timestamp, scope);
        }

        throw err;
      }
    },
  };
};

export type MirroringDataStoreOptions = {
  /** The store every read resolves against, and the store every write is sent to first. */
  primary: DataStore;
  /** The store that only ever receives copies. It is never read, and never asked for history. */
  mirror: DataStore;
};

export const createMirroringDataStore = ({
  primary,
  mirror,
}: MirroringDataStoreOptions): DataStore => {
  const mirrorAfter = async (
    operation: string,
    name: string,
    scope: DataScope,
    write: () => Promise<unknown>,
  ) => {
    try {
      await write();
    } catch (err) {
      console.error(
        `[dataStore] local mirror ${operation} ${name} (${scope}) failed - the primary accepted the write, the local copy did not:`,
        err,
      );
    }
  };

  return {
    // Straight delegates, so no mirror sits in a read path and nothing here answers with the copy.
    readFile: (name, scope) => primary.readFile(name, scope),
    listHistory: (name, options) => primary.listHistory(name, options),
    readHistory: (name, timestamp, scope) =>
      primary.readHistory(name, timestamp, scope),

    writeFile: async (name, file, scope = DEFAULT_SCOPE) => {
      await primary.writeFile(name, file, scope);

      await mirrorAfter("writeFile", name, scope, () =>
        mirror.writeFile(name, file, scope),
      );
    },

    ensureBaselineSnapshot: async (name, scope = DEFAULT_SCOPE) => {
      const snapshotted = await primary.ensureBaselineSnapshot(name, scope);

      // Mirrored here rather than deferred: this step copies the version current before a save about to
      // overwrite it, and a mirror whose copy is already written has nothing left to snapshot.
      await mirrorAfter("ensureBaselineSnapshot", name, scope, () =>
        mirror.ensureBaselineSnapshot(name, scope),
      );

      return snapshotted;
    },

    release: async (name) => {
      const timestamp = await primary.release(name);

      await mirrorAfter("release", name, "live", () => mirror.release(name));

      return timestamp;
    },
  };
};
