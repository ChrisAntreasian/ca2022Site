import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import type { Mock } from "vitest";
import { loadResult } from "./loadResult";

const mockEntries = [
  {
    id: 2,
    title: "Entry Two",
    createdDate: "2024-02-01",
    medium: "ink",
    description: "Second entry",
    sortOrder: 20,
    imageUrl: null,
  },
  {
    id: 4,
    title: "Entry Four",
    createdDate: "2024-04-01",
    medium: "oil",
    description: "Fourth entry",
    sortOrder: 10,
    imageUrl: null,
  },
];

const mockFile = {
  name: "the-souljuicer",
  timestamp: 1,
  data: {
    data: [],
    meta: {
      pagination: {
        page: 1,
        pageSize: 25,
        pageCount: 0,
        total: 0,
      },
    },
  },
};

describe("SoulJuicer edit page server", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("loads the selected entry and saved message", async () => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer", () => ({
      toSouljuicerEditorValue: vi.fn(() => ({ entries: mockEntries })),
    }));

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer.server", () => ({
      ensureSouljuicerBaselineSnapshot: vi.fn(),
      readSouljuicerFile: vi.fn(async () => mockFile),
      replaceSouljuicerEntryImage: vi.fn(),
      saveSouljuicerEditorValue: vi.fn(),
    }));

    const { load } =
      await import("../../src/routes/the-souljuicer/edit/[...aid]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { aid: "4" },
        url: new URL("http://localhost/the-souljuicer/edit/4?saved=1"),
      } as never),
    );

    expect(result.editorEnabled).toBe(true);
    expect(result.savedMessage).toBe("Souljuicer entry saved.");
    expect(result.selectedEntry.id).toBe(4);
    expect(result.selectedEntry.title).toBe("Entry Four");
    expect(result.entries).toHaveLength(2);
  });

  it("persists the expanded metadata fields when saving", async () => {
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

    // The action is called with the merged editor value, and the test asserts on that argument
    // below: the mock's parameter types are annotated instead of declared so `mock.calls` keeps
    // them without leaving an unused implementation argument behind.
    type SavedSouljuicerValue = { entries: typeof mockEntries };
    const saveSouljuicerEditorValue: Mock<
      (value: SavedSouljuicerValue) => Promise<typeof mockFile>
    > = vi.fn(async () => mockFile);

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer", () => ({
      toSouljuicerEditorValue: vi.fn(() => ({ entries: mockEntries })),
    }));

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer.server", () => ({
      ensureSouljuicerBaselineSnapshot: vi.fn(),
      persistSouljuicerUpload: vi.fn(),
      readSouljuicerFile: vi.fn(async () => mockFile),
      replaceSouljuicerEntryImage: vi.fn(),
      saveSouljuicerEditorValue,
    }));

    const { actions } =
      await import("../../src/routes/the-souljuicer/edit/[...aid]/+page.server");
    const formData = new FormData();
    formData.set("id", "4");
    formData.set("title", "Updated Entry Four");
    formData.set("createdDate", "2024-05-01");
    formData.set("medium", "watercolor");
    formData.set("description", "Updated fourth entry");
    formData.set("sortOrder", "15");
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
      location: "/the-souljuicer/edit/4?saved=1",
    });

    expect(saveSouljuicerEditorValue).toHaveBeenCalledTimes(1);
    const savedEntry = saveSouljuicerEditorValue.mock.calls[0]?.[0].entries[1];

    expect(savedEntry).toMatchObject({
      id: 4,
      title: "Updated Entry Four",
      createdDate: "2024-05-01",
      medium: "watercolor",
      description: "Updated fourth entry",
      sortOrder: 15,
    });
  });

  it("deletes an entry and redirects to the next remaining entry", async () => {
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

    const deleteSouljuicerEntry = vi.fn(async () => mockFile);
    const toSouljuicerEditorValue = vi
      .fn()
      .mockReturnValueOnce({ entries: mockEntries })
      .mockReturnValueOnce({ entries: [mockEntries[0]] });

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer", () => ({
      toSouljuicerEditorValue,
    }));

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer.server", () => ({
      deleteSouljuicerEntry,
      ensureSouljuicerBaselineSnapshot: vi.fn(),
      persistSouljuicerUpload: vi.fn(),
      readSouljuicerFile: vi.fn(async () => mockFile),
      replaceSouljuicerEntryImage: vi.fn(),
      saveSouljuicerEditorValue: vi.fn(async () => mockFile),
    }));

    const { actions } =
      await import("../../src/routes/the-souljuicer/edit/[...aid]/+page.server");
    const formData = new FormData();
    formData.set("id", "4");
    // The delete post carries the page's draft stamp, and the guard compares it (ticket 032).
    formData.set("draftVersion", "1");

    await expect(
      actions.delete({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-souljuicer/edit/2?deleted=1",
    });

    expect(deleteSouljuicerEntry).toHaveBeenCalledWith(
      4,
      expect.any(Date),
      mockFile,
    );
  });

  it("blocks deleting the final remaining entry", async () => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      // Editor auth is mocked wholesale here: these suites exercise load and action behaviour, and the gate
      // itself is covered by test/lib/editor-auth.test.ts rather than repeated in every page suite.
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer", () => ({
      toSouljuicerEditorValue: vi.fn(() => ({ entries: [mockEntries[0]] })),
    }));

    vi.doMock("#lib/editing/resources/souljuicer/souljuicer.server", () => ({
      deleteSouljuicerEntry: vi.fn(),
      ensureSouljuicerBaselineSnapshot: vi.fn(),
      persistSouljuicerUpload: vi.fn(),
      readSouljuicerFile: vi.fn(async () => mockFile),
      replaceSouljuicerEntryImage: vi.fn(),
      saveSouljuicerEditorValue: vi.fn(async () => mockFile),
    }));

    const { actions } =
      await import("../../src/routes/the-souljuicer/edit/[...aid]/+page.server");
    const formData = new FormData();
    formData.set("id", "2");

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
