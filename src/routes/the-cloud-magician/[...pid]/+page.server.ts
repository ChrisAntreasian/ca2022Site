import type { PageServerLoad } from "./$types";
import { readPublicCloudMagicianFile } from "#lib/editing/resources/cloud-magician/cloud-magician.server";
import {
  defaultCloudMagicianTitle,
  type CloudMagicianFile,
  type CloudMagicianKind,
  type CloudMagicianSide,
} from "#lib/editing/resources/cloud-magician/cloud-magician";
import { resolveImageAlt } from "#lib/editing/core/media";
import { isEditorUnlockedForRequest } from "#lib/editing/core/session.server";

const defaultTitle = "The Cloud Magician";

export type CloudMagicianPublicImage = {
  key: string;
  url: string;
  alt: string;
};

export type CloudMagicianPublicPost = {
  id: number;
  pageNumber: number;
  title: string;
  kind: CloudMagicianKind;
  side: CloudMagicianSide;
  copy: string;
  images: CloudMagicianPublicImage[];
};

const toPublicPosts = (file: CloudMagicianFile): CloudMagicianPublicPost[] =>
  [...(file.data.data ?? [])]
    .sort((a, b) => a.attributes.order - b.attributes.order)
    .map((entry, index) => {
      const title = entry.attributes.title?.trim() ?? "";

      return {
        id: entry.id,
        pageNumber: index + 1,
        title,
        kind: entry.attributes.kind,
        side: entry.attributes.side ?? "right",
        copy: entry.attributes.copy?.trim() ?? "",
        images: (entry.attributes.images ?? []).map((image, imageIndex) => {
          const data = image.image.data;
          const imageName = data?.attributes.alternativeText ?? null;

          return {
            key: `${entry.id}-${imageIndex}`,
            url: data?.attributes.url ?? "",
            alt: resolveImageAlt([title, imageName], defaultCloudMagicianTitle),
          };
        }),
      };
    });

export const load: PageServerLoad = async ({ cookies }) => {
  const file = await readPublicCloudMagicianFile();

  return {
    categoryTitle: defaultTitle,
    posts: toPublicPosts(file),
    editorEnabled: isEditorUnlockedForRequest(cookies),
  };
};
