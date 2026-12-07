import {
  CONTENT_LIVE_SOURCE,
  CONTENT_LOCAL_MIRROR,
  CONTENT_S3_PREFIX,
  ENABLE_CONTENT_EDITOR,
} from "$app/env/private";

import bundledLanding from "#data/landing.json";
import bundledLayout from "#data/layout.json";
import bundledPoems from "#data/poems.json";
import bundledTermsOfService from "#data/terms-of-service.json";
import bundledQuintuplapus from "#data/the-quintuplapus.json";
import bundledSouljuicer from "#data/the-souljuicer.json";
import bundledWebExperience from "#data/web-experience.json";
import {
  createMirroringDataStore,
  createS3DataStore,
  DEFAULT_S3_PREFIX,
  fsDataStore,
  type DataScope,
  type DataStore,
} from "#lib/dataStore.server";

export type ContentTier = "bundled" | "live";

export type ContentScope = DataScope | "bundled";

/** Content keys public pages read. Mirrors the `#data` files, not the editor's key list. */
export type ContentKey =
  | "landing"
  | "layout"
  | "poems"
  | "terms-of-service"
  | "the-quintuplapus"
  | "the-souljuicer"
  | "web-experience";

/** The repo copies, so the store can offer them as fallbacks without a page importing them. */
const BUNDLED: Record<ContentKey, unknown> = {
  landing: bundledLanding,
  layout: bundledLayout,
  poems: bundledPoems,
  "terms-of-service": bundledTermsOfService,
  "the-quintuplapus": bundledQuintuplapus,
  "the-souljuicer": bundledSouljuicer,
  "web-experience": bundledWebExperience,
};

/** The serialized repo copy, byte-identical to how a store would have written it. */
const bundledJson = (name: ContentKey): string =>
  `${JSON.stringify(BUNDLED[name], null, 2)}\n`;

export const S3_CONTENT_KEYS = [
  "poems",
  "the-quintuplapus",
  "the-souljuicer",
  "web-experience",
] as const satisfies ReadonlyArray<ContentKey>;

/** Keys deliberately pinned to the bundle so a bucket outage cannot reach them. */
export const BUNDLED_CONTENT_KEYS = [
  "landing",
  "layout",
] as const satisfies ReadonlyArray<ContentKey>;

/** Bundled payloads for `createS3DataStore`'s `fallbacks`, keyed by content key. */
const fallbacksFor = (): Record<string, string> =>
  Object.fromEntries(
    (Object.keys(BUNDLED) as ContentKey[]).map((key) => [
      key,
      bundledJson(key),
    ]),
  );

export const isLiveContentFromS3 = () =>
  (CONTENT_LIVE_SOURCE ?? "").trim() === "s3";

export const contentS3Prefix = (): string =>
  (CONTENT_S3_PREFIX ?? "").trim() || DEFAULT_S3_PREFIX;

export const isLocalMirrorEnabled = (): boolean =>
  (CONTENT_LOCAL_MIRROR ?? "").trim().toLowerCase() !== "false";

/** True when a key's public read is allowed to touch S3. */
const isInScope = (name: ContentKey, list: ReadonlyArray<ContentKey>) =>
  list.some((key) => key === name);

export const contentDataStore = (): DataStore => {
  if (!isLiveContentFromS3()) return fsDataStore;

  const s3 = createS3DataStore({
    prefix: contentS3Prefix(),
    fallbacks: fallbacksFor(),
  });

  return isLocalMirrorEnabled()
    ? createMirroringDataStore({ primary: s3, mirror: fsDataStore })
    : s3;
};

export const publicReadScope = (name: ContentKey): ContentScope => {
  if (isInScope(name, BUNDLED_CONTENT_KEYS)) {
    // With live content in S3, layout and landing read the released copy too - createS3DataStore falls
    // back to their bundled payload on any bucket failure, so a failed read still renders the shell from
    // git. Without the flag they stay pinned to bundle exactly as before: no code path touches S3.
    return isLiveContentFromS3() ? "live" : "bundled";
  }

  return isLiveContentFromS3() && isInScope(name, S3_CONTENT_KEYS)
    ? "live"
    : "bundled";
};

/** Whether a release can be offered for this key. Bundled content has no live copy to overwrite. */
export const isReleasable = (name: ContentKey): boolean =>
  isInScope(name, S3_CONTENT_KEYS) && isLiveContentFromS3();

export const requireReleasable = (name: ContentKey): void => {
  if (!isInScope(name, S3_CONTENT_KEYS)) {
    throw new Error(`Content key "${name}" has no live copy to release.`);
  }

  if (!isLiveContentFromS3()) {
    throw new Error(
      "Cannot release content while live content is still bundled (CONTENT_LIVE_SOURCE is not 's3').",
    );
  }

  if (ENABLE_CONTENT_EDITOR?.trim() !== "true") {
    throw new Error("Permission denied.");
  }
};

/** The serialized repo copy for a key, for callers that need it directly (tests, seeding). */
export const bundledContentJson = bundledJson;

export const readPublicFile = async <T>(name: ContentKey): Promise<T> => {
  const scope = publicReadScope(name);
  const source = await contentDataStore().readFile(name, scope);

  return JSON.parse(source) as T;
};
