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

const DRAFT_TIMESTAMP = 1796860800000;

const mockFile = {
  name: "cloud-magician-prelims",
  timestamp: DRAFT_TIMESTAMP,
  data: {
    data: [
      {
        id: 2,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          order: 2,
          ...imageSlot(20, "/uploads/two.png", "two.png"),
        },
      },
      {
        id: 1,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          description: "the opening page",
          order: 1,
          ...imageSlot(10, "/uploads/one.png", "one.png"),
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
    },
  },
};

const skeletonFile = {
  name: "cloud-magician-prelims",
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

const mockPrelimsServer = (overrides: Record<string, unknown> = {}) => {
  vi.doMock(
    "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims.server",
    () => ({
      createCloudMagicianPrelimEntry: vi.fn(),
      deleteCloudMagicianPrelimEntry: vi.fn(async () => mockFile),
      ensureCloudMagicianPrelimsBaselineSnapshot: vi.fn(),
      listCloudMagicianPrelimsEditorHistoryVersions: vi.fn(async () => []),
      persistCloudMagicianPrelimUpload: vi.fn(),
      readCloudMagicianPrelimsDraftFile: vi.fn(async () => mockFile),
      readCloudMagicianPrelimsEditorSnapshotEntries: vi.fn(async () => []),
      readCloudMagicianPrelimsFile: vi.fn(async () => mockFile),
      replaceCloudMagicianPrelimEntryImage: vi.fn(),
      restoreCloudMagicianPrelimsEditorEntryFromSnapshot: vi.fn(),
      saveCloudMagicianPrelimsEditorValue: vi.fn(async () => mockFile),
      ...overrides,
    }),
  );
};

const redirectThrows = async () => {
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

describe("Cloud Magician prelims edit page server", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("opens the editor on the empty skeleton when no draft record exists yet", async () => {
    mockSession();
    mockPrelimsServer({
      readCloudMagicianPrelimsDraftFile: vi.fn(async () => skeletonFile),
    });

    const { load } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "" },
        url: new URL("http://localhost/the-cloud-magician/prelims/edit"),
      } as never),
    );

    expect(result.editorEnabled).toBe(true);
    expect(result.editor.key).toBe("cloud-magician-prelims");
    expect(result.entries).toEqual([]);
    expect(result.selectedEntry).toBeNull();
    expect(result.draftVersion).toBe(DRAFT_TIMESTAMP);
  });

  it("loads the selected entry and the saved message", async () => {
    mockSession();
    mockPrelimsServer();

    const { load } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const result = loadResult(
      await load({
        cookies: fakeCookies(),
        params: { id: "1" },
        url: new URL(
          "http://localhost/the-cloud-magician/prelims/edit/1?saved=1",
        ),
      } as never),
    );

    expect(result.selectedEntry.id).toBe(1);
    expect(result.selectedEntry.description).toBe("the opening page");
    expect(result.selectedEntry.imageUrl).toBe("/uploads/one.png");
    expect(result.entries).toHaveLength(2);
    expect(result.savedMessage).toBe("Prelim saved.");
  });

  it("persists the posted fields when the draft is current, and redirects back to the entry", async () => {
    await redirectThrows();
    mockSession();

    type SavedPrelimsValue = {
      entries: { id: number; description: string; sortOrder: number }[];
    };
    const saveCloudMagicianPrelimsEditorValue: Mock<
      (value: SavedPrelimsValue) => Promise<typeof mockFile>
    > = vi.fn(async () => mockFile);

    mockPrelimsServer({ saveCloudMagicianPrelimsEditorValue });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    formData.set("description", "the renamed sketch");
    formData.set("sortOrder", "5");
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
        url: new URL("http://localhost/the-cloud-magician/prelims/edit/1"),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/prelims/edit/1?saved=1",
    });

    expect(saveCloudMagicianPrelimsEditorValue).toHaveBeenCalledTimes(1);
    const savedEntry =
      saveCloudMagicianPrelimsEditorValue.mock.calls[0]?.[0].entries.find(
        (entry) => entry.id === 1,
      );

    expect(savedEntry).toMatchObject({
      id: 1,
      description: "the renamed sketch",
      sortOrder: 5,
    });
  });

  it("refuses a save with no numeric position, before writing anything", async () => {
    mockSession();

    const saveCloudMagicianPrelimsEditorValue = vi.fn(async () => mockFile);

    mockPrelimsServer({ saveCloudMagicianPrelimsEditorValue });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    formData.set("description", "the renamed sketch");
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    const result = (await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
      url: new URL("http://localhost/the-cloud-magician/prelims/edit/1"),
    } as never)) as { status: number; data: { message: string } };

    expect(result.status).toBe(400);
    expect(result.data.message).toMatch(/numeric position/);
    expect(saveCloudMagicianPrelimsEditorValue).not.toHaveBeenCalled();
  });

  it("refuses a save whose draftVersion is stale, before writing anything", async () => {
    mockSession();

    const saveCloudMagicianPrelimsEditorValue = vi.fn(async () => mockFile);

    mockPrelimsServer({ saveCloudMagicianPrelimsEditorValue });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    formData.set("description", "a save from an older page");
    formData.set("sortOrder", "5");
    formData.set("draftVersion", "1");

    const result = (await actions.save({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
      url: new URL("http://localhost/the-cloud-magician/prelims/edit/1"),
    } as never)) as {
      status: number;
      data: { conflict?: boolean; message: string };
    };

    expect(result.status).toBe(409);
    expect(result.data.conflict).toBe(true);
    expect(result.data.message).toMatch(/no longer the draft the store holds/);
    expect(saveCloudMagicianPrelimsEditorValue).not.toHaveBeenCalled();
  });

  it("creates the first prelim and redirects to it", async () => {
    await redirectThrows();
    mockSession();
    mockPrelimsServer({
      createCloudMagicianPrelimEntry: vi.fn(async () => 7),
    });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");

    await expect(
      actions.create({
        cookies: fakeCookies(),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/prelims/edit/7?saved=1",
    });
  });

  it("threads a posted upload through the file the save returned", async () => {
    await redirectThrows();
    mockSession();

    type MarkerFile = { marker: number };
    const saveCloudMagicianPrelimsEditorValue = vi.fn(
      async (): Promise<MarkerFile> => ({ marker: 0 }),
    );
    const replaceCloudMagicianPrelimEntryImage: Mock<
      (
        file: MarkerFile,
        entryId: number,
        image: { name: string },
      ) => Promise<MarkerFile>
    > = vi.fn(async () => ({ marker: 1 }));
    const persistCloudMagicianPrelimUpload = vi.fn(async (raw: File) => ({
      name: raw.name,
      mime: raw.type,
      size: raw.size,
      url: `/uploads/${raw.name}`,
    }));

    mockPrelimsServer({
      saveCloudMagicianPrelimsEditorValue,
      persistCloudMagicianPrelimUpload,
      replaceCloudMagicianPrelimEntryImage,
    });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    formData.set("description", "the renamed sketch");
    formData.set("sortOrder", "5");
    formData.set(
      "imageFile",
      new File(["one"], "one.png", { type: "image/png" }),
    );
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.save({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
        url: new URL("http://localhost/the-cloud-magician/prelims/edit/1"),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/prelims/edit/1?saved=1",
    });

    expect(persistCloudMagicianPrelimUpload).toHaveBeenCalledTimes(1);
    expect(replaceCloudMagicianPrelimEntryImage).toHaveBeenCalledTimes(1);
    expect(replaceCloudMagicianPrelimEntryImage.mock.calls[0]?.[0]).toEqual({
      marker: 0,
    });
    expect(replaceCloudMagicianPrelimEntryImage.mock.calls[0]?.[1]).toBe(1);
    expect(replaceCloudMagicianPrelimEntryImage.mock.calls[0]?.[2].name).toBe(
      "one.png",
    );
  });

  it("deletes the last prelim and redirects to the empty editor", async () => {
    await redirectThrows();
    mockSession();
    // The store still holds the entry being deleted, and the delete returns the file with it gone.
    mockPrelimsServer({
      deleteCloudMagicianPrelimEntry: vi.fn(async () => skeletonFile),
    });

    const { actions } =
      await import("../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server");
    const formData = new FormData();

    formData.set("id", "1");
    // The delete post carries the page's draft stamp, and the guard compares it (ticket 032).
    formData.set("draftVersion", String(DRAFT_TIMESTAMP));

    await expect(
      actions.delete({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
        url: new URL("http://localhost/the-cloud-magician/prelims/edit/1"),
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-cloud-magician/prelims/edit?deleted=1",
    });
  });
});
