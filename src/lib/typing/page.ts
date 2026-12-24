import { Schema } from "effect";

import {
  strapiBaseC,
  strapiDataArrC,
  strapiDataC,
  strapiMetaDataC,
} from "./strapi";
import { artC, artCategoryC, imageC, strapiImageDataC } from "./art";
import { poemC } from "./poem";

/** A free-form embedded link in a landing section's sublist (ticket 054). */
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
  /** Layout name the sidebar's RichLink component renders this section with. */
  style: Schema.optional(Schema.String),
  /** Embedded free-form sublink list; rendered when present. */
  sublinks: Schema.optional(Schema.Array(sublinkC)),
  /** Content key whose posts a sublink picker offers (ticket 056 consumes it). */
  post_type: Schema.optional(Schema.String),
});

const strapiPageDetailsC = strapiDataArrC(pageDetailsC);
export type StrapiPageDetails = Schema.Schema.Type<
  typeof strapiPageDetailsC
>["data"];

/** The `poems` relation as it lands on a landing section: either the Strapi
 * data envelope or the empty-object placeholder Strapi sends for an empty
 * relation. */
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
