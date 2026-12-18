import type { PageServerLoad } from "./$types";
import { readPublicCloudMagicianPrelimsFile } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims.server";
import {
  cloudMagicianPrelimImageAlt,
  type CloudMagicianPrelimsFile,
} from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";
import { isEditorUnlockedForRequest } from "#lib/editing/core/session.server";

const defaultTitle = "Cloud Magician Prelims";

export type CloudMagicianPrelim = {
  id: number;
  key: number;
  url: string;
  alt: string;
  description: string;
};

const toPrelims = (file: CloudMagicianPrelimsFile): CloudMagicianPrelim[] =>
  [...(file.data.data ?? [])]
    .sort((a, b) => a.attributes.order - b.attributes.order)
    .map((entry) => {
      const data = entry.attributes.image.data;
      const imageName = data?.attributes.alternativeText ?? null;
      const description = entry.attributes.description?.trim() ?? "";

      return {
        id: entry.id,
        // A negative id keeps FullscreenImage's own ids negative the way every other gallery here
        // keeps them, and keeps them stable across renders.
        key: -entry.id,
        url: data?.attributes.url ?? "",
        alt: cloudMagicianPrelimImageAlt({
          description,
          imageName,
        }),
        description,
      };
    });

export const load: PageServerLoad = async ({ cookies }) => {
  const file = await readPublicCloudMagicianPrelimsFile();

  return {
    categoryTitle: defaultTitle,
    prelims: toPrelims(file),
    editorEnabled: isEditorUnlockedForRequest(cookies),
  };
};
