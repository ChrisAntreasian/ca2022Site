import { beforeEach, describe, expect, it, vi } from "vitest";
import { Schema } from "effect";

import {
  enumerateLandingSublinkCandidates,
  isLandingPostType,
  LANDING_POST_TYPES,
  LANDING_POST_TYPE_LABELS,
} from "../../src/lib/editing/resources/landing/landing-sublinks";
import { parseLandingSectionForm } from "../../src/lib/editing/resources/landing/landing-editor";
import {
  landingFileC,
  toLandingEditorValue,
  upsertLandingEditorValue,
  type LandingFile,
  type LandingSection,
} from "../../src/lib/editing/resources/landing/landing";

// The candidates seam reads through `contentDataStore()`, so the store is
// faked the way the whole-record restore suite fakes it: the real
// `#lib/content.server` with only `contentDataStore` swapped, and `#lib/s3`
// stubbed so the server module's media imports stay inert.
const state = {
  live: new Map<string, string>(),
  calls: [] as Array<[string, string | undefined]>,
};

vi.mock("#lib/s3", () => ({
  initS3: vi.fn(),
  getS3Client: vi.fn(),
  getOptionalS3Bucket: vi.fn(() => undefined),
  getS3File: vi.fn(),
  uploadS3File: vi.fn(),
  deleteS3File: vi.fn(),
  s3BodyToString: vi.fn(),
}));

vi.mock("#lib/content.server", async () => {
  const actual = await vi.importActual<typeof import("#lib/content.server")>(
    "#lib/content.server",
  );

  return {
    ...actual,
    contentDataStore: () => ({
      readFile: async (name: string, scope?: string) => {
        state.calls.push([name, scope]);

        const json = state.live.get(name);

        // The shape a missing local live file takes: a read that rejects, not
        // one that answers empty.
        if (json === undefined) {
          throw Object.assign(new Error(`ENOENT: no such file, '${name}'`), {
            code: "ENOENT",
          });
        }

        return json;
      },
    }),
  };
});

const { listLandingSublinkCandidates } =
  await import("../../src/lib/editing/resources/landing/landing.server");

const poemsLiveRecord = () => ({
  name: "poems",
  timestamp: 1000,
  data: {
    data: [
      { id: 2, attributes: { title: "Life -> Death" } },
      { id: 7, attributes: { title: "  Snow  " } },
    ],
    meta: { pagination: { page: 1, pageCount: 1, pageSize: 10, total: 2 } },
  },
});

const landingFileWith = (
  attributes: Record<string, unknown>,
  id = 5,
): LandingFile => ({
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
                id,
                attributes: {
                  title: "Lego Mocs",
                  description: "Mocs I built.",
                  link: "/lego-mocs",
                  ...attributes,
                },
              },
            ],
          },
        },
      },
    ],
  },
});

const storedSectionOf = (file: LandingFile, id = 5) =>
  file.data.data?.[0]?.attributes.page_details?.data?.find(
    (section) => section.id === id,
  );

beforeEach(() => {
  state.live = new Map();
  state.calls = [];
});

describe("the post-type list", () => {
  it("names exactly the six post-list keys, each with a label", () => {
    expect([...LANDING_POST_TYPES]).toEqual([
      "poems",
      "web-experience",
      "lego-mocs",
      "the-cloud-magician",
      "the-quintuplapus",
      "the-souljuicer",
    ]);

    for (const postType of LANDING_POST_TYPES) {
      expect(isLandingPostType(postType)).toBe(true);
      expect(LANDING_POST_TYPE_LABELS[postType]?.trim()).toBeTruthy();
    }

    expect(isLandingPostType("landing")).toBe(false);
    expect(isLandingPostType("layout")).toBe(false);
    expect(isLandingPostType("terms-of-service")).toBe(false);
    expect(isLandingPostType("cloud-magician-prelims")).toBe(false);
    expect(isLandingPostType("")).toBe(false);
  });
});

