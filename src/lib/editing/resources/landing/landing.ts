import { Schema } from "effect";

import {
  artC,
  artCategoryC,
  strapiImageDataC,
  type StrapiImageData,
} from "#lib/typing/art";
import { poemC } from "#lib/typing/poem";
import { sublinkC } from "#lib/typing/page";
import {
  strapiDataArrC,
  strapiDataC,
  strapiMetaDataC,
} from "#lib/typing/strapi";
import { toStrapiImageAttributes } from "../../core/media";
import type { UploadedImageAsset } from "../../core/media.server";

import type { EditorDefinition } from "../../core/definitions";

export const landingSectionC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  description: Schema.String,
  link: Schema.String,
  /** Layout name for the section (RichLink's `text` / `text-image` /
   * `text-list`); empty or absent means the layout is inferred. Optional so
   * editor values written before this field existed still decode. */
  style: Schema.optional(Schema.String),
  /** The section's Strapi image envelope, carried through a save when the
   * editor set or removed it; absent means the section's stored image is
   * left untouched. */
  image: Schema.optional(strapiImageDataC),
  /** The section's embedded sublink rows (ticket 056); the form posts them as
   * parallel `sublinkTitle` / `sublinkLink` inputs, and an empty list deletes
   * the stored attribute rather than writing null - `landingFileC` decodes
   * `sublinks` as an optional array, never a nullable one. */
  sublinks: Schema.optional(Schema.Array(sublinkC)),
  /** The content key whose posts the sublink picker offers (ticket 056);
   * empty means the section declares no post type. */
  post_type: Schema.optional(Schema.String),
});

export type LandingSection = Schema.Schema.Type<typeof landingSectionC>;

export const landingEditorValueC = Schema.Struct({
  sections: Schema.Array(landingSectionC),
});

export type LandingEditorValue = Schema.Schema.Type<typeof landingEditorValueC>;

/**
 * Mirrors `landing.json`: envelope wrapping a single page entry whose
 * `page_details` hold the sections.
 *
 * The section attributes declare the full Strapi page_details field set -
 * `title`, `description`, `link`, plus `image`, `poems`, `art_piece`,
 * `art_categories` and the base timestamps. The editor store decodes every
 * read through this schema and re-encodes what comes back, so an undeclared
 * field is silently dropped on the next save - that is how images and the
 * favorite-poem sublinks vanished from landing drafts while this schema only
 * named three fields. Everything beyond the three edited fields is optional
 * so drafts written while that bug was live (holding only
 * `title`/`description`/`link`) still decode, but anything present now
 * round-trips.
 */
export const landingFileC = Schema.Struct({
  name: Schema.String,
  timestamp: Schema.Number,
  data: Schema.Struct({
    meta: Schema.optional(strapiMetaDataC.fields.meta),
    data: Schema.Array(
      Schema.Struct({
        id: Schema.Number,
        attributes: Schema.Struct({
          title: Schema.optional(Schema.String),
          createdAt: Schema.optional(Schema.String),
          updatedAt: Schema.optional(Schema.String),
          publishedAt: Schema.optional(Schema.NullOr(Schema.String)),
          page_details: Schema.Struct({
            data: Schema.Array(
              Schema.Struct({
                id: Schema.Number,
                attributes: Schema.Struct({
                  title: Schema.String,
                  description: Schema.String,
                  link: Schema.optional(Schema.NullOr(Schema.String)),
                  createdAt: Schema.optional(Schema.String),
                  updatedAt: Schema.optional(Schema.String),
                  publishedAt: Schema.optional(Schema.NullOr(Schema.String)),
                  image: Schema.optional(strapiImageDataC),
                  poems: Schema.optional(
                    Schema.Union([strapiDataArrC(poemC), Schema.Struct({})]),
                  ),
                  art_piece: Schema.optional(strapiDataC(artC)),
                  art_categories: Schema.optional(strapiDataArrC(artCategoryC)),
                  style: Schema.optional(Schema.String),
                  sublinks: Schema.optional(Schema.Array(sublinkC)),
                  post_type: Schema.optional(Schema.String),
                }),
              }),
            ),
          }),
        }),
      }),
    ),
  }),
});

export type LandingFile = Schema.Schema.Type<typeof landingFileC>;

export const landingEditorDefinition = {
  key: "landing",
  label: "Home Page",
  schema: landingEditorValueC,
  fields: [
    { name: "title", label: "Section title", kind: "text", required: true },
    {
      name: "description",
      label: "Section body",
      kind: "textarea",
      placeholder: "Intro text or link caption",
      required: true,
    },
    { name: "link", label: "Link", kind: "text" },
  ],
  createDefault: (): LandingEditorValue => ({ sections: [] }),
} satisfies EditorDefinition<LandingEditorValue>;

