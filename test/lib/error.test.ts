import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { HttpError } from "@sveltejs/kit";
import { Effect, Result } from "effect";
import type { HttpErrTE, HttpErrE } from "../../src/lib/error";

// Mock SvelteKit error function - throw like the real implementation
vi.mock("@sveltejs/kit", () => ({
  error: vi.fn((status: number, message: string) => {
    const err = new Error(message) as Error & {
      status: number;
      body: { message: string };
    };
    err.status = status;
    err.body = { message };
    throw err;
  }),
}));

/**
 * `isolate: false` keeps one module registry per worker, for the reason recorded in vitest.config.ts and
 * in the note at the top of test/lib/history.test.ts: a file that runs earlier in the same worker can leave
 * `src/lib/error` in that registry holding a different kit mock than the mock registered just above. The
 * helpers are re-imported after a reset so every call counted below lands on the mock this file registers,
 * whichever copy the worker was holding before.
 */
let error: Mock;
let throwErrIO: Mock;
let e500: Mock;
let e403: Mock;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();

  const kit = (await import("@sveltejs/kit")) as unknown as {
    error: Mock;
  };
  const helpers = (await import("../../src/lib/error")) as unknown as {
    throwErrIO: Mock;
    e500: Mock;
    e403: Mock;
  };

  error = kit.error;
  throwErrIO = helpers.throwErrIO;
  e500 = helpers.e500;
  e403 = helpers.e403;
});

