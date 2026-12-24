import { Schema } from "effect";

import { artC, artCategoryC, strapiImageDataC } from "#lib/typing/art";
import { poemC } from "#lib/typing/poem";
import {
  strapiDataArrC,
  strapiDataC,
  strapiMetaDataC,
} from "#lib/typing/strapi";

import type { EditorDefinition } from "../../core/definitions";

export const landingSectionC = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  description: Schema.String,
  link: Schema.String,
});

export type LandingSection = Schema.Schema.Type<typeof landingSectionC>;

export const landingEditorValueC = Schema.Struct({
  sections: Schema.Array(landingSectionC),
});

export type LandingEditorValue = Schema.Schema.Type<typeof landingEditorValueC>;

/**
 * Mirrors `landing.json`. The editor store decodes every read through this schema
 * and re-encodes what comes back, so an undeclared field is dropped on the next
 * save; fields beyond the three the editor edits stay optional.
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
                  // The second member is a pass-through, not a match: Strapi's
                  // `{}` placeholder for an empty relation (or any hand-edited
                  // shape) decodes and re-encodes unchanged, never as `{}`.
                  poems: Schema.optional(
                    Schema.Union([
                      strapiDataArrC(poemC),
                      Schema.Record(Schema.String, Schema.Any),
                    ]),
                  ),
                  art_piece: Schema.optional(strapiDataC(artC)),
                  art_categories: Schema.optional(strapiDataArrC(artCategoryC)),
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
    })),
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

      return {
        ...section,
        attributes: {
          ...section.attributes,
          title: edit.title,
          description: edit.description,
          link: edit.link.trim() ? edit.link : null,
        },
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