export const toLandingEditorValue = (file: LandingFile): LandingEditorValue => {
  const page = file.data.data?.[0];

  if (!page) return landingEditorDefinition.createDefault();

  return {
    sections: (page.attributes.page_details?.data ?? []).map((section) => ({
      id: section.id,
      title: section.attributes.title,
      description: section.attributes.description,
      link: section.attributes.link ?? "",
      style: section.attributes.style ?? "",
      image: section.attributes.image,
      // Left undefined when the stored section carries neither, so an editor
      // value for a plain section stays exactly the shape it always was.
      sublinks: section.attributes.sublinks,
      post_type: section.attributes.post_type,
    })),
  };
};

/** The id the next uploaded landing image gets: one above the highest id any
 * section's image envelope already carries, so a replace never collides with
 * an image another section still holds. */
export const nextLandingMediaId = (file: LandingFile): number => {
  let maxId = 0;

  for (const page of file.data.data ?? []) {
    for (const section of page.attributes.page_details?.data ?? []) {
      maxId = Math.max(maxId, section.attributes.image?.data?.id ?? 0);
    }
  }

  return maxId + 1;
};

/** The envelope an uploaded asset lands as on a section's `image` field - the
 * same shape `applyWebExperienceMediaPatch` and `applySouljuicerImagePatch`
 * produce, so the render side reads every editor image the same way. */
export const landingImageEnvelope = (
  file: LandingFile,
  asset: UploadedImageAsset,
  now = new Date(),
): StrapiImageData => {
  const timestamp = now.toISOString();

  return {
    data: {
      id: nextLandingMediaId(file),
      attributes: toStrapiImageAttributes(asset, timestamp),
    },
  };
};

/** The sublink rows an editor value carries, trimmed, with rows that hold
 * neither a title nor a link dropped - the one place both upsert paths read
 * them from. */
const sublinkRowsToStore = (section: LandingSection) =>
  (section.sublinks ?? [])
    .map((row) => ({ title: row.title.trim(), link: row.link.trim() }))
    .filter((row) => row.title !== "" || row.link !== "");

export const upsertLandingEditorValue = (
  file: LandingFile,
  value: LandingEditorValue,
  now = new Date(),
): LandingFile => {
  const page = file.data.data?.[0];

  if (!page) return file;

  const editsById = new Map(
    value.sections.map((section) => [section.id, section]),
  );
  const nextSections = (page.attributes.page_details?.data ?? []).map(
    (section) => {
      const edit = editsById.get(section.id);

      if (!edit) return section;

      const attributes = {
        ...section.attributes,
        title: edit.title,
        description: edit.description,
        link: edit.link.trim() ? edit.link : null,
      };

      // `image` and `style` ride along only when the editor touched them: an
      // absent `image` means the stored envelope stays exactly as it is (the
      // spread above already carried it), and an empty `style` means the
      // default layout - so a stored style is deleted rather than written.
      if (edit.image !== undefined) {
        attributes.image = edit.image;
      }
      if (edit.style !== undefined) {
        const style = edit.style.trim();
        if (style) {
          attributes.style = style;
        } else {
          delete attributes.style;
        }
      }

      // `sublinks` and `post_type` follow the same rule (ticket 056): an empty
      // list or an empty post type deletes the stored attribute - written as
      // null it would fail `landingFileC`'s decode on the next read - and a
      // row with neither a title nor a link is dropped rather than persisted.
      if (edit.sublinks !== undefined) {
        const rows = sublinkRowsToStore(edit);

        if (rows.length > 0) {
          attributes.sublinks = rows;
        } else {
          delete attributes.sublinks;
        }
      }
      if (edit.post_type !== undefined) {
        const postType = edit.post_type.trim();
        if (postType !== "") {
          attributes.post_type = postType;
        } else {
          delete attributes.post_type;
        }
      }

      return {
        ...section,
        attributes,
      };
    },
  );

  const appended = value.sections
    .filter(
      (section) => !nextSections.some((existing) => existing.id === section.id),
    )
    .map((section) => ({
      id: section.id,
      attributes: {
        title: section.title,
        description: section.description,
        link: section.link.trim() ? section.link : null,
        ...(section.style?.trim() ? { style: section.style.trim() } : {}),
        ...(section.image !== undefined ? { image: section.image } : {}),
        ...(sublinkRowsToStore(section).length
          ? { sublinks: sublinkRowsToStore(section) }
          : {}),
        ...(section.post_type?.trim()
          ? { post_type: section.post_type.trim() }
          : {}),
      },
    }));

  return {
    ...file,
    timestamp: now.getTime(),
    data: {
      ...file.data,
      data: [
        {
          ...page,
          attributes: {
            ...page.attributes,
            page_details: {
              ...page.attributes.page_details,
              data: [...nextSections, ...appended],
            },
          },
        },
      ],
    },
  };
};
