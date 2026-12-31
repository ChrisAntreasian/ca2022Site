import { describe, expect, it } from "vitest";

import {
  landingImageEnvelope,
  nextLandingMediaId,
  toLandingEditorValue,
  upsertLandingEditorValue,
  type LandingEditorValue,
  type LandingFile,
} from "../../src/lib/editing/resources/landing/landing";
import {
  landingEditorPath,
  parseLandingEditorParam,
  parseLandingSectionForm,
  selectLandingSection,
} from "../../src/lib/editing/resources/landing/landing-editor";

const baseFile = (): LandingFile => ({
  name: "landing",
  timestamp: 1000,
  data: {
    data: [
      {
        id: 1,
        attributes: {
          title: "Home",
          page_details: {
            data: [
              {
                id: 5,
                attributes: {
                  title: "Welcome!",
                  description: "I'm Christopher Antreasian.",
                  link: null,
                },
              },
              {
                id: 6,
                attributes: {
                  title: "Poems",
                  description: "Read my poems.",
                  link: "/poems",
                },
              },
            ],
          },
        },
      },
    ],
  },
});

describe("landing editor value mapping", () => {
  it("maps every page section into the editor value with empty-string links", () => {
    expect(toLandingEditorValue(baseFile())).toEqual({
      sections: [
        {
          id: 5,
          title: "Welcome!",
          description: "I'm Christopher Antreasian.",
          link: "",
          style: "",
          image_content_margin: 0,
          image_vertical_offset: 0.5,
        },
        {
          id: 6,
          title: "Poems",
          description: "Read my poems.",
          link: "/poems",
          style: "",
          image_content_margin: 0,
          image_vertical_offset: 0.5,
        },
      ],
    });
  });

  it("carries a section's stored style and image envelope into the editor value", () => {
    const file = {
      ...baseFile(),
      data: {
        data: [
          {
            id: 1,
            attributes: {
              title: "Home",
              page_details: {
                data: [
                  {
                    id: 5,
                    attributes: {
                      title: "Welcome!",
                      description: "Intro.",
                      link: null,
                      style: "text-image",
                      image_content_margin: 1.25,
                      image_vertical_offset: -0.5,
                      image: {
                        data: {
                          id: 3,
                          attributes: { url: "hero.png" },
                        },
                      },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    } as unknown as LandingFile;

    expect(toLandingEditorValue(file).sections[0]).toEqual({
      id: 5,
      title: "Welcome!",
      description: "Intro.",
      link: "",
      style: "text-image",
      image_content_margin: 1.25,
      image_vertical_offset: -0.5,
      image: { data: { id: 3, attributes: { url: "hero.png" } } },
    });
  });

  it("writes a section edit back by id while preserving untouched sections", () => {
    // A realistic landing file where the intro also carries a media record that the editor must not drop.
    const fileWithImage = {
      ...baseFile(),
      data: {
        data: [
          {
            id: 1,
            attributes: {
              title: "Home",
              page_details: {
                data: [
                  {
                    id: 5,
                    attributes: {
                      title: "Welcome!",
                      description: "I'm Christopher Antreasian.",
                      link: null,
                      image: { data: { attributes: { url: "a.png" } } },
                    },
                  },
                  {
                    id: 6,
                    attributes: {
                      title: "Poems",
                      description: "Read my poems.",
                      link: "/poems",
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    } as unknown as LandingFile;

    const updated = upsertLandingEditorValue(
      fileWithImage,
      {
        sections: [
          {
            id: 5,
            title: "Welcome!",
            description: "Updated intro.",
            link: "",
          },
        ],
      },
      new Date(2000),
    );

    expect(updated.timestamp).toBe(2000);
    const sections = updated.data.data[0].attributes.page_details.data;
    const intro = sections.find((section) => section.id === 5);
    const poemLink = sections.find((section) => section.id === 6);

    expect(intro?.attributes.description).toBe("Updated intro.");
    // Empty link string maps back to null.
    expect(intro?.attributes.link).toBeNull();
    // Untouched fields survive the edit: id 6 is untouched, and the intro's media record is preserved.
    expect(poemLink?.attributes.title).toBe("Poems");
    expect(poemLink?.attributes.link).toBe("/poems");
    const introAttributes = intro?.attributes as Record<string, unknown>;
    expect(introAttributes.image).toEqual({
      data: { attributes: { url: "a.png" } },
    });
  });
});

describe("landing edit route helpers", () => {
  it("builds a per-section editor path", () => {
    expect(landingEditorPath(5)).toBe("/landing/edit/5");
  });

  it("parses the section id param, rejecting non-positive values", () => {
    expect(parseLandingEditorParam("5")).toBe(5);
    expect(parseLandingEditorParam("0")).toBeNull();
    expect(parseLandingEditorParam("abc")).toBeNull();
  });

  it("selects a section by id and offers a blank section for the new slot", () => {
    const value = toLandingEditorValue(baseFile());

    expect(selectLandingSection(value, 6)?.title).toBe("Poems");
    expect(selectLandingSection(value, 99)).toBeNull();
    expect(selectLandingSection(value, 0)).toEqual({
      id: 0,
      title: "",
      description: "",
      link: "",
      style: "",
      image_content_margin: 0,
      image_vertical_offset: 0.5,
    });
  });

  it("parses a section form and trims the link", () => {
    const formData = new FormData();
    formData.set("id", "6");
    formData.set("title", "Poems");
    formData.set("description", "Read my poems.");
    formData.set("link", "  /poems  ");
    formData.set("style", "  text-image  ");
    formData.set("image_content_margin", "1.25");
    formData.set("image_vertical_offset", "-0.5");

    expect(parseLandingSectionForm(formData)).toEqual({
      id: 6,
      title: "Poems",
      description: "Read my poems.",
      link: "/poems",
      style: "text-image",
      image_content_margin: 1.25,
      image_vertical_offset: -0.5,
      sublinks: [],
      post_type: "",
    });
  });

  it("parses a form without a style field as the default empty style", () => {
    const formData = new FormData();
    formData.set("id", "5");
    formData.set("title", "Welcome!");
    formData.set("description", "Intro.");

    expect(parseLandingSectionForm(formData)).toEqual({
      id: 5,
      title: "Welcome!",
      description: "Intro.",
      link: "",
      style: "",
      image_content_margin: 0,
      image_vertical_offset: 0.5,
      sublinks: [],
      post_type: "",
    });
  });

  it("falls back to safe image positioning defaults for invalid numbers", () => {
    const formData = new FormData();
    formData.set("id", "5");
    formData.set("title", "Welcome!");
    formData.set("description", "Intro.");
    formData.set("image_content_margin", "not-a-number");
    formData.set("image_vertical_offset", "");

    expect(parseLandingSectionForm(formData)).toMatchObject({
      image_content_margin: 0,
      image_vertical_offset: 0.5,
    });
  });
});

describe("landing section image and style saves", () => {
  const sectionOf = (file: LandingFile, id: number) =>
    file.data.data?.[0]?.attributes.page_details?.data?.find(
      (section) => section.id === id,
    );

  const fileWithStyle = () =>
    ({
      ...baseFile(),
      data: {
        data: [
          {
            id: 1,
            attributes: {
              title: "Home",
              page_details: {
                data: [
                  {
                    id: 5,
                    attributes: {
                      title: "Welcome!",
                      description: "Intro.",
                      link: null,
                      style: "text-image",
                      image: {
                        data: {
                          id: 3,
                          attributes: { url: "hero.png" },
                        },
                      },
                      poems: { data: [] },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    }) as unknown as LandingFile;

  it("writes a set style and a set image envelope, keeping every other field", () => {
    const updated = upsertLandingEditorValue(
      baseFile(),
      {
        sections: [
          {
            id: 5,
            title: "Welcome!",
            description: "Intro.",
            link: "",
            style: "text-image",
            image: {
              data: {
                id: 9,
                attributes: { url: "new-hero.png" },
              },
            } as LandingEditorValue["sections"][number]["image"],
          },
        ],
      },
      new Date(2),
    );

    const attributes = sectionOf(updated, 5)?.attributes as Record<
      string,
      unknown
    >;
    expect(attributes.style).toBe("text-image");
    expect(attributes.image).toEqual({
      data: { id: 9, attributes: { url: "new-hero.png" } },
    });
  });

  it("an edit of title, description and link leaves image and style untouched", () => {
    const updated = upsertLandingEditorValue(
      fileWithStyle(),
      {
        sections: [
          {
            id: 5,
            title: "Welcome!",
            description: "Updated intro.",
            link: "/about",
          },
        ],
      },
      new Date(2),
    );

    const attributes = sectionOf(updated, 5)?.attributes as Record<
      string,
      unknown
    >;
    expect(attributes.description).toBe("Updated intro.");
    expect(attributes.link).toBe("/about");
    expect(attributes.style).toBe("text-image");
    expect(attributes.image).toEqual({
      data: { id: 3, attributes: { url: "hero.png" } },
    });
    expect(attributes.poems).toEqual({ data: [] });
  });

  it("an empty style deletes a stored style; a removed image writes { data: null }", () => {
    const updated = upsertLandingEditorValue(
      fileWithStyle(),
      {
        sections: [
          {
            id: 5,
            title: "Welcome!",
            description: "Intro.",
            link: "",
            style: "",
            image: { data: null },
          },
        ],
      },
      new Date(2),
    );

    const attributes = sectionOf(updated, 5)?.attributes as Record<
      string,
      unknown
    >;
    expect("style" in attributes).toBe(false);
    expect(attributes.image).toEqual({ data: null });
  });

  it("appends a new section carrying its style and image when set", () => {
    const updated = upsertLandingEditorValue(
      baseFile(),
      {
        sections: [
          {
            id: 7,
            title: "New link",
            description: "Caption.",
            link: "/somewhere",
            style: "text",
            image: { data: null },
          },
        ],
      },
      new Date(2),
    );

    const appended = sectionOf(updated, 7)?.attributes as Record<
      string,
      unknown
    >;
    expect(appended.style).toBe("text");
    expect(appended.image).toEqual({ data: null });
  });
});

describe("landing image envelope", () => {
  it("numbers the next uploaded image above every stored image id", () => {
    const file = {
      ...baseFile(),
      data: {
        data: [
          {
            id: 1,
            attributes: {
              title: "Home",
              page_details: {
                data: [
                  {
                    id: 5,
                    attributes: {
                      title: "Welcome!",
                      description: "",
                      link: null,
                      image: { data: { id: 3, attributes: { url: "a.png" } } },
                    },
                  },
                  {
                    id: 6,
                    attributes: {
                      title: "Poems",
                      description: "",
                      link: "/poems",
                      image: { data: null },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    } as unknown as LandingFile;

    expect(nextLandingMediaId(file)).toBe(4);
    expect(nextLandingMediaId(baseFile())).toBe(1);
  });

  it("builds a Strapi envelope from an uploaded asset", () => {
    const envelope = landingImageEnvelope(
      baseFile(),
      {
        name: "hero.png",
        mime: "image/png",
        size: 2048,
        url: "https://cdn/hero.png",
      },
      new Date("2026-12-24T00:00:00.000Z"),
    );

    expect(envelope.data?.id).toBe(1);
    expect(envelope.data?.attributes.url).toBe("https://cdn/hero.png");
    const formats = envelope.data?.attributes.formats as
      { thumbnail?: { url: string } } | undefined;
    expect(formats?.thumbnail?.url).toContain("hero.png");
  });
});
