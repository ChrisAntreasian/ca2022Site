import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";

describe("landing edit page server", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  const landingFile = () => ({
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

  // The real module throws this for a section id the draft does not hold; the route catches it and
  // fails 404. The mock must export the same class the route imports, or the instanceof check has
  // nothing to compare against.
  class LandingSectionNotFoundError extends Error {
    constructor(sectionId: number) {
      super(`The landing draft holds no section with id ${sectionId}.`);
      this.name = "LandingSectionNotFoundError";
    }
  }

  const mockServer = (overrides = {}) => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/landing/landing.server", () => ({
      createLandingSectionEditorValue: vi.fn(),
      deleteLandingMedia: vi.fn(async () => undefined),
      ensureLandingBaselineSnapshot: vi.fn(),
      persistLandingUpload: vi.fn(async () => ({
        name: "hero.png",
        mime: "image/png",
        size: 2048,
        url: "https://cdn.test/landing/hero.png",
      })),
      readLandingFile: vi.fn(async () => landingFile()),
      saveLandingSectionEditorValue: vi.fn(),
      listLandingSublinkCandidates: vi.fn(async () => []),
      LandingSectionNotFoundError,
      ...overrides,
    }));
  };

  it("loads the selected section from the route param", async () => {
    mockServer();

    const { load } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { sid: "6" },
        url: new URL("http://localhost/landing/edit/6?saved=1"),
      } as never),
    );

    expect(result.savedMessage).toBe("Home page section saved.");
    expect(result.selectedSection.id).toBe(6);
    expect(result.selectedSection.title).toBe("Poems");
    expect(result.landing.sections.map((s) => s.id)).toEqual([5, 6]);
  });

  it("falls back to the first section when no param is given", async () => {
    mockServer();

    const { load } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: {},
        url: new URL("http://localhost/landing/edit"),
      } as never),
    );

    expect(result.selectedSection.id).toBe(5);
  });

  it("404s on an unknown section id", async () => {
    mockServer();

    const { load } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");

    await expect(
      load({
        cookies: fakeCookies(),
        params: { sid: "99" },
        url: new URL("http://localhost/landing/edit/99"),
      } as never),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("saves a section and redirects with saved=1", async () => {
    vi.doMock("@sveltejs/kit", async () => {
      const actual =
        await vi.importActual<typeof import("@sveltejs/kit")>("@sveltejs/kit");
      return {
        ...actual,
        redirect: (status: number, location: string) => {
          throw { status, location };
        },
      };
    });

    const saveLandingSectionEditorValue = vi.fn(async () => landingFile());
    mockServer({ saveLandingSectionEditorValue });

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const formData = new FormData();
    formData.set("id", "6");
    formData.set("title", "Poems");
    formData.set("description", "Read my poems.");
    formData.set("link", "/poems");
    // The hidden field every editor form now posts: the version of the draft this page was built
    // from, which the draft-conflict guard compares with the draft the store holds. A save that does
    // not name its draft is refused before it writes anything.
    formData.set("draftVersion", "1");

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/landing/edit/6?saved=1",
    });

    expect(saveLandingSectionEditorValue).toHaveBeenCalledWith({
      id: 6,
      title: "Poems",
      description: "Read my poems.",
      link: "/poems",
      style: "",
      sublinks: [],
      post_type: "",
    });
  });

  const mockRedirect = () => {
    vi.doMock("@sveltejs/kit", async () => {
      const actual =
        await vi.importActual<typeof import("@sveltejs/kit")>("@sveltejs/kit");
      return {
        ...actual,
        redirect: (status: number, location: string) => {
          throw { status, location };
        },
      };
    });
  };

  // The shape a save action test reads back out of `saveLandingSectionEditorValue`'s call log.
  type SavedSectionCall = {
    image?: { data: { attributes?: { url?: string } } | null };
    style?: string;
    link?: string;
  };

  const savedSectionFrom = (save: {
    mock: { calls: Array<Array<unknown>> };
  }): SavedSectionCall => (save.mock.calls[0]?.[0] ?? {}) as SavedSectionCall;

  it("uploads a posted image file into the section's image envelope", async () => {
    mockRedirect();

    // The draft the action reads for the displaced-file URL: section 6 already
    // carries an image the replace displaces.
    const readLandingFile = vi.fn(async () => ({
      ...landingFile(),
      data: {
        data: [
          {
            id: 1,
            attributes: {
              title: "Home",
              page_details: {
                data: [
                  {
                    id: 6,
                    attributes: {
                      title: "Poems",
                      description: "Read.",
                      link: "/poems",
                      image: {
                        data: {
                          id: 2,
                          attributes: { url: "https://cdn.test/old.png" },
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
    }));
    const persistLandingUpload = vi.fn(async () => ({
      name: "hero.png",
      mime: "image/png",
      size: 2048,
      url: "https://cdn.test/landing/hero.png",
    }));
    const deleteLandingMedia = vi.fn(async () => undefined);
    const saveLandingSectionEditorValue = vi.fn(async () => landingFile());
    mockServer({
      readLandingFile,
      persistLandingUpload,
      deleteLandingMedia,
      saveLandingSectionEditorValue,
    });

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const formData = new FormData();
    formData.set("id", "6");
    formData.set("title", "Poems");
    formData.set("description", "Read.");
    formData.set("link", "/poems");
    formData.set("style", "text-image");
    formData.set("draftVersion", "1");
    formData.set(
      "imageFile",
      new File(["bytes"], "hero.png", { type: "image/png" }),
    );

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({ status: 303 });

    expect(persistLandingUpload).toHaveBeenCalled();
    const savedSection = savedSectionFrom(saveLandingSectionEditorValue);
    // The uploaded asset lands as a Strapi envelope, not a bare object.
    expect(savedSection.image?.data?.attributes?.url).toBe(
      "https://cdn.test/landing/hero.png",
    );
    expect(savedSection.style).toBe("text-image");
    // The displaced file is cleaned up after the save lands.
    expect(deleteLandingMedia).toHaveBeenCalledWith("https://cdn.test/old.png");
  });

  it("writes { data: null } when the form posts the remove flag", async () => {
    mockRedirect();

    const readLandingFile = vi.fn(async () => ({
      ...landingFile(),
      data: {
        data: [
          {
            id: 1,
            attributes: {
              title: "Home",
              page_details: {
                data: [
                  {
                    id: 6,
                    attributes: {
                      title: "Poems",
                      description: "Read.",
                      link: "/poems",
                      image: {
                        data: {
                          id: 2,
                          attributes: { url: "https://cdn.test/old.png" },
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
    }));
    const deleteLandingMedia = vi.fn(async () => undefined);
    const saveLandingSectionEditorValue = vi.fn(async () => landingFile());
    mockServer({
      readLandingFile,
      deleteLandingMedia,
      saveLandingSectionEditorValue,
    });

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const formData = new FormData();
    formData.set("id", "6");
    formData.set("title", "Poems");
    formData.set("description", "Read.");
    formData.set("link", "");
    formData.set("draftVersion", "1");
    formData.set("removeImage", "1");

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({ status: 303 });

    const savedSection = savedSectionFrom(saveLandingSectionEditorValue);
    // The remove path writes the explicit null envelope - the key is never
    // dropped silently - and the section's link stays optional (empty).
    expect(savedSection.image).toEqual({ data: null });
    expect(savedSection.link).toBe("");
    expect(deleteLandingMedia).toHaveBeenCalledWith("https://cdn.test/old.png");
  });

  it("leaves the stored image untouched on a save that posts no media", async () => {
    mockRedirect();

    const persistLandingUpload = vi.fn();
    const deleteLandingMedia = vi.fn();
    const saveLandingSectionEditorValue = vi.fn(async () => landingFile());
    mockServer({
      persistLandingUpload,
      deleteLandingMedia,
      saveLandingSectionEditorValue,
    });

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const formData = new FormData();
    formData.set("id", "6");
    formData.set("title", "Poems");
    formData.set("description", "Read.");
    formData.set("link", "/poems");
    formData.set("draftVersion", "1");

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({ status: 303 });

    // No file, no remove flag: no upload, no delete, and the saved section
    // carries no image key at all - the upsert's spread preserves the stored one.
    expect(persistLandingUpload).not.toHaveBeenCalled();
    expect(deleteLandingMedia).not.toHaveBeenCalled();
    expect(
      savedSectionFrom(saveLandingSectionEditorValue).image,
    ).toBeUndefined();
  });

  it("creates a new link section and redirects to the new editor", async () => {
    vi.doMock("@sveltejs/kit", async () => {
      const actual =
        await vi.importActual<typeof import("@sveltejs/kit")>("@sveltejs/kit");
      return {
        ...actual,
        redirect: (status: number, location: string) => {
          throw { status, location };
        },
      };
    });

    const created = { id: 7, title: "New link", description: "", link: "" };
    const createLandingSectionEditorValue = vi.fn(async () => created);
    mockServer({ createLandingSectionEditorValue });

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");

    await expect(
      actions.create({ cookies: fakeCookies() } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/landing/edit/7?saved=1",
    });

    expect(createLandingSectionEditorValue).toHaveBeenCalled();
  });

  // M3 regression: a save POST carrying a section id the draft does not hold must not report
  // success. Against the pre-fix code the save "succeeded" untouched and the route redirected to
  // ?saved=1; this asserts the 404 instead.
  it("fails 404 when the section id is not in the draft, without claiming a save", async () => {
    vi.doMock("@sveltejs/kit", async () => {
      const actual =
        await vi.importActual<typeof import("@sveltejs/kit")>("@sveltejs/kit");
      return {
        ...actual,
        redirect: (status: number, location: string) => {
          throw { status, location };
        },
      };
    });

    mockServer({
      saveLandingSectionEditorValue: vi.fn(async () => {
        throw new LandingSectionNotFoundError(99);
      }),
    });

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const formData = new FormData();
    formData.set("id", "99");
    formData.set("title", "Ghost");
    formData.set("description", "");
    formData.set("draftVersion", "1");

    const result = await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
    } as never);

    expect(result).toMatchObject({
      status: 404,
      data: { action: "save" },
    });
    // No "Section saved" redirect under any circumstance.
    expect((result as { location?: string }).location).toBeUndefined();
  });

  it("returns validation message when the section title is missing", async () => {
    mockServer();

    const { actions } =
      await import("../../src/routes/landing/edit/[...sid]/+page.server");
    const formData = new FormData();
    formData.set("id", "5");
    formData.set("title", " ");
    formData.set("description", "");

    const result = await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
    } as never);

    expect(result).toMatchObject({
      status: 400,
      data: {
        action: "save",
        message: "Please provide a section title before saving.",
      },
    });
  });
});