describe("Error Handling Utilities", () => {
  describe("Type aliases", () => {
    it("HttpErrTE type works with Effect operations", async () => {
      const successTask: HttpErrTE<string> = Effect.succeed("success");
      const result = await Effect.runPromise(Effect.result(successTask));

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success).toBe("success");
      }
    });

    it("HttpErrTE type works with error cases", async () => {
      let mockError: HttpError | undefined;
      try {
        error(404, "Not found");
      } catch (err) {
        mockError = err as HttpError;
      }
      const errorTask: HttpErrTE<string> = Effect.fail(mockError!);
      const result = await Effect.runPromise(Effect.result(errorTask));

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect((result.failure as HttpError).status).toBe(404);
      }
    });

    it("HttpErrE type works with Result operations", () => {
      const successResult: HttpErrE<number> = Result.succeed(42);

      expect(Result.isSuccess(successResult)).toBe(true);
      if (Result.isSuccess(successResult)) {
        expect(successResult.success).toBe(42);
      }
    });

    it("HttpErrE type works with error cases", () => {
      let mockError: HttpError | undefined;
      try {
        error(500, "Server error");
      } catch (err) {
        mockError = err as HttpError;
      }
      const failureResult: HttpErrE<number> = Result.fail(mockError!);

      expect(Result.isFailure(failureResult)).toBe(true);
      if (Result.isFailure(failureResult)) {
        expect(failureResult.failure.status).toBe(500);
      }
    });
  });

  describe("throwErrIO function", () => {
    it("creates IO that can throw errors", () => {
      let mockError: HttpError | undefined;
      try {
        error(404, "Resource not found");
      } catch (err) {
        mockError = err as HttpError;
      }
      const throwFn = throwErrIO;

      expect(() => throwFn(mockError!)).toThrow();
    });

    it("preserves error information when throwing", () => {
      let mockError: HttpError | undefined;
      try {
        error(403, "Forbidden access");
      } catch (err) {
        mockError = err as HttpError;
      }
      const throwFn = throwErrIO;

      try {
        throwFn(mockError!);
        expect.fail("Should have thrown an error");
      } catch (thrownError) {
        expect(thrownError).toBe(mockError);
      }
    });

    it("works with different error types", () => {
      const errors: HttpError[] = [];

      // Create errors by catching thrown exceptions
      const errorData = [
        [400, "Bad Request"],
        [401, "Unauthorized"],
        [500, "Internal Server Error"],
      ];

      errorData.forEach(([status, message]) => {
        try {
          error(status as number, message as string);
        } catch (err) {
          errors.push(err as HttpError);
        }
      });

      const throwFn = throwErrIO;

      errors.forEach((err) => {
        expect(() => throwFn(err)).toThrow();
      });
    });

    it("can be used in fp-ts patterns", () => {
      let mockError: HttpError | undefined;
      try {
        error(500, "Database connection failed");
      } catch (err) {
        mockError = err as HttpError;
      }
      const throwFn = throwErrIO;

      // Test that it creates a proper IO function
      expect(typeof throwFn).toBe("function");
      expect(() => throwFn(mockError!)).toThrow();
    });
  });

  describe("e500 error helper", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("throws 500 error with correct message", () => {
      expect(() => e500("Internal server error occurred")).toThrow();
      expect(vi.mocked(error)).toHaveBeenCalledWith(
        500,
        "Internal server error occurred",
      );
    });

    it("throws different 500 errors with different messages", () => {
      expect(() => e500("Database connection failed")).toThrow();
      expect(() => e500("File system error")).toThrow();
      expect(() => e500("Configuration error")).toThrow();

      expect(vi.mocked(error)).toHaveBeenCalledWith(
        500,
        "Database connection failed",
      );
      expect(vi.mocked(error)).toHaveBeenCalledWith(500, "File system error");
      expect(vi.mocked(error)).toHaveBeenCalledWith(500, "Configuration error");
    });

    it("handles empty message", () => {
      expect(() => e500("")).toThrow();
      expect(vi.mocked(error)).toHaveBeenCalledWith(500, "");
    });

    it("handles special characters in message", () => {
      expect(() => e500('Error: "quotes" & symbols @#$%')).toThrow();
      expect(vi.mocked(error)).toHaveBeenCalledWith(
        500,
        'Error: "quotes" & symbols @#$%',
      );
    });

    it("handles very long messages", () => {
      const longMessage =
        "A very long error message that contains many details about what went wrong. ".repeat(
          10,
        );
      expect(() => e500(longMessage)).toThrow();
      expect(vi.mocked(error)).toHaveBeenCalledWith(500, longMessage);
    });
  });

  describe("e403 error helper", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("throws 403 error with correct message", () => {
      expect(() => e403("Access forbidden")).toThrow();
      expect(vi.mocked(error)).toHaveBeenCalledWith(403, "Access forbidden");
    });

    it("creates different error messages", () => {
      expect(() => e403("Authentication required")).toThrow();
      expect(() => e403("Insufficient permissions")).toThrow();
      expect(() => e403("Admin role required")).toThrow();

      expect(vi.mocked(error)).toHaveBeenCalledWith(
        403,
        "Authentication required",
      );
      expect(vi.mocked(error)).toHaveBeenCalledWith(
        403,
        "Insufficient permissions",
      );
      expect(vi.mocked(error)).toHaveBeenCalledWith(403, "Admin role required");
    });

    it("handles empty and special characters", () => {
      expect(() => e403("")).toThrow();
      expect(() => e403('Access denied: "admin" role required')).toThrow();

      expect(vi.mocked(error)).toHaveBeenCalledWith(403, "");
      expect(vi.mocked(error)).toHaveBeenCalledWith(
        403,
        'Access denied: "admin" role required',
      );
    });
  });

  describe("Error helper comparison", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("e500 and e403 should create different status codes", () => {
      expect(() => e500("Server error")).toThrow();
      expect(() => e403("Access denied")).toThrow();

      expect(vi.mocked(error)).toHaveBeenNthCalledWith(1, 500, "Server error");
      expect(vi.mocked(error)).toHaveBeenNthCalledWith(2, 403, "Access denied");
    });

    it("both helpers preserve message content correctly", () => {
      const message500 = "Internal server malfunction";
      const message403 = "User lacks required permissions";

      expect(() => e500(message500)).toThrow();
      expect(() => e403(message403)).toThrow();

      expect(vi.mocked(error)).toHaveBeenCalledWith(500, message500);
      expect(vi.mocked(error)).toHaveBeenCalledWith(403, message403);
    });
  });

  describe("Error helper behavior documentation", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("documents that error helpers throw and cannot be used in Effect/Result workflows directly", () => {
      // Since e500/e403 throw (via SvelteKit error function), they cannot be used
      // directly inside Effect or Result pipelines without catching first. This
      // test documents the limitation.

      expect(() => e500("Task failed")).toThrow();
      expect(() => e403("Access denied")).toThrow();

      expect(vi.mocked(error)).toHaveBeenCalledWith(500, "Task failed");
      expect(vi.mocked(error)).toHaveBeenCalledWith(403, "Access denied");
    });

    it("shows helper status mapping", () => {
      expect(() => e500("Server error")).toThrow();
      expect(() => e403("Forbidden error")).toThrow();

      expect(vi.mocked(error)).toHaveBeenNthCalledWith(1, 500, "Server error");
      expect(vi.mocked(error)).toHaveBeenNthCalledWith(
        2,
        403,
        "Forbidden error",
      );
    });
  });
});
