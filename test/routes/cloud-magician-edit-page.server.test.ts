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
});

const DRAFT_TIMESTAMP = 1796774400000;

const mockFile = {
  name: "the-cloud-magician",
  timestamp: DRAFT_TIMESTAMP,
  data: {
    data: [
      {
        id: 2,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "the single post",
          kind: "single",
          side: "left",
          order: 1,
          copy: "the copy beside it",
          images: [imageSlot(20, "/uploads/single.png", "single.png")],
        },
      },
      {
        id: 1,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "the double post",
          kind: "double",
          order: 2,
          images: [
            imageSlot(10, "/uploads/finals-a.png", "finals-a.png"),
            imageSlot(11, "/uploads/finals-b.png", "finals-b.png"),
          ],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
    },
  },
};

const skeletonFile = {
  name: "the-cloud-magician",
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

const mockCloudMagicianServer = (overrides: Record<string, unknown> = {}) => {
  vi.doMock(
    "#lib/editing/resources/cloud-magician/cloud-magician.server",
    () => ({
      createCloudMagicianEntry: vi.fn(),
      deleteCloudMagicianEntry: vi.fn(async () => mockFile),
      ensureCloudMagicianBaselineSnapshot: vi.fn(),
      fillCloudMagicianEntryImageSlot: vi.fn(),
      listCloudMagicianEditorHistoryVersions: vi.fn(async () => []),
      persistCloudMagicianUpload: vi.fn(),
      readCloudMagicianDraftFile: vi.fn(async () => mockFile),
      readCloudMagicianEditorSnapshotEntries: vi.fn(async () => []),
      readCloudMagicianFile: vi.fn(async () => mockFile),
      restoreCloudMagicianEditorEntryFromSnapshot: vi.fn(),
      saveCloudMagicianEditorValue: vi.fn(async () => mockFile),
      ...overrides,
    }),
  );
};

describe("The Cloud Magician edit page server", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("opens the editor on the empty skeleton when no draft record exists yet", async () => {
    mockSession();
    mockCloudMagicianServer({
      readCloudMagicianDraftFile: vi.fn(async () => skeletonFile),
    });

    const { load } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "" },
        url: new URL("http://localhost/the-cloud-magician/edit"),
      } as never),
    );

    expect(result.editorEnabled).toBe(true);
    expect(result.editor.key).toBe("the-cloud-magician");
    expect(result.entries).toEqual([]);
    expect(result.selectedEntry).toBeNull();
    expect(result.draftVersion).toBe(DRAFT_TIMESTAMP);
  });

  it("loads the selected entry with its kind, side, and copy, and the saved message", async () => {
    mockSession();
    mockCloudMagicianServer();

    const { load } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "2" },
        url: new URL("http://localhost/the-cloud-magician/edit/2?saved=1"),
      } as never),
    );

    expect(result.selectedEntry.id).toBe(2);
    expect(result.selectedEntry.title).toBe("the single post");
    expect(result.selectedEntry.kind).toBe("single");
    expect(result.selectedEntry.side).toBe("left");
    expect(result.selectedEntry.copy).toBe("the copy beside it");
    expect(result.selectedEntry.images[0].url).toBe("/uploads/single.png");
    expect(result.entries).toHaveLength(2);
    expect(result.savedMessage).toBe("Post saved.");
  });

  it("loads the double post with its two images and no side", async () => {
    mockSession();
    mockCloudMagicianServer();

    const { load } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "1" },
        url: new URL("http://localhost/the-cloud-magician/edit/1"),
      } as never),
    );

    expect(result.selectedEntry.kind).toBe("double");
    expect(result.selectedEntry.side).toBeNull();
    expect(
      result.selectedEntry.images.map(
        (image: { imageId: number }) => image.imageId,
      ),
    ).toEqual([10, 11]);
  });

  it("persists the posted kind, side, and copy when the draft is current", async () => {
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

    type SavedValue = {
      entries: {
        id: number;
        title: string;
        kind: string;
        side?: string | null;
        copy?: string;
        sortOrder: number;
      }[];
    };
    const saveCloudMagicianEditorValue: Mock<
      (value: SavedValue) => Promise<typeof mockFile>
    > = vi.fn(async () => mockFile);

    mockCloudMagicianServer({ saveCloudMagicianEditorValue });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "2");
    formData.set("title", "the renamed post");
    formData.set("kind", "spread");
    formData.set("copy", "new copy under the spread");
    formData.set("sortOrder", "3");
    formData.set("images[0].imageId", "20");
    formData.set("images[0].url", "/uploads/single.png");
    formData.set("images[0].name", "single.png");
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
        url: new URL("http://localhost/the-cloud-magician/edit/2"),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/edit/2?saved=1",
    });

    expect(saveCloudMagicianEditorValue).toHaveBeenCalledTimes(1);
    const savedEntry =
      saveCloudMagicianEditorValue.mock.calls[0]?.[0].entries.find(
        (entry) => entry.id === 2,
      );

    expect(savedEntry).toMatchObject({
      id: 2,
      title: "the renamed post",
      kind: "spread",
      copy: "new copy under the spread",
      sortOrder: 3,
    });
  });

  it("refuses a double that carries only one image, before writing anything", async () => {
    mockSession();

    const saveCloudMagicianEditorValue = vi.fn(async () => mockFile);

    mockCloudMagicianServer({ saveCloudMagicianEditorValue });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    formData.set("title", "the double post");
    formData.set("kind", "double");
    formData.set("sortOrder", "2");
    formData.set("images[0].imageId", "10");
    formData.set("images[0].url", "/uploads/finals-a.png");
    formData.set("images[0].name", "finals-a.png");
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    const result = (await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
      url: new URL("http://localhost/the-cloud-magician/edit/1"),
    } as never)) as {
      status: number;
      data: { message: string };
    };

    expect(result.status).toBe(400);
    expect(result.data.message).toMatch(/exactly 2 images/);
    expect(saveCloudMagicianEditorValue).not.toHaveBeenCalled();
  });

  it("refuses a save whose draftVersion is stale, before writing anything", async () => {
    mockSession();

    const saveCloudMagicianEditorValue = vi.fn(async () => mockFile);

    mockCloudMagicianServer({ saveCloudMagicianEditorValue });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "2");
    formData.set("title", "a save from an older page");
    formData.set("kind", "single");
    formData.set("sortOrder", "1");
    formData.set("images[0].imageId", "20");
    formData.set("images[0].url", "/uploads/single.png");
    formData.set("images[0].name", "single.png");
    formData.set("draftVersion", "1");

    const result = (await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
      url: new URL("http://localhost/the-cloud-magician/edit/2"),
    } as never)) as {
      status: number;
      data: { conflict?: boolean; message: string };
    };

    expect(result.status).toBe(409);
    expect(result.data.conflict).toBe(true);
    expect(result.data.message).toMatch(/no longer the draft the store holds/);
    expect(saveCloudMagicianEditorValue).not.toHaveBeenCalled();
  });

  it("creates the first post and redirects to it", async () => {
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
    mockCloudMagicianServer({
      createCloudMagicianEntry: vi.fn(async () => 7),
    });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");

    await expect(
      actions.create({
        cookies: fakeCookies(),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/edit/7?saved=1",
    });
  });

  it("threads each upload through the file the previous fill returned", async () => {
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
    const saveCloudMagicianEditorValue = vi.fn(
      async (): Promise<MarkerFile> => ({
        marker: 0,
      }),
    );
    const fillCloudMagicianEntryImageSlot: Mock<
      (
        file: MarkerFile,
        entryId: number,
        slot: { imageId: number | null; url: string | null },
        image: { name: string; mime: string; size: number; url: string },
        now: Date,
      ) => Promise<MarkerFile>
    > = vi.fn(async (file) => ({ marker: file.marker + 1 }));
    const persistCloudMagicianUpload = vi.fn(async (raw: File) => ({
      name: raw.name,
      mime: raw.type,
      size: raw.size,
      url: `/uploads/${raw.name}`,
    }));

    mockCloudMagicianServer({
      saveCloudMagicianEditorValue,
      fillCloudMagicianEntryImageSlot,
      persistCloudMagicianUpload,
    });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    formData.set("title", "the double post");
    formData.set("kind", "double");
    formData.set("sortOrder", "2");
    formData.set("images[0].imageId", "10");
    formData.set("images[0].url", "/uploads/finals-a.png");
    formData.set("images[0].name", "finals-a.png");
    formData.set(
      "images[0].imageFile",
      new File(["a"], "finals-a.png", {
        type: "image/png",
      }),
    );
    formData.set("images[1].imageId", "11");
    formData.set("images[1].url", "/uploads/finals-b.png");
    formData.set("images[1].name", "finals-b.png");
    formData.set(
      "images[1].imageFile",
      new File(["b"], "finals-b.png", {
        type: "image/png",
      }),
    );
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/edit/1?saved=1",
    });

    expect(persistCloudMagicianUpload).toHaveBeenCalledTimes(2);
    expect(fillCloudMagicianEntryImageSlot).toHaveBeenCalledTimes(2);
    expect(fillCloudMagicianEntryImageSlot.mock.calls[0]?.[0]).toEqual({
      marker: 0,
    });
    expect(fillCloudMagicianEntryImageSlot.mock.calls[1]?.[0]).toEqual({
      marker: 1,
    });
    expect(fillCloudMagicianEntryImageSlot.mock.calls[0]?.[3].name).toBe(
      "finals-a.png",
    );
    expect(fillCloudMagicianEntryImageSlot.mock.calls[1]?.[3].name).toBe(
      "finals-b.png",
    );
  });
});
