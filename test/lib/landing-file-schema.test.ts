import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Result, Schema } from "effect";
import { describe, it, expect } from "vitest";

import {
  landingFileC,
  toLandingEditorValue,
  upsertLandingEditorValue,
  type LandingFile,
} from "#lib/editing/resources/landing/landing";

const decode = (value: unknown): LandingFile => {
  const result = Schema.decodeUnknownResult(landingFileC)(value);
  if (Result.isFailure(result)) throw result.failure;
  return Result.getOrThrow(result);
};

const encode = (value: LandingFile): unknown =>
  Schema.encodeSync(landingFileC)(value);

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

const realLandingFile = (): unknown =>
  JSON.parse(
    readFileSync(path.join(repoRoot, "src", "data", "landing.json"), "utf8"),
  );

const sectionsOf = (file: LandingFile) =>
  file.data.data[0].attributes.page_details.data;

const withRichLinkFields = () => {
  const raw = realLandingFile() as {
    data: {
      data: {
        attributes: {
          page_details: {
            data: { attributes: Record<string, unknown> }[];
          };
        }[];
      };
    };
  };
  const lego = raw.data.data[0].attributes.page_details.data.find(
    (s) => s.attributes.title === "Lego Mocs",
  );
  expect(lego).toBeDefined();
  lego!.attributes.style = "text-image";
  lego!.attributes.sublinks = [
    { title: "Prelims", link: "/the-cloud-magician/prelims" },
  ];
  lego!.attributes.post_type = "lego-mocs";
  return raw;
};

describe("landingFileC round trip", () => {
  it("keeps every field a real landing.json carries", () => {
    expect(encode(decode(realLandingFile()))).toEqual(realLandingFile());
  });

  it("keeps section images through the round trip", () => {
    const sections = sectionsOf(decode(realLandingFile()));

    const welcome = sections.find((s) => s.attributes.title === "Welcome!");
    expect(welcome?.attributes.image?.data?.attributes.name).toBe("pg-51.png");

    const quintuplapus = sections.find(
      (s) => s.attributes.title === "The Quintuplapus",
    );
    expect(quintuplapus?.attributes.image?.data?.attributes.name).toBe(
      "q-aside.png",
    );
  });

  it("keeps the favorite-poem sublinks through the round trip", () => {
    const sections = sectionsOf(decode(realLandingFile()));
    const poetry = sections.find((s) => s.attributes.title === "My Poetry");

    const poems = poetry?.attributes.poems;
    expect(
      poems && "data" in poems && poems.data ? poems.data : [],
    ).toHaveLength(4);
  });

  it("keeps the Strapi meta envelope through the round trip", () => {
    const decoded = decode(realLandingFile());
    expect(decoded.data.meta?.pagination.total).toBe(1);
  });

  it("keeps base timestamps on the page entry and every section", () => {
    const file = decode(realLandingFile());
    expect(file.data.data[0].attributes.createdAt).toBeTruthy();

    for (const section of sectionsOf(file)) {
      expect(section.attributes.updatedAt).toBeTruthy();
      expect(section.attributes.publishedAt).toBeTruthy();
    }
  });

  it("round-trips the style, sublinks and post_type fields", () => {
    const raw = withRichLinkFields();
    expect(encode(decode(raw))).toEqual(raw);
  });
});

describe("landing editor save path", () => {
  it("an upsert of unchanged values preserves images and sublinks", () => {
    const file = decode(realLandingFile());
    const value = toLandingEditorValue(file);
    const updated = upsertLandingEditorValue(file, value, new Date(1));

    const sections = sectionsOf(updated);
    const welcome = sections.find((s) => s.attributes.title === "Welcome!");
    expect(welcome?.attributes.image?.data?.attributes.name).toBe("pg-51.png");

    const poetry = sections.find((s) => s.attributes.title === "My Poetry");
    const poems = poetry?.attributes.poems;
    expect(
      poems && "data" in poems && poems.data ? poems.data : [],
    ).toHaveLength(4);
  });

  it("an edit of one section leaves every other field of it alone", () => {
    const file = decode(realLandingFile());
    const value = toLandingEditorValue(file);
    const target = value.sections.find((s) => s.title === "The Quintuplapus");
    expect(target).toBeDefined();
    const updatedValue = {
      ...value,
      sections: value.sections.map((s) =>
        s.title === "The Quintuplapus"
          ? { ...s, description: "Updated caption." }
          : s,
      ),
    };

    const updated = upsertLandingEditorValue(file, updatedValue, new Date(2));
    const quintuplapus = sectionsOf(updated).find(
      (s) => s.attributes.title === "The Quintuplapus",
    );

    expect(quintuplapus?.attributes.description).toBe("Updated caption.");
    expect(quintuplapus?.attributes.image?.data?.attributes.name).toBe(
      "q-aside.png",
    );
    expect(quintuplapus?.attributes.updatedAt).toBeTruthy();
  });

  it("an upsert keeps the style, sublinks and post_type fields", () => {
    const file = decode(withRichLinkFields());

    const value = toLandingEditorValue(file);
    const updatedValue = {
      ...value,
      sections: value.sections.map((s) =>
        s.title === "Lego Mocs" ? { ...s, description: "Updated." } : s,
      ),
    };
    const updated = upsertLandingEditorValue(file, updatedValue, new Date(3));

    const updatedLego = sectionsOf(updated).find(
      (s) => s.attributes.title === "Lego Mocs",
    );
    expect(updatedLego?.attributes.description).toBe("Updated.");
    expect(updatedLego?.attributes.style).toBe("text-image");
    expect(updatedLego?.attributes.sublinks).toEqual([
      { title: "Prelims", link: "/the-cloud-magician/prelims" },
    ]);
    expect(updatedLego?.attributes.post_type).toBe("lego-mocs");
  });
});

describe("landingFileC leniency", () => {
  const fileWithPoems = (poems: unknown) => ({
    name: "landing",
    timestamp: 1,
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
                    poems,
                  },
                },
              ],
            },
          },
        },
      ],
    },
  });

  it("decodes a draft stripped to the three edited fields", () => {
    const stripped = {
      name: "landing",
      timestamp: 1,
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
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    };

    expect(() => decode(stripped)).not.toThrow();
  });

  it("passes the Strapi empty-relation placeholder through unchanged", () => {
    const file = fileWithPoems({});
    expect(encode(decode(file))).toEqual(file);
  });

  it("passes a non-relation poems object through instead of rewriting it", () => {
    const file = fileWithPoems({ legacy: { shape: true } });
    expect(encode(decode(file))).toEqual(file);
  });
});
