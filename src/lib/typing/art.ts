import { Schema } from "effect";
import { strapiBaseC, strapiDataArrC, strapiUpdatedC, withIdC } from "./strapi";

const imageBaseC = Schema.Struct({
  ext: Schema.String,
  height: Schema.Number,
  hash: Schema.String,
  mime: Schema.String,
  name: Schema.String,
  size: Schema.Number,
  url: Schema.String,
  width: Schema.Number,
  path: Schema.NullOr(Schema.String),
});

const imageAttrsC = Schema.Struct({
  ...strapiUpdatedC.fields,
  alternativeText: Schema.String,
  caption: Schema.String,
  provider: Schema.String,
  provider_metadata: Schema.Any,
  previewUrl: Schema.NullOr(Schema.String),
  url: Schema.String,
  // Strapi carries these on the image attributes themselves, not only inside
  // `formats`. The editor store decodes every read and re-encodes what comes
  // back, so an undeclared field is dropped on the next save - these are
  // declared optional (not every writer carries all of them) so they survive
  // the round trip.
  name: Schema.optional(Schema.String),
  ext: Schema.optional(Schema.String),
  hash: Schema.optional(Schema.String),
  mime: Schema.optional(Schema.String),
  size: Schema.optional(Schema.Number),
  width: Schema.optional(Schema.Number),
  height: Schema.optional(Schema.Number),
  path: Schema.optional(Schema.NullOr(Schema.String)),
  // `formats` is optional rather than required: not every writer carries it,
  // and a required member here would fail the decode of any image that lacks
  // it (the editor store 500s on a failed decode, dropping the whole record).
  formats: Schema.optional(
    Schema.Union([
      Schema.Null,
      Schema.Struct({}),
      Schema.Struct({
        small: imageBaseC,
        medium: Schema.optional(imageBaseC),
        thumbnail: imageBaseC,
      }),
    ]),
  ),
});

export const imageC = Schema.Union([imageBaseC, imageAttrsC]);

export const strapiImageDataC = Schema.Struct({
  data: Schema.NullOr(withIdC(imageAttrsC)),
});

export type StrapiImageData = Schema.Schema.Type<typeof strapiImageDataC>;

export const artBaseC = Schema.Struct({
  ...strapiBaseC.fields,
  description: Schema.String,
  order: Schema.Number,
  image: strapiImageDataC,
});

export const artC = Schema.Struct({
  ...artBaseC.fields,
  title: Schema.String,
  createdDate: Schema.String,
  medium: Schema.String,
});

export const artWithIdC = withIdC(artC);
export type ArtWithId = Schema.Schema.Type<typeof artWithIdC>;

export const artCategoryC = Schema.Struct({
  ...strapiBaseC.fields,
  title: Schema.String,
  art_pieces: Schema.optional(strapiDataArrC(artC)),
  omit: Schema.optional(strapiDataArrC(Schema.Null)),
});
