import type { LayoutServerLoad } from "./$types";
import { readPublicFile } from "#lib/content.server";
import type { StrapiImageData } from "#lib/typing/art";
import { initDistinctId } from "#lib/analytics";
import { isEditorUnlockedForRequest } from "#lib/editing/core/session.server";

const shortenString = (_: string) => {
  const a = _.split(" ");
  return `${a[0].charAt(0)}. ${a[1]}`;
};

/**
 * The shape of `layout.json` / its S3 copy: the outer store envelope wraps the Strapi payload.
 *
 * `image` is the full Strapi media envelope, not a URL string - measured against the tracked live copy
 * `src/data/live/layout.json`, whose `data.data[0].attributes.image` is `{data:{id,attributes:{name,
 * alternativeText,caption,width,height,formats:{thumbnail:{…}},url,…}}}`. This type used to call it `string`,
 * which is what made `Header.svelte`'s `logo: any` necessary: the value that file renders through
 * `safeImageString("thumbnail")` - a function that takes `StrapiImageData` - was typed as nothing. Naming the
 * same `StrapiImageData` `#lib/image.ts` consumes is what retires that `any`.
 */
type LayoutFile = {
  name: string;
  timestamp: number;
  data: {
    data: { attributes: { image: StrapiImageData; title: string } }[];
  };
};

export const load: LayoutServerLoad = async ({ cookies }) => {
  const file = await readPublicFile<LayoutFile>("layout");
  const d = file.data;
  await initDistinctId(cookies);

  return {
    logo: d.data[0].attributes.image,
    title: d.data[0].attributes.title,
    mobileTitle: shortenString(d.data[0].attributes.title),
    editorEnabled: isEditorUnlockedForRequest(cookies),
  };
};
