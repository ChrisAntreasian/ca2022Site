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
  style: Schema.optional(Schema.String),
  image_content_margin: Schema.optional(Schema.Number),
  image_vertical_offset: Schema.optional(Schema.Number),
  image: Schema.optional(strapiImageDataC),
  sublinks: Schema.optional(Schema.Array(sublinkC)),
  post_type: Schema.optional(Schema.String),
});

export type LandingSection = Schema.Schema.Type<typeof landingSectionC>;

export const landingEditorValueC = Schema.Struct({
  sections: Schema.Array(landingSectionC),
});

export type LandingEditorValue = Schema.Schema.Type<typeof landingEditorValueC>;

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
                    Schema.Union([
                      strapiDataArrC(poemC),
                      Schema.Record(Schema.String, Schema.Any),
                    ]),
                  ),
                  art_piece: Schema.optional(strapiDataC(artC)),
                  art_categories: Schema.optional(strapiDataArrC(artCategoryC)),
                  style: Schema.optional(Schema.String),
                  image_content_margin: Schema.optional(Schema.Number),
                  image_vertical_offset: Schema.optional(Schema.Number),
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
      image_content_margin: section.attributes.image_content_margin ?? 0,
      image_vertical_offset: section.attributes.image_vertical_offset ?? 0.5,
      image: section.attributes.image,
      sublinks: section.attributes.sublinks,
      post_type: section.attributes.post_type,
    })),
  };
};

export const nextLandingMediaId = (file: LandingFile): number => {
  let maxId = 0;

  for (const page of file.data.data ?? []) {
    for (const section of page.attributes.page_details?.data ?? []) {
      maxId = Math.max(maxId, section.attributes.image?.data?.id ?? 0);
    }
  }

  return maxId + 1;
};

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
        if (edit.image_content_margin !== undefined) {
          attributes.image_content_margin = edit.image_content_margin;
        }
        if (edit.image_vertical_offset !== undefined) {
          attributes.image_vertical_offset = edit.image_vertical_offset;
        }
      }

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
        ...(section.image_content_margin !== undefined
          ? { image_content_margin: section.image_content_margin }
          : {}),
        ...(section.image_vertical_offset !== undefined
          ? { image_vertical_offset: section.image_vertical_offset }
          : {}),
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
