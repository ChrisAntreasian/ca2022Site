import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./fakeCookies";

const mockEntries = [
  {
    id: 3,
    title: "Panel Three",
    description: "Third",
    createdDate: "2024-03-01",
    medium: "ink",
    sortOrder: 30,
    imageUrl: null,
  },
  {
    id: 5,
    title: "Panel Five",
    description: "Fifth",
    createdDate: "2024-05-01",
    medium: "watercolor",
    sortOrder: 10,
    imageUrl: null,
  },
];

const mockFile = {
  name: "the-quintuplapus",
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

describe("Quintuplapus edit page server delete", () => {
  beforeEach(() => {
    vi.resetModules();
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

    const deleteQuintuplapusEntry = vi.fn(async () => mockFile);
    const toQuintuplapusEditorValue = vi
      .fn()
      .mockReturnValueOnce({ categoryTitle: "Cat", entries: mockEntries })
      .mockReturnValueOnce({ categoryTitle: "Cat", entries: [mockEntries[0]] });

    vi.doMock("#lib/editing/resources/quintuplapus/quintuplapus", () => ({
      toQuintuplapusEditorValue,
    }));

    vi.doMock(
      "#lib/editing/resources/quintuplapus/quintuplapus.server",
      () => ({
        deleteQuintuplapusEntry,
        ensureQuintuplapusBaselineSnapshot: vi.fn(),
        persistQuintuplapusUpload: vi.fn(),
        readQuintuplapusFile: vi.fn(async () => mockFile),
        replaceQuintuplapusEntryImage: vi.fn(),
        saveQuintuplapusEditorValue: vi.fn(async () => mockFile),
      }),
    );

    const { actions } =
      await import("../../src/routes/the-quintuplapus/edit/[...aid]/+page.server");
    const formData = new FormData();
    formData.set("id", "5");
    // The delete post carries the page's draft stamp, and the guard compares it (ticket 032).
    formData.set("draftVersion", "1");

    await expect(
      actions.delete({
        cookies: fakeCookies(),
        request: { formData: async () => formData },
      } as never),
    ).rejects.toMatchObject({
      status: 303,
      location: "/the-quintuplapus/edit/3/panel-three?deleted=1",
    });

    expect(deleteQuintuplapusEntry).toHaveBeenCalledWith(
      5,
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

    vi.doMock("#lib/editing/resources/quintuplapus/quintuplapus", () => ({
      toQuintuplapusEditorValue: vi.fn(() => ({
        categoryTitle: "Cat",
        entries: [mockEntries[0]],
      })),
    }));

    vi.doMock(
      "#lib/editing/resources/quintuplapus/quintuplapus.server",
      () => ({
        deleteQuintuplapusEntry: vi.fn(),
        ensureQuintuplapusBaselineSnapshot: vi.fn(),
        persistQuintuplapusUpload: vi.fn(),
        readQuintuplapusFile: vi.fn(async () => mockFile),
        replaceQuintuplapusEntryImage: vi.fn(),
        saveQuintuplapusEditorValue: vi.fn(async () => mockFile),
      }),
    );

    const { actions } =
      await import("../../src/routes/the-quintuplapus/edit/[...aid]/+page.server");
    const formData = new FormData();
    formData.set("id", "3");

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
