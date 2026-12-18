import {
  CONTENT_LIVE_SOURCE,
  CONTENT_LOCAL_MIRROR,
  CONTENT_S3_PREFIX,
  ENABLE_CONTENT_EDITOR,
} from "$app/env/private";

import bundledCloudMagicianPrelims from "#data/cloud-magician-prelims.json";
import bundledLanding from "#data/landing.json";
import bundledLayout from "#data/layout.json";
import bundledLegoMocs from "#data/lego-mocs.json";
import bundledPoems from "#data/poems.json";
import bundledTermsOfService from "#data/terms-of-service.json";
import bundledTheCloudMagician from "#data/the-cloud-magician.json";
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

export type ContentKey =
  | "cloud-magician-prelims"
  | "landing"
  | "layout"
  | "lego-mocs"
  | "poems"
  | "terms-of-service"
  | "the-cloud-magician"
  | "the-quintuplapus"
  | "the-souljuicer"
  | "web-experience";

const BUNDLED: Record<ContentKey, unknown> = {
  "cloud-magician-prelims": bundledCloudMagicianPrelims,
  landing: bundledLanding,
  layout: bundledLayout,
  "lego-mocs": bundledLegoMocs,
  poems: bundledPoems,
  "terms-of-service": bundledTermsOfService,
  "the-cloud-magician": bundledTheCloudMagician,
  "the-quintuplapus": bundledQuintuplapus,
  "the-souljuicer": bundledSouljuicer,
  "web-experience": bundledWebExperience,
};

const bundledJson = (name: ContentKey): string =>
  `${JSON.stringify(BUNDLED[name], null, 2)}\n`;

export const S3_CONTENT_KEYS = [
  "cloud-magician-prelims",
  "lego-mocs",
  "poems",
  "the-cloud-magician",
  "the-quintuplapus",
  "the-souljuicer",
  "web-experience",
] as const satisfies ReadonlyArray<ContentKey>;

export const BUNDLED_CONTENT_KEYS = [
  "landing",
  "layout",
] as const satisfies ReadonlyArray<ContentKey>;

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
    return isLiveContentFromS3() ? "live" : "bundled";
  }

  return isLiveContentFromS3() && isInScope(name, S3_CONTENT_KEYS)
    ? "live"
    : "bundled";
};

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

export const bundledContentJson = bundledJson;

export const readPublicFile = async <T>(name: ContentKey): Promise<T> => {
  const scope = publicReadScope(name);
  const source = await contentDataStore().readFile(name, scope);

  return JSON.parse(source) as T;
};
