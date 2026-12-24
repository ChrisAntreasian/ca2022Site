import { getFormDataString } from "#lib/form-data";

import type { LandingEditorValue, LandingSection } from "./landing";

export const landingEditorPath = (sectionId: number | "new") =>
  `/landing/edit/${sectionId}`;

/** Parse the `[...sid]` route param into a section id, or null when it is not a positive integer. */
export const parseLandingEditorParam = (param: string): number | null => {
  const parsed = Number(param);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

export const selectLandingSection = (
  value: LandingEditorValue,
  sectionId: number,
): LandingSection | null => {
  const section = value.sections.find(
    (candidate) => candidate.id === sectionId,
  );

  if (section) return section;

  // `new` routes to an unsaved section id of 0 so the form can offer create semantics.
  if (sectionId === 0) {
    return { id: 0, title: "", description: "", link: "", style: "" };
  }

  return null;
};

export const parseLandingSectionForm = (formData: FormData): LandingSection => {
  // The sublink rows (ticket 056) post as parallel `sublinkTitle` /
  // `sublinkLink` inputs in DOM order; a row that holds neither filled is
  // dropped here, so an emptied row never reaches the upsert.
  const titles = formData.getAll("sublinkTitle");
  const links = formData.getAll("sublinkLink");
  const sublinks = titles
    .map((title, index) => ({
      title: typeof title === "string" ? title.trim() : "",
      link:
        typeof links[index] === "string" ? (links[index] as string).trim() : "",
    }))
    .filter((row) => row.title !== "" || row.link !== "");

  return {
    id: Number(getFormDataString(formData, "id") || "0"),
    title: getFormDataString(formData, "title"),
    description: getFormDataString(formData, "description"),
    // The link is explicitly optional: an empty link posts as "" and the upsert
    // writes null, which renders the section as text with no anchor (Welcome!).
    link: getFormDataString(formData, "link").trim(),
    // An empty style (the select's "default" option) posts as "" and the upsert
    // leaves the stored style out, so the layout is inferred.
    style: getFormDataString(formData, "style").trim(),
    // An empty post type (the select's "none" option) posts as "" and the
    // upsert leaves the stored post_type out.
    post_type: getFormDataString(formData, "post_type").trim(),
    sublinks,
    // `image` is not parsed here: an uploaded file or the remove flag arrives
    // through the save action, which sets `section.image` before the upsert.
  };
};