describe("enumerateLandingSublinkCandidates", () => {
  it("lists poems by id and title, with the route's own URL shape", () => {
    expect(
      enumerateLandingSublinkCandidates("poems", poemsLiveRecord()),
    ).toEqual([
      { title: "Life -> Death", link: "/poems/2/life-death" },
      { title: "Snow", link: "/poems/7/snow" },
    ]);
  });

  it("answers an empty list for a key whose live record holds no entries", () => {
    expect(
      enumerateLandingSublinkCandidates("poems", {
        name: "poems",
        timestamp: 1,
        data: { data: [], meta: {} },
      }),
    ).toEqual([]);
  });

  it("answers an empty list for a record it cannot make sense of", () => {
    expect(enumerateLandingSublinkCandidates("poems", null)).toEqual([]);
    expect(enumerateLandingSublinkCandidates("poems", "not a record")).toEqual(
      [],
    );
    expect(
      enumerateLandingSublinkCandidates("bogus-key", poemsLiveRecord()),
    ).toEqual([]);
  });

  it("skips entries that carry no numeric id", () => {
    expect(
      enumerateLandingSublinkCandidates("poems", {
        data: {
          data: [
            { attributes: { title: "Nameless" } },
            { id: "3", attributes: { title: "Stringly typed" } },
            { id: 4, attributes: { title: "Fine" } },
          ],
        },
      }),
    ).toEqual([{ title: "Fine", link: "/poems/4/fine" }]);
  });

  it("names an untitled lego moc the way the public route does", () => {
    expect(
      enumerateLandingSublinkCandidates("lego-mocs", {
        data: {
          data: [
            { id: 4, attributes: { title: "  Snow Grouper  " } },
            { id: 5, attributes: { title: "  " } },
          ],
        },
      }),
    ).toEqual([
      { title: "Snow Grouper", link: "/lego-mocs/4/snow-grouper" },
      { title: "untitled moc", link: "/lego-mocs/5/untitled-moc" },
    ]);
  });

  it("reads web-experience's posts out of the page's rich_links envelope", () => {
    expect(
      enumerateLandingSublinkCandidates("web-experience", {
        data: {
          data: [
            {
              attributes: {
                rich_links: {
                  data: [
                    { id: 2, attributes: { title: "BondLink" } },
                    null,
                    { attributes: { title: "No id" } },
                  ],
                },
              },
            },
          ],
        },
      }),
    ).toEqual([{ title: "BondLink", link: "/web-experience/2/bondlink" }]);
  });

  it("links cloud-magician pages to the comic itself, named by page id", () => {
    // The public route ignores its rest param - every page renders the whole
    // comic - so the picker's link is the comic, and only the title varies.
    expect(
      enumerateLandingSublinkCandidates("the-cloud-magician", {
        data: {
          data: [
            { id: 9, attributes: { title: "The Beginning" } },
            { id: 10, attributes: {} },
          ],
        },
      }),
    ).toEqual([
      { title: "The Beginning", link: "/the-cloud-magician/9" },
      { title: "The Cloud Magician", link: "/the-cloud-magician/10" },
    ]);
  });

  it("filters the quintuplapus's omitted art pieces out of the list", () => {
    expect(
      enumerateLandingSublinkCandidates("the-quintuplapus", {
        data: {
          data: [
            {
              attributes: {
                title: "The Quintuplapus",
                omit: { data: [{ id: 2 }] },
                art_pieces: {
                  data: [
                    { id: 1, attributes: { title: "In the begining" } },
                    { id: 2, attributes: { title: "Omitted piece" } },
                  ],
                },
              },
            },
          ],
        },
      }),
    ).toEqual([
      { title: "In the begining", link: "/the-quintuplapus/1/in-the-begining" },
    ]);
  });

  it("names an untitled souljuicer piece the way nothing else can", () => {
    expect(
      enumerateLandingSublinkCandidates("the-souljuicer", {
        data: {
          data: [{ id: 5, attributes: { description: "A pencil piece." } }],
        },
      }),
    ).toEqual([
      {
        title: "the SoulJuicer 5",
        link: "/the-souljuicer/5/the-souljuicer-5",
      },
    ]);
  });
});

