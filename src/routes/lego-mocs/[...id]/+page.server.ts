import { error } from "@sveltejs/kit";

import type { PageServerLoad } from "./$types";
import { readPublicLegoMocsFile } from "#lib/editing/resources/lego-mocs/lego-mocs.server";
import {
  formatLegoMocDate,
  legoMocImageAlt,
  type LegoMocsFile,
} from "#lib/editing/resources/lego-mocs/lego-mocs";
import { isEditorUnlockedForRequest } from "#lib/editing/core/session.server";

const defaultTitle = "Lego Mocs";
const defaultMocTitle = "untitled moc";

export type LegoMocImage = {
  /** A number unique within the page, built from the entry and image positions. */
  key: number;
  url: string;
  alt: string;
  /** `mm/dd/yyyy`, formatted from the stored date so no timezone can shift the day. */
  dateLabel: string;
  description: string;
};

export type LegoMocCreation = {
  id: number;
  title: string;
  images: LegoMocImage[];
};

const toCreations = (file: LegoMocsFile): LegoMocCreation[] =>
  [...(file.data.data ?? [])]
    // Copy before sorting so the store's own decoded array is never reordered in place.
    .sort((a, b) => a.attributes.order - b.attributes.order)
    .map((entry) => {
      const title = entry.attributes.title?.trim() || defaultMocTitle;

      return {
        id: entry.id,
        title,
        images: (entry.attributes.images ?? []).map((image, imageIndex) => {
          const data = image.image.data;

          return {
            // Negative numbers stay out of the media ids the store hands out; the page's own keys are
            // positions, not ids, and two entries can never claim the same pair.
            key: -((entry.id + 1) * 1000 + imageIndex + 1),
            url: data?.attributes.url ?? "",
            alt: legoMocImageAlt({
              imageDescription: image.description,
              entryTitle: title,
              imageName: data?.attributes.alternativeText,
            }),
            dateLabel: formatLegoMocDate(image.date),
            description: image.description?.trim() ?? "",
          };
        }),
      };
    });

export const load: PageServerLoad = async ({ cookies, params }) => {
  const file = await readPublicLegoMocsFile();
  const creations = toCreations(file);
  const rawId = params.id?.split("/")[0] ?? "";
  const requestedId = rawId.trim() === "" ? null : Number(rawId);

  if (requestedId !== null && !Number.isInteger(requestedId)) {
    throw error(404, "Lego Moc not found.");
  }

  const creation =
    requestedId === null
      ? (creations[0] ?? null)
      : (creations.find((moc) => moc.id === requestedId) ?? null);

  if (requestedId !== null && !creation) {
    throw error(404, "Lego Moc not found.");
  }

  return {
    categoryTitle: defaultTitle,
    creations,
    creation,
    editorEnabled: isEditorUnlockedForRequest(cookies),
  };
};
