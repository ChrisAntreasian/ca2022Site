import { describe, expect, it } from "vitest";
import { Result, Schema } from "effect";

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

import type { ContentKey } from "#lib/content.server";

import { landingFileC } from "#lib/editing/resources/landing/landing";
import { cloudMagicianPrelimsFileC } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";
import { layoutFileC } from "#lib/editing/resources/layout/layout";
import { legoMocsFileC } from "#lib/editing/resources/lego-mocs/lego-mocs";
import { poemsFileC } from "#lib/editing/resources/poems/poems";
import { quintuplapusFileC } from "#lib/editing/resources/quintuplapus/quintuplapus";
import { souljuicerFileC } from "#lib/editing/resources/souljuicer/souljuicer";
import { termsOfServiceFileC } from "#lib/editing/resources/terms-of-service/terms-of-service";
import { cloudMagicianFileC } from "#lib/editing/resources/cloud-magician/cloud-magician";
import { webExperienceFileC } from "#lib/editing/resources/web-experience/web-experience";

const BUNDLED_PAYLOADS: Record<ContentKey, unknown> = {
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

const decodeFailure = <T>(
  name: ContentKey,
  codec: Schema.Codec<T, unknown>,
  payload: unknown,
): string | null => {
  const result = Schema.decodeResult(codec)(payload);

  if (Result.isSuccess(result)) {
    return null;
  }

  const message = String(result.failure.message).replace(/\s+/g, " ").trim();

  return `${name}: ${message.slice(0, 300)}`;
};

const bundledFailures = (): string[] =>
  [
    decodeFailure(
      "cloud-magician-prelims",
      cloudMagicianPrelimsFileC,
      bundledCloudMagicianPrelims,
    ),
    decodeFailure("landing", landingFileC, bundledLanding),
    decodeFailure("layout", layoutFileC, bundledLayout),
    decodeFailure("lego-mocs", legoMocsFileC, bundledLegoMocs),
    decodeFailure("poems", poemsFileC, bundledPoems),
    decodeFailure(
      "terms-of-service",
      termsOfServiceFileC,
      bundledTermsOfService,
    ),
    decodeFailure(
      "the-cloud-magician",
      cloudMagicianFileC,
      bundledTheCloudMagician,
    ),
    decodeFailure("the-quintuplapus", quintuplapusFileC, bundledQuintuplapus),
    decodeFailure("the-souljuicer", souljuicerFileC, bundledSouljuicer),
    decodeFailure("web-experience", webExperienceFileC, bundledWebExperience),
  ].filter((failure): failure is string => failure !== null);

describe("bundled content payloads", () => {
  it("decodes every repo copy through the codec that reads it", () => {
    expect(bundledFailures()).toEqual([]);
  });

  it("checks a codec for every key the store can serve", async () => {
    const content = await import("#lib/content.server");

    const storeKeys: ContentKey[] = [
      ...content.S3_CONTENT_KEYS,
      ...content.BUNDLED_CONTENT_KEYS,
      "terms-of-service",
    ];

    for (const key of storeKeys) {
      expect(Object.keys(BUNDLED_PAYLOADS)).toContain(key);
    }
  });

  it("checks the same values the store serves as fallbacks", async () => {
    const content = await import("#lib/content.server");

    for (const key of Object.keys(BUNDLED_PAYLOADS) as ContentKey[]) {
      expect(JSON.parse(content.bundledContentJson(key))).toEqual(
        BUNDLED_PAYLOADS[key],
      );
    }
  });
});
