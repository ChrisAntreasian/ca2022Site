import { Schema } from "effect";

import {
  strapiBaseC,
  strapiDataArrC,
  strapiDataC,
  strapiMetaDataC,
} from "./strapi";
import { artC, artCategoryC, imageC, strapiImageDataC } from "./art";
import { poemC } from "./poem";

export const sublinkC = Schema.Struct({
  title: Schema.String,
  link: Schema.String,
});

export type LandingSublink = Schema.Schema.Type<typeof sublinkC>;

const pageDetailsC = Schema.Struct({
  ...strapiBaseC.fields,
  title: Schema.String,
  description: Schema.String,
  art_categories: Schema.optional(strapiDataArrC(artCategoryC)),
  poems: Schema.Union([
    strapiDataArrC(poemC),
    Schema.UndefinedOr(Schema.Struct({})),
  ]),
  link: Schema.NullOr(Schema.String),
  art_piece: Schema.optional(strapiDataC(artC)),
  image: Schema.optional(strapiImageDataC),
  style: Schema.optional(Schema.String),
  image_content_margin: Schema.optional(Schema.Number),
  image_vertical_offset: Schema.optional(Schema.Number),
  sublinks: Schema.optional(Schema.Array(sublinkC)),
  post_type: Schema.optional(Schema.String),
});

const strapiPageDetailsC = strapiDataArrC(pageDetailsC);
export type StrapiPageDetails = Schema.Schema.Type<
  typeof strapiPageDetailsC
>["data"];

export type LandingPoems = NonNullable<
  StrapiPageDetails[number]["attributes"]["poems"]
>;

const richLinkC = Schema.Struct({
  ...strapiBaseC.fields,
  title: Schema.String,
  body: Schema.String,
  image: strapiDataArrC(imageC),
  logo: strapiDataC(imageC),
  link: Schema.String,
  secondLink: Schema.NullOr(Schema.String),
  position: Schema.Number,
});

const strapiPageC = Schema.Struct({
  ...strapiBaseC.fields,
  title: Schema.String,
  page_details: strapiDataArrC(pageDetailsC),
  rich_links: Schema.optional(strapiDataArrC(richLinkC)),
});

export const pageResC = Schema.Struct({
  ...strapiMetaDataC.fields,
  ...strapiDataArrC(strapiPageC).fields,
});
export type PageRes = Schema.Schema.Type<typeof pageResC>;

export const detailsResC = Schema.Struct({
  ...strapiMetaDataC.fields,
  ...strapiPageDetailsC.fields,
});
export type DetailsRes = Schema.Schema.Type<typeof detailsResC>;
