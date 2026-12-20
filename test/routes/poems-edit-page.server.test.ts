import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";

const mockPoems = [
  { id: 2, title: "Cheese", bodyMarkdown: "Cheese body", sortOrder: 10 },
  {
    id: 4,
    title: "The Carpal Tunnel",
    bodyMarkdown: "Tunnel body",
    sortOrder: 20,
  },
];

const mockSavedFile = {
  data: {
    data: [
      {
        id: 4,
        attributes: { title: "The Carpal Tunnel" },
      },
      {
        id: 2,
        attributes: { title: "Cheese" },
      },
    ],
  },
};

describe("poems edit page server", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("loads the selected poem and saved message", async () => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/poems/poems", () => ({
      poemEditorDefinition: {
        key: "poems",
        label: "Poems",
        fields: [],
        createDefault: () => ({
          id: 0,
          title: "",
          bodyMarkdown: "",
          sortOrder: 10,
        }),
        schema: {},
      },
      toPoemEditorValues: vi.fn(() => mockPoems),
    }));

    vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
      ensurePoemsBaselineSnapshot: vi.fn(),
      readPoemsFile: vi.fn(async () => ({ name: "poems", timestamp: 1 })),
      savePoemEditorValue: vi.fn(),
    }));

    const { load } =
      await import("../../src/routes/poems/edit/[...pid]/+page.server");

    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { pid: "4/the-carpal-tunnel" },
        url: new URL("http://localhost/poems/edit/4/the-carpal-tunnel?saved=1"),
      } as never),
    );

    expect(result.editorEnabled).toBe(true);
    expect(result.savedMessage).toBe("Poem saved.");
    expect(result.editor.newPath).toBe("/poems/edit/new");
    expect(result.selectedPoem.title).toBe("The Carpal Tunnel");
  });

  it("redirects saved poems to slugged edit routes with saved=1", async () => {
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

    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/poems/poems", () => ({
      poemEditorDefinition: {
        key: "poems",
        label: "Poems",
        fields: [],
        createDefault: () => ({
          id: 0,
          title: "",
          bodyMarkdown: "",
          sortOrder: 10,
        }),
        schema: {},
      },
      toPoemEditorValues: vi.fn(() => mockPoems),
    }));

    vi.doMock("effect", async () => {
      const actual = await vi.importActual<typeof import("effect")>("effect");
      return {
        ...actual,
        Schema: {
          ...actual.Schema,
          decodeUnknownResult: () => () =>
            actual.Result.succeed({
              id: 4,
              title: "The Carpal Tunnel",
              bodyMarkdown: "Tunnel body",
              sortOrder: 20,
            }),
        },
      };
    });

    vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
      ensurePoemsBaselineSnapshot: vi.fn(),
      readPoemsFile: vi.fn(async () => ({ name: "poems", timestamp: 1 })),
      savePoemEditorValue: vi.fn(async () => mockSavedFile),
    }));

    const { actions } =
      await import("../../src/routes/poems/edit/[...pid]/+page.server");
    const formData = new FormData();
    formData.set("id", "4");
    formData.set("title", "The Carpal Tunnel");
    formData.set("bodyMarkdown", "Tunnel body");
    formData.set("sortOrder", "20");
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
      location: "/poems/edit/4/the-carpal-tunnel?saved=1",
    });
  });

  it("respects redirectTo during save-and-continue", async () => {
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

    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/poems/poems", () => ({
      poemEditorDefinition: {
        key: "poems",
        label: "Poems",
        fields: [],
        createDefault: () => ({
          id: 0,
          title: "",
          bodyMarkdown: "",
          sortOrder: 10,
        }),
        schema: {},
      },
      toPoemEditorValues: vi.fn(() => mockPoems),
    }));

    vi.doMock("effect", async () => {
      const actual = await vi.importActual<typeof import("effect")>("effect");
      return {
        ...actual,
        Schema: {
          ...actual.Schema,
          decodeUnknownResult: () => () =>
            actual.Result.succeed({
              id: 4,
              title: "The Carpal Tunnel",
              bodyMarkdown: "Tunnel body",
              sortOrder: 20,
            }),
        },
      };
    });

    vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
      ensurePoemsBaselineSnapshot: vi.fn(),
      readPoemsFile: vi.fn(async () => ({ name: "poems", timestamp: 1 })),
      savePoemEditorValue: vi.fn(async () => mockSavedFile),
    }));

    const { actions } =
      await import("../../src/routes/poems/edit/[...pid]/+page.server");
    const formData = new FormData();
    formData.set("id", "4");
    formData.set("title", "The Carpal Tunnel");
    formData.set("bodyMarkdown", "Tunnel body");
    formData.set("sortOrder", "20");
    // The hidden field every editor form now posts: the version of the draft this page was built
    // from, which the draft-conflict guard compares with the draft the store holds. A save that does
    // not name its draft is refused before it writes anything.
    formData.set("draftVersion", "1");
    formData.set("redirectTo", "/poems/edit/2/cheese");

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/poems/edit/2/cheese?saved=1",
    });
  });

  it("deletes a poem and redirects to the next remaining poem", async () => {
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

    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    const toPoemEditorValues = vi
      .fn()
      .mockReturnValueOnce(mockPoems)
      .mockReturnValueOnce([mockPoems[1]]);
    const deletePoemEditorValue = vi.fn(async () => ({ name: "poems" }));

    vi.doMock("#lib/editing/resources/poems/poems", () => ({
      poemEditorDefinition: {
        key: "poems",
        label: "Poems",
        fields: [],
        createDefault: () => ({
          id: 0,
          title: "",
          bodyMarkdown: "",
          sortOrder: 10,
        }),
        schema: {},
      },
      toPoemEditorValues,
    }));

    vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
      deletePoemEditorValue,
      ensurePoemsBaselineSnapshot: vi.fn(),
      readPoemsFile: vi.fn(async () => ({ name: "poems", timestamp: 1 })),
      savePoemEditorValue: vi.fn(async () => mockSavedFile),
    }));

    const { actions } =
      await import("../../src/routes/poems/edit/[...pid]/+page.server");
    const formData = new FormData();
    formData.set("id", "2");
    // The delete button is a formaction on the save form, so a real delete post carries the page's draft
    // stamp and the guard compares it (ticket 032): the stamp the mocked draft holds is 1.
    formData.set("draftVersion", "1");

    await expect(
      actions.delete({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/poems/edit/4/the-carpal-tunnel?deleted=1",
    });

    // The draft file the delete seam is handed is the one it is about to write over, stamp and all: the stamp is
    // what a later save or restore compares its own copy against, and a copy filed without one is not a copy any
    // later action could tell the difference to.
    expect(deletePoemEditorValue).toHaveBeenCalledWith(2, expect.any(Date), {
      name: "poems",
      timestamp: 1,
    });
  });

  it("rejects poem delete for invalid id", async () => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/poems/poems", () => ({
      poemEditorDefinition: {
        key: "poems",
        label: "Poems",
        fields: [],
        createDefault: () => ({
          id: 0,
          title: "",
          bodyMarkdown: "",
          sortOrder: 10,
        }),
        schema: {},
      },
      toPoemEditorValues: vi.fn(() => mockPoems),
    }));

    vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
      deletePoemEditorValue: vi.fn(),
      ensurePoemsBaselineSnapshot: vi.fn(),
      readPoemsFile: vi.fn(async () => ({ name: "poems", timestamp: 1 })),
      savePoemEditorValue: vi.fn(async () => mockSavedFile),
    }));

    const { actions } =
      await import("../../src/routes/poems/edit/[...pid]/+page.server");
    const formData = new FormData();
    formData.set("id", "0");

    const result = await actions.delete({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
    } as never);

    expect(result).toMatchObject({
      status: 400,
      data: {
        action: "delete",
      },
    });
  });
});
