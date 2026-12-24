import { describe, it, expect } from "vitest";

import { upsertLandingEditorValue } from "#lib/editing/resources/landing/landing";
import type { LandingFile } from "#lib/editing/resources/landing/landing";

const landingFile = (): LandingFile => ({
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
              {
                id: 6,
                attributes: {
                  title: "Poems",
                  description: "Read.",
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

const sectionsOf = (file: LandingFile) =>
  file.data.data?.[0]?.attributes.page_details?.data ?? [];

describe("upsertLandingEditorValue appends new sections", () => {
  it("appends a section the draft does not hold, keeping existing order", () => {
    const updated = upsertLandingEditorValue(
      landingFile(),
      {
        sections: [
          { id: 5, title: "Welcome!", description: "Intro.", link: "" },
          {
            id: 7,
            title: "New link",
            description: "Caption.",
            link: "/somewhere",
          },
        ],
      },
      new Date(2),
    );

    expect(sectionsOf(updated).map((s) => s.id)).toEqual([5, 6, 7]);
    expect(sectionsOf(updated)[2]?.attributes).toEqual({
      title: "New link",
      description: "Caption.",
      link: "/somewhere",
    });
    expect(updated.timestamp).toBe(2);
  });

  it("keeps the draft's length when the value holds only existing ids", () => {
    const updated = upsertLandingEditorValue(landingFile(), {
      sections: [
        { id: 6, title: "Poems", description: "Read.", link: "/poems" },
      ],
    });

    expect(sectionsOf(updated).map((s) => s.id)).toEqual([5, 6]);
  });
});
