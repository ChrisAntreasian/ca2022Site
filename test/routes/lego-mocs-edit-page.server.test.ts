import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";
import type { Mock } from "vitest";
import { loadResult } from "./loadResult";

const imageSlot = (id: number, url: string, name: string) => ({
  image: {
    data: {
      id,
      attributes: {
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
        alternativeText: name,
        caption: name,
        provider: "local",
        provider_metadata: null,
        previewUrl: null,
        url,
        formats: null,
      },
    },
  },
  date: "2026-05-01",
});

const DRAFT_TIMESTAMP = 1796688000000;

const mockFile = {
  name: "lego-mocs",
  timestamp: DRAFT_TIMESTAMP,
  data: {
    data: [
      {
        id: 4,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "The Fourth Build",
          order: 2,
          images: [imageSlot(40, "/uploads/fourth.png", "fourth.png")],
        },
      },
      {
        id: 2,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "The Second Build",
          order: 1,
          images: [],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
    },
  },
};

const skeletonFile = {
  name: "lego-mocs",
  timestamp: DRAFT_TIMESTAMP,
  data: {
    data: [],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 0, total: 0 },
    },
  },
};

const mockSession = () => {
  vi.doMock("#lib/editing/core/session.server", () => ({
    requireEditorAccess: vi.fn(),
    isEditorUnlockedForRequest: vi.fn(() => true),
  }));
};

const mockLegoMocsServer = (overrides: Record<string, unknown> = {}) => {
  vi.doMock("#lib/editing/resources/lego-mocs/lego-mocs.server", () => ({
    applyLegoMocImagesPatch: vi.fn(),
    createLegoMocEntry: vi.fn(),
    deleteLegoMocEntry: vi.fn(async () => mockFile),
    ensureLegoMocsBaselineSnapshot: vi.fn(),
    fillLegoMocEntryImageSlot: vi.fn(),
    listLegoMocsEditorHistoryVersions: vi.fn(async () => []),
    persistLegoMocUpload: vi.fn(),
    readLegoMocsDraftFile: vi.fn(async () => mockFile),
    readLegoMocsEditorSnapshotEntries: vi.fn(async () => []),
    readLegoMocsFile: vi.fn(async () => mockFile),
    restoreLegoMocsEditorEntryFromSnapshot: vi.fn(),
    saveLegoMocsEditorValue: vi.fn(async () => mockFile),
    ...overrides,
  }));
};

