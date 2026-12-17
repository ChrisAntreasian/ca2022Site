import { Effect, Array, pipe } from "effect";
import type { HttpError } from "@sveltejs/kit";

import { writeFsTE } from "#lib/file";
import { throwErrIO, type HttpErrTE, e403 } from "./error";
import { BUILD_WRITE_KEY, BUILD_ENV } from "$app/env/private";

// The gate reads the env at call time (the getS3Config() convention in s3.ts), not at import time:
// a private-env binding resolves when buildGate runs, so rotation without a rebuild is possible
// and unset vars compare unequal, keeping the gate fail-closed.
const buildGate = (key: string): Effect.Effect<string, HttpError> =>
  key === BUILD_WRITE_KEY && BUILD_ENV === "develop"
    ? Effect.succeed(key)
    : Effect.fail(e403("Permission denied.") as HttpError);

export const writeFile =
  <A>(buildKey: string) =>
  (data: A): HttpErrTE<A> =>
    writeFsTE([data, buildKey]);

export const combineResp = (
  effects: HttpErrTE<ReadonlyArray<Record<string, unknown>>>,
): HttpErrTE<Record<string, unknown>> =>
  pipe(
    effects,
    Effect.map(
      Array.reduce({} as Record<string, unknown>, (acc, curr) => ({
        ...acc,
        ...curr,
      })),
    ),
  );

export const buildRes =
  <B>(title: string, bFn: (key: string) => HttpErrTE<B>) =>
  (key: string) =>
    pipe(
      buildGate(key),
      Effect.flatMap(bFn),
      Effect.match({
        onFailure: throwErrIO,
        onSuccess: (data) => ({ title, data }),
      }),
    );
