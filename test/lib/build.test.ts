import { describe, it, expect, vi, beforeEach } from "vitest";
import { isHttpError, type HttpError } from "@sveltejs/kit";
import { Effect, Result } from "effect";

// The file writer is not what the gate tests exercise, but src/lib/build imports it at
// module scope; mocking keeps the test off the filesystem.
vi.mock("#lib/file", () => ({
  writeFsTE: vi.fn(),
}));

// The gate reads BUILD_WRITE_KEY / BUILD_ENV from $app/env/private at call time
// (the getS3Config() convention in s3.ts), so the mock's getters hand out whatever the
// test has set for that call - including unset, which is the fail-closed case.
let buildWriteKey: string | undefined;
let buildEnv: string | undefined;

vi.mock("$app/env/private", () => ({
  get BUILD_WRITE_KEY() {
    return buildWriteKey;
  },
  get BUILD_ENV() {
    return buildEnv;
  },
}));

import { buildRes, combineResp, writeFile } from "../../src/lib/build";

describe("Build Utilities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("combineResp", () => {
    it("combines array of objects into single object", async () => {
      const input = Effect.succeed([
        { key1: "value1" },
        { key2: "value2" },
        { key3: "value3" },
      ]);

      const result = await Effect.runPromise(Effect.result(combineResp(input)));

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success).toEqual({
          key1: "value1",
          key2: "value2",
          key3: "value3",
        });
      }
    });

    it("handles empty array", async () => {
      const input = Effect.succeed([]);

      const result = await Effect.runPromise(Effect.result(combineResp(input)));

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success).toEqual({});
      }
    });

    it("handles objects with overlapping keys (last wins)", async () => {
      const input = Effect.succeed([
        { key1: "first", shared: "original" },
        { key2: "second", shared: "overwritten" },
      ]);

      const result = await Effect.runPromise(Effect.result(combineResp(input)));

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success).toEqual({
          key1: "first",
          key2: "second",
          shared: "overwritten",
        });
      }
    });

    it("propagates errors from a failing Effect input", async () => {
      const error = { status: 500, body: { message: "Test error" } } as const;
      const input = Effect.fail(error as unknown as HttpError);

      const result = await Effect.runPromise(Effect.result(combineResp(input)));

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure).toBe(error);
      }
    });
  });

  describe("writeFile", () => {
    it("creates a function that chains writeFsTE with data and build key", () => {
      const buildKey = "test-key";

      const writeFileFn = writeFile(buildKey);

      // The function should be a chainable Effect operation
      expect(typeof writeFileFn).toBe("function");
    });
  });

  describe("buildRes gate", () => {
    beforeEach(() => {
      buildWriteKey = "test-build-key";
      buildEnv = "develop";
    });

    it("opens when the key matches and BUILD_ENV is develop", async () => {
      const buildFn = vi.fn(() => Effect.succeed("processed-data"));

      const result = await Effect.runPromise(
        buildRes("Test Build", buildFn)("test-build-key"),
      );

      expect(buildFn).toHaveBeenCalledWith("test-build-key");
      expect(result).toEqual({ title: "Test Build", data: "processed-data" });
    });

    it("refuses with 403 when the key is wrong", () => {
      const buildFn = vi.fn(() => Effect.succeed("processed-data"));

      let failure: unknown;
      try {
        buildRes("Test Build", buildFn)("wrong-key");
      } catch (e) {
        failure = e;
      }

      expect(isHttpError(failure)).toBe(true);
      expect((failure as HttpError).status).toBe(403);
      expect(buildFn).not.toHaveBeenCalled();
    });

    it("refuses with 403 when BUILD_ENV is unset", () => {
      buildEnv = undefined;
      const buildFn = vi.fn(() => Effect.succeed("processed-data"));

      let failure: unknown;
      try {
        buildRes("Test Build", buildFn)("test-build-key");
      } catch (e) {
        failure = e;
      }

      expect(isHttpError(failure)).toBe(true);
      expect((failure as HttpError).status).toBe(403);
      expect(buildFn).not.toHaveBeenCalled();
    });

    it("refuses with 403 when BUILD_WRITE_KEY is unset", () => {
      buildWriteKey = undefined;
      const buildFn = vi.fn(() => Effect.succeed("processed-data"));

      let failure: unknown;
      try {
        buildRes("Test Build", buildFn)("test-build-key");
      } catch (e) {
        failure = e;
      }

      expect(isHttpError(failure)).toBe(true);
      expect((failure as HttpError).status).toBe(403);
      expect(buildFn).not.toHaveBeenCalled();
    });

    it("handles build function errors", async () => {
      // buildFn is typed to hand back a failing HttpErrTE the way the build routes do;
      // throwErrIO rethrows the failure, so the runPromise rejects with it verbatim.
      const error = new Error("Build failed") as unknown as HttpError;
      const buildFn = vi.fn((): Effect.Effect<never, HttpError> =>
        Effect.fail(error),
      );

      await expect(
        Effect.runPromise(buildRes("Test Build", buildFn)("test-build-key")),
      ).rejects.toBe(error);
    });
  });
});
