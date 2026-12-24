import { cleanUrlSlug } from "#lib/history";
import type { LandingSublink } from "#lib/typing/page";

export const LANDING_POST_TYPES = [
  "poems",
  "web-experience",
  "lego-mocs",
  "the-cloud-magician",
  "the-quintuplapus",
  "the-souljuicer",
] as const;

export type LandingPostType = (typeof LANDING_POST_TYPES)[number];

export const LANDING_POST_TYPE_LABELS: Readonly<
  Record<LandingPostType, string>
> = {
  poems: "Poems",
  "web-experience": "Web Experience",
  "lego-mocs": "Lego Mocs",
  "the-cloud-magician": "The Cloud Magician",
  "the-quintuplapus": "The Quintuplapus",
  "the-souljuicer": "the SoulJuicer",
};

export const isLandingPostType = (value: string): value is LandingPostType =>
  (LANDING_POST_TYPES as readonly string[]).includes(value);

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const trimmedString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const entryId = (entry: unknown): number | null => {
  const id = asRecord(entry)?.id;

  return typeof id === "number" && Number.isInteger(id) ? id : null;
};

const attributesOf = (entry: unknown): Record<string, unknown> =>
  asRecord(asRecord(entry)?.attributes) ?? {};

const postUrl = (route: string, id: number, title: string): string =>
  `/${route}/${id}${title === "" ? "" : `/${cleanUrlSlug(title)}`}`;

const poemCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title = trimmedString(attributesOf(entry).title);

    return [{ title, link: postUrl("poems", id, title) }];
  });

const webExperienceCandidates = (json: unknown): LandingSublink[] => {
  const page = asArray(asRecord(asRecord(json)?.data)?.data)[0];
  const richLinks = asRecord(attributesOf(page).rich_links);

  return asArray(richLinks?.data)
    .filter((entry) => entry !== null && entry !== undefined)
    .flatMap((entry) => {
      const id = entryId(entry);
      if (id === null) return [];

      const title = trimmedString(attributesOf(entry).title);

      return [{ title, link: postUrl("web-experience", id, title) }];
    });
};

const legoMocCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title = trimmedString(attributesOf(entry).title) || "untitled moc";

    return [{ title, link: postUrl("lego-mocs", id, title) }];
  });

const cloudMagicianCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title =
      trimmedString(attributesOf(entry).title) || "The Cloud Magician";

    return [{ title, link: `/the-cloud-magician/${id}` }];
  });

const quintuplapusCandidates = (json: unknown): LandingSublink[] => {
  const category = asArray(asRecord(asRecord(json)?.data)?.data)[0];
  const attributes = attributesOf(category);
  const omitted = new Set(
    asArray(asRecord(attributes.omit)?.data)
      .map((entry) => entryId(entry))
      .filter((id): id is number => id !== null),
  );

  return asArray(asRecord(attributes.art_pieces)?.data)
    .filter((entry) => {
      const id = entryId(entry);

      return id !== null && !omitted.has(id);
    })
    .flatMap((entry) => {
      const id = entryId(entry);
      if (id === null) return [];

      const title =
        trimmedString(attributesOf(entry).title) || `The Quintuplapus ${id}`;

      return [{ title, link: postUrl("the-quintuplapus", id, title) }];
    });
};

const souljuicerCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title =
      trimmedString(attributesOf(entry).title) || `the SoulJuicer ${id}`;

    return [{ title, link: postUrl("the-souljuicer", id, title) }];
  });

const ENUMERATORS: Readonly<
  Record<LandingPostType, (json: unknown) => LandingSublink[]>
> = {
  poems: poemCandidates,
  "web-experience": webExperienceCandidates,
  "lego-mocs": legoMocCandidates,
  "the-cloud-magician": cloudMagicianCandidates,
  "the-quintuplapus": quintuplapusCandidates,
  "the-souljuicer": souljuicerCandidates,
};

export const enumerateLandingSublinkCandidates = (
  postType: string,
  json: unknown,
): LandingSublink[] => {
  if (!isLandingPostType(postType)) return [];

  return ENUMERATORS[postType](json);
};