describe("parseLandingSectionForm with sublinks", () => {
  it("parses paired sublink inputs in DOM order, trimmed, empty rows dropped", () => {
    const formData = new FormData();

    formData.set("id", "5");
    formData.set("title", "Lego Mocs");
    formData.set("description", "Mocs I built.");
    formData.set("link", "/lego-mocs");
    formData.set("post_type", "  lego-mocs  ");
    formData.append("sublinkTitle", "  Snow Grouper  ");
    formData.append("sublinkLink", "  /lego-mocs/4/snow-grouper  ");
    formData.append("sublinkTitle", "   ");
    formData.append("sublinkLink", "   ");
    formData.append("sublinkTitle", "Ghost Bouncer");
    formData.append("sublinkLink", "/lego-mocs/6/ghost-bouncer");

    expect(parseLandingSectionForm(formData)).toEqual({
      id: 5,
      title: "Lego Mocs",
      description: "Mocs I built.",
      link: "/lego-mocs",
      style: "",
      post_type: "lego-mocs",
      sublinks: [
        {
          title: "Snow Grouper",
          link: "/lego-mocs/4/snow-grouper",
        },
        { title: "Ghost Bouncer", link: "/lego-mocs/6/ghost-bouncer" },
      ],
    });
  });

  it("parses a form with no sublink fields as an empty list and no post type", () => {
    const formData = new FormData();

    formData.set("id", "5");
    formData.set("title", "Lego Mocs");
    formData.set("description", "Mocs I built.");

    const parsed = parseLandingSectionForm(formData);

    expect(parsed.sublinks).toEqual([]);
    expect(parsed.post_type).toBe("");
  });

  it("keeps a row that holds only a title or only a link", () => {
    const formData = new FormData();

    formData.set("id", "5");
    formData.set("title", "Lego Mocs");
    formData.set("description", "Mocs I built.");
    formData.append("sublinkTitle", "Half a row");
    formData.append("sublinkLink", "");

    expect(parseLandingSectionForm(formData).sublinks).toEqual([
      { title: "Half a row", link: "" },
    ]);
  });
});

