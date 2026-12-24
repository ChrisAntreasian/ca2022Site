import { cleanUrlSlug } from "#lib/history";
import type { LandingSublink } from "#lib/typing/page";

/**
 * The landing sublink picker's post types (ticket 056): the six content keys
 * whose records are post lists. `landing`, `layout`, `terms-of-service` and
 * `cloud-magician-prelims` are not post lists and are never offered.
 */
export const LANDING_POST_TYPES = [
  "poems",
  "web-experience",
  "lego-mocs",
  "the-cloud-magician",
  "the-quintuplapus",
  "the-souljuicer",
] as const;

export type LandingPostType = (typeof LANDING_POST_TYPES)[number];

/** The select's option labels, keyed by the content key they post. */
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

// Everything below parses a decoded live record defensively: the picker must
// answer with an empty list rather than an error for a record it cannot read,
// so no branch here throws on an unexpected shape.

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const trimmedString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** The numeric entry id a post page's route param parses, or null when the entry carries none. */
const entryId = (entry: unknown): number | null => {
  const id = asRecord(entry)?.id;

  return typeof id === "number" && Number.isInteger(id) ? id : null;
};

const attributesOf = (entry: unknown): Record<string, unknown> =>
  asRecord(asRecord(entry)?.attributes) ?? {};

/** The public URL of one post, measured per key: the gallery and article
 * components link `/<route>/<id>/<cleanUrlSlug(title)>`, and each key's route
 * parses the leading integer segment of its rest param. */
const postUrl = (route: string, id: number, title: string): string =>
  `/${route}/${id}${title === "" ? "" : `/${cleanUrlSlug(title)}`}`;

/** `poems`: `data.data` is the poem list; the public route sorts by position,
 * the picker keeps the file's own order. */
const poemCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title = trimmedString(attributesOf(entry).title);

    return [{ title, link: postUrl("poems", id, title) }];
  });

/** `web-experience`: one page record whose posts are the `rich_links` entries
 * inside it; the public route filters null holes out of that list. */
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

/** `lego-mocs`: `data.data` is the moc list; an untitled moc renders under the
 * route's own "untitled moc" default, so the picker names it the same way. */
const legoMocCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title = trimmedString(attributesOf(entry).title) || "untitled moc";

    return [{ title, link: postUrl("lego-mocs", id, title) }];
  });

/** `the-cloud-magician`: the comic's pages live in `data.data`, but the public
 * route ignores its rest param entirely - every page renders the whole comic -
 * so each candidate's link is the comic itself, named by its page id to keep
 * the hrefs unique. */
const cloudMagicianCandidates = (json: unknown): LandingSublink[] =>
  asArray(asRecord(asRecord(json)?.data)?.data).flatMap((entry) => {
    const id = entryId(entry);
    if (id === null) return [];

    const title =
      trimmedString(attributesOf(entry).title) || "The Cloud Magician";

    return [{ title, link: `/the-cloud-magician/${id}` }];
  });

/** `the-quintuplapus`: one category record holds the art pieces in
 * `art_pieces`, and the public page filters out whatever `omit` names. */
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

/** `the-souljuicer`: `data.data` is the artwork list; the entries need not
 * carry a title at all (the bundled records do not), so an untitled piece gets
 * the key's own name plus its id. */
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

/** One key's posts as `{ title, link }` pairs for the sublink picker, from the
 * key's already-parsed live record. An unknown key, a record that is not an
 * object, or a record with no entries all answer with an empty list. */
export const enumerateLandingSublinkCandidates = (
  postType: string,
  json: unknown,
): LandingSublink[] => {
  if (!isLandingPostType(postType)) return [];

  return ENUMERATORS[postType](json);
};