describe("Lego Mocs edit page server", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("opens the editor on the empty skeleton when no draft record exists yet", async () => {
    mockSession();
    mockLegoMocsServer({
      readLegoMocsDraftFile: vi.fn(async () => skeletonFile),
    });

    const { load } =
      await import("../../src/routes/lego-mocs/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "" },
        url: new URL("http://localhost/lego-mocs/edit"),
      } as never),
    );

    expect(result.editorEnabled).toBe(true);
    expect(result.editor.key).toBe("lego-mocs");
    expect(result.entries).toEqual([]);
    expect(result.selectedEntry).toBeNull();
    expect(result.draftVersion).toBe(DRAFT_TIMESTAMP);
  });

  it("loads the selected entry and the saved message", async () => {
    mockSession();
    mockLegoMocsServer();

    const { load } =
      await import("../../src/routes/lego-mocs/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "4" },
        url: new URL("http://localhost/lego-mocs/edit/4?saved=1"),
      } as never),
    );

    expect(result.selectedEntry.id).toBe(4);
    expect(result.selectedEntry.title).toBe("The Fourth Build");
    expect(result.selectedEntry.images[0].url).toBe("/uploads/fourth.png");
    expect(result.entries).toHaveLength(2);
    expect(result.savedMessage).toBe("Lego moc saved.");
  });

  it("persists the posted fields and keeps the stored images when the draft is current", async () => {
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

    mockSession();

    type SavedLegoMocsValue = {
      entries: {
        id: number;
        title: string;
        sortOrder: number;
        images: { date: string; description: string }[];
      }[];
    };
    const saveLegoMocsEditorValue: Mock<
      (value: SavedLegoMocsValue) => Promise<typeof mockFile>
    > = vi.fn(async () => mockFile);

    mockLegoMocsServer({ saveLegoMocsEditorValue });

    const { actions } =
      await import("../../src/routes/lego-mocs/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "4");
    formData.set("title", "The Renamed Build");
    formData.set("sortOrder", "5");
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
        url: new URL("http://localhost/lego-mocs/edit/4"),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/lego-mocs/edit/4?saved=1",
    });

    expect(saveLegoMocsEditorValue).toHaveBeenCalledTimes(1);
    const savedEntry = saveLegoMocsEditorValue.mock.calls[0]?.[0].entries.find(
      (entry) => entry.id === 4,
    );

    expect(savedEntry).toMatchObject({
      id: 4,
      title: "The Renamed Build",
      sortOrder: 5,
    });
    expect(savedEntry?.images).toEqual([
      {
        imageId: 40,
        url: "/uploads/fourth.png",
        name: "fourth.png",
        date: "2026-05-01",
        description: "",
      },
    ]);
  });

  it("refuses a save whose draftVersion is stale, before writing anything", async () => {
    mockSession();

    const saveLegoMocsEditorValue = vi.fn(async () => mockFile);

    mockLegoMocsServer({ saveLegoMocsEditorValue });

    const { actions } =
      await import("../../src/routes/lego-mocs/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "4");
    formData.set("title", "A save from an older page");
    formData.set("sortOrder", "5");
    formData.set("draftVersion", "1");

    const result = (await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
      url: new URL("http://localhost/lego-mocs/edit/4"),
    } as never)) as {
      status: number;
      data: { conflict?: boolean; message: string };
    };

    expect(result.status).toBe(409);
    expect(result.data.conflict).toBe(true);
    expect(result.data.message).toMatch(/no longer the draft the store holds/);
    expect(saveLegoMocsEditorValue).not.toHaveBeenCalled();
  });

  it("creates the first moc and redirects to it", async () => {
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

    mockSession();
    mockLegoMocsServer({
      createLegoMocEntry: vi.fn(async () => 7),
    });

    const { actions } =
      await import("../../src/routes/lego-mocs/edit/[...id]/+page.server");

    await expect(
      actions.create({
        cookies: fakeCookies(),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/lego-mocs/edit/7?saved=1",
    });
  });

  it("hands every staged upload, removal and description to one images patch built on the saved file", async () => {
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

    mockSession();

    type MarkerFile = { marker: number };
    const saveLegoMocsEditorValue = vi.fn(async (): Promise<MarkerFile> => ({
      marker: 0,
    }));
    const applyLegoMocImagesPatch: Mock<
      (
        file: MarkerFile,
        entryId: number,
        patch: {
          removeImageIds: number[];
          images: { name: string; mime: string; size: number; url: string }[];
          descriptionsById: { imageId: number; description: string }[];
          stagedDescriptions: string[];
        },
        now: Date,
      ) => Promise<MarkerFile>
    > = vi.fn(async (file) => ({ marker: file.marker + 1 }));
    const persistLegoMocUpload = vi.fn(async (raw: File) => ({
      name: raw.name,
      mime: raw.type,
      size: raw.size,
      url: `/uploads/${raw.name}`,
    }));

    mockLegoMocsServer({
      saveLegoMocsEditorValue,
      applyLegoMocImagesPatch,
      persistLegoMocUpload,
    });

    const { actions } =
      await import("../../src/routes/lego-mocs/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "4");
    formData.set("title", "The Renamed Build");
    formData.set("sortOrder", "5");
    formData.append(
      "imageFiles",
      new File(["one"], "one.png", {
        type: "image/png",
      }),
    );
    formData.append(
      "imageFiles",
      new File(["two"], "two.png", {
        type: "image/png",
      }),
    );
    formData.append("removeImageIds", "40");
    formData.set("imageDescriptions[40]", "the old caption");
    formData.set("imageDescriptions[staged-0]", "the first new one");
    formData.set("imageDescriptions[staged-1]", "the second new one");
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
        url: new URL("http://localhost/lego-mocs/edit/4"),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/lego-mocs/edit/4?saved=1",
    });

    expect(persistLegoMocUpload).toHaveBeenCalledTimes(2);
    expect(applyLegoMocImagesPatch).toHaveBeenCalledTimes(1);
    expect(applyLegoMocImagesPatch.mock.calls[0]?.[0]).toEqual({ marker: 0 });
    expect(applyLegoMocImagesPatch.mock.calls[0]?.[1]).toBe(4);
    expect(applyLegoMocImagesPatch.mock.calls[0]?.[2]).toEqual({
      removeImageIds: [40],
      images: [
        {
          name: "one.png",
          mime: "image/png",
          size: 3,
          url: "/uploads/one.png",
        },
        {
          name: "two.png",
          mime: "image/png",
          size: 3,
          url: "/uploads/two.png",
        },
      ],
      descriptionsById: [{ imageId: 40, description: "the old caption" }],
      stagedDescriptions: ["the first new one", "the second new one"],
    });
  });
});
