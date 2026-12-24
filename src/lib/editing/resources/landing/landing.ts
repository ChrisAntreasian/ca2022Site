import { Schema } from "effect";

import { sublinkC } from "#lib/typing/page";
import {
  artC,
  artCategoryC,
  strapiImageDataC,
  type StrapiImageData,
} from "#lib/typing/art";
import { poemC } from "#lib/typing/poem";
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