describe("upsertLandingEditorValue with sublinks and post_type", () => {
  const editOf = (over: Partial<LandingSection>): LandingSection => ({
    id: 5,
    title: "Lego Mocs",
    description: "Mocs I built.",
    link: "/lego-mocs",
    style: "",
    ...over,
  });

  it("preserves stored sublinks and post_type while editing the other fields", () => {
    const file = landingFileWith({
      sublinks: [{ title: "Snow Grouper", link: "/lego-mocs/4/snow-grouper" }],
      post_type: "lego-mocs",
    });

    const updated = upsertLandingEditorValue(
      file,
      { sections: [editOf({ title: "Lego Mocs!", link: "" })] },
      new Date(2000),
    );

    const attributes = storedSectionOf(updated)?.attributes as Record<
      string,
      unknown
    >;

    expect(attributes.title).toBe("Lego Mocs!");
    expect(attributes.sublinks).toEqual([
      { title: "Snow Grouper", link: "/lego-mocs/4/snow-grouper" },
    ]);
    expect(attributes.post_type).toBe("lego-mocs");
  });

  it("replaces the stored list when the editor posts new rows", () => {
    const file = landingFileWith({
      sublinks: [{ title: "Old row", link: "/old" }],
      post_type: "poems",
    });

    const updated = upsertLandingEditorValue(
      file,
      {
        sections: [
          editOf({
            post_type: "lego-mocs",
            sublinks: [
              { title: "Snow Grouper", link: "/lego-mocs/4/snow-grouper" },
              { title: "  ", link: "  " },
            ],
          }),
        ],
      },
      new Date(2000),
    );

    const attributes = storedSectionOf(updated)?.attributes as Record<
      string,
      unknown
    >;

    expect(attributes.sublinks).toEqual([
      { title: "Snow Grouper", link: "/lego-mocs/4/snow-grouper" },
    ]);
    expect(attributes.post_type).toBe("lego-mocs");
  });

  it("deletes an emptied sublink list and post type instead of writing null", () => {
    const file = landingFileWith({
      sublinks: [{ title: "Old row", link: "/old" }],
      post_type: "poems",
    });

    const updated = upsertLandingEditorValue(
      file,
      { sections: [editOf({ sublinks: [], post_type: "" })] },
      new Date(2000),
    );

    const attributes = storedSectionOf(updated)?.attributes as Record<
      string,
      unknown
    >;

    expect("sublinks" in attributes).toBe(false);
    expect("post_type" in attributes).toBe(false);
  });

  it("carries sublinks and post_type onto an appended section, and omits empty ones", () => {
    const file = landingFileWith({});

    const updated = upsertLandingEditorValue(
      file,
      {
        sections: [
          editOf({
            id: 6,
            post_type: "poems",
            sublinks: [{ title: "Snow", link: "/poems/7/snow" }],
          }),
          editOf({ id: 7, title: "Plain" }),
        ],
      },
      new Date(2000),
    );

    const sections =
      updated.data.data?.[0]?.attributes.page_details?.data ?? [];
    const lego = sections.find((section) => section.id === 6);
    const plain = sections.find((section) => section.id === 7);

    expect(lego?.attributes).toMatchObject({
      post_type: "poems",
      sublinks: [{ title: "Snow", link: "/poems/7/snow" }],
    });
    expect(plain?.attributes).not.toHaveProperty("sublinks");
    expect(plain?.attributes).not.toHaveProperty("post_type");
  });

  it("round-trips a saved sublink list through landingFileC untouched", () => {
    const file = landingFileWith({});

    const updated = upsertLandingEditorValue(
      file,
      {
        sections: [
          editOf({
            post_type: "poems",
            sublinks: [
              { title: "Life -> Death", link: "/poems/2/life-death" },
              { title: "Snow", link: "/poems/7/snow" },
            ],
          }),
        ],
      },
      new Date(2000),
    );

    // The store decodes every read through `landingFileC` and re-encodes what
    // comes back, so a field the schema drops is a field the next save loses.
    const encoded = Schema.encodeSync(landingFileC)(updated);
    const decoded = Schema.decodeUnknownSync(landingFileC)(encoded);

    expect(
      toLandingEditorValue(decoded).sections.map((section) => ({
        sublinks: section.sublinks,
        post_type: section.post_type,
      })),
    ).toEqual([
      {
        sublinks: [
          { title: "Life -> Death", link: "/poems/2/life-death" },
          { title: "Snow", link: "/poems/7/snow" },
        ],
        post_type: "poems",
      },
    ]);
  });
});

describe("listLandingSublinkCandidates", () => {
  it("lists a populated key's posts from its live record only", async () => {
    state.live.set("poems", JSON.stringify(poemsLiveRecord()));
    // A draft payload that must never leak into the picker.
    state.live.set(
      "web-experience",
      JSON.stringify({
        data: { data: [{ id: 99, attributes: { title: "Draft" } }] },
      }),
    );

    const candidates = await listLandingSublinkCandidates("poems");

    expect(candidates).toEqual([
      { title: "Life -> Death", link: "/poems/2/life-death" },
      { title: "Snow", link: "/poems/7/snow" },
    ]);
    expect(state.calls).toEqual([["poems", "live"]]);
  });

  it("answers an empty list for a live record with no entries", async () => {
    state.live.set(
      "lego-mocs",
      JSON.stringify({ name: "lego-mocs", timestamp: 1, data: { data: [] } }),
    );

    expect(await listLandingSublinkCandidates("lego-mocs")).toEqual([]);
    expect(state.calls).toEqual([["lego-mocs", "live"]]);
  });

  it("answers an empty list for a key with no live record, reading nothing else", async () => {
    expect(await listLandingSublinkCandidates("the-cloud-magician")).toEqual(
      [],
    );
    expect(state.calls).toEqual([["the-cloud-magician", "live"]]);
  });

  it("answers an empty list for a key that is not a post type, reading nothing", async () => {
    expect(await listLandingSublinkCandidates("landing")).toEqual([]);
    expect(await listLandingSublinkCandidates("")).toEqual([]);
    expect(state.calls).toEqual([]);
  });

  it("answers an empty list for a live record that is not valid JSON", async () => {
    state.live.set("poems", "{ not json");

    expect(await listLandingSublinkCandidates("poems")).toEqual([]);
  });
});
