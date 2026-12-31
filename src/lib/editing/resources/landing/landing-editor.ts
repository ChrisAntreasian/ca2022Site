import { getFormDataString } from "#lib/form-data";

import type { LandingEditorValue, LandingSection } from "./landing";

const numericField = (formData: FormData, name: string, fallback: number) => {
  const raw = getFormDataString(formData, name).trim();
  if (raw === "") return fallback;

  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
};

export const landingEditorPath = (sectionId: number | "new") =>
  `/landing/edit/${sectionId}`;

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

  if (sectionId === 0) {
    return {
      id: 0,
      title: "",
      description: "",
      link: "",
      style: "",
      image_content_margin: 0,
      image_vertical_offset: 0.5,
    };
  }

  return null;
};

export const parseLandingSectionForm = (formData: FormData): LandingSection => {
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
    link: getFormDataString(formData, "link").trim(),
    style: getFormDataString(formData, "style").trim(),
    image_content_margin: numericField(formData, "image_content_margin", 0),
    image_vertical_offset: numericField(formData, "image_vertical_offset", 0.5),
    post_type: getFormDataString(formData, "post_type").trim(),
    sublinks,
  };
};
