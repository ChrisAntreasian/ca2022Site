import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fakeCookies } from "../routes/fakeCookies";

import type { Mock } from "vitest";

/**
 * Ticket 032: `?/delete` never compared the page's `draftVersion` against the draft the store holds. The
 * delete button is a `formaction` on the save form, so it posts the stamp - the action just never read it.
 * These tests pin the fix: every `?/delete` action runs the same guard the save and restore actions on the
 * page already run, refuses a stale delete with the save action's 409 shape, and honours `overwrite=true`.
 *
 * The whole-record keys (landing, layout, terms-of-service) have no `?/delete` action at all on this branch -
 * measured by reading their actions objects and their EditPanes - so the delete guard only exists where a
 * delete exists. The last describe block pins that measured fact from the sources, so the day a whole-record
 * delete is added, this file turns red and forces the guard onto it.
 */

/** The draft the store holds in these tests, and the draft a stale page was built from. */
const STORE_TIMESTAMP = 1_794_524_536_985;
const STALE_DRAFT_VERSION = "1794524536000";
const CURRENT_DRAFT_VERSION = String(STORE_TIMESTAMP);

type SpyBag = {
  readFile: Mock;
  deleteValue: Mock;
  ensureBaseline: Mock;
  saveValue: Mock;
};

const newSpies = (): SpyBag => ({
  readFile: vi.fn(),
  deleteValue: vi.fn(),
  ensureBaseline: vi.fn(),
  saveValue: vi.fn(),
});

const formOf = (fields: Record<string, string>) => {
  const formData = new FormData();

  Object.entries(fields).forEach(([name, value]) => formData.set(name, value));

  return formData;
};

const settled = async (run: () => Promise<unknown>) => {
  try {
    return await run();
  } catch (thrown) {
    return thrown;
  }
};

const asFailure = (result: unknown) =>
  result as { status: number; data: Record<string, unknown> };

const asRedirect = (result: unknown) =>
  result as { status: number; location: string };

const mockSession = () =>
  vi.doMock("#lib/editing/core/session.server", () => ({
    requireEditorAccess: vi.fn(),
    isEditorUnlockedForRequest: vi.fn(() => true),
  }));

/** Everything the delete guard was allowed to ask the store, by role. */
const askedOfStore = (spies: SpyBag) =>
  Object.entries(spies)
    .filter(([, spy]) => spy.mock.calls.length > 0)
    .map(([role]) => role);

// ------------------------------------------------------------------ poems: the entry-list case in full

const POEMS_EDITOR_PATH = "/poems/edit/4/the-carpal-tunnel";

/** A poems draft the store holds, stamped at `STORE_TIMESTAMP`, holding poems 2 and 4. */
const poemsFileWith = (...ids: number[]) => ({
  name: "poems",
  timestamp: STORE_TIMESTAMP,
  data: {
    data: ids.map((id, index) => ({
      id,
      attributes: {
        title: `Poem ${id}`,
        body: "a body this page holds",
        position: (index + 1) * 10,
      },
    })),
  },
});

const mockPoemsServer = (spies: SpyBag, file: unknown) => {
  spies.readFile.mockResolvedValue(file);

  vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
    deletePoemEditorValue: spies.deleteValue,
    ensurePoemsBaselineSnapshot: spies.ensureBaseline,
    listPoemEditorHistoryVersions: vi.fn(async () => []),
    readPoemEditorSnapshotEntries: vi.fn(async () => []),
    readPoemsFile: spies.readFile,
    releasePoemsFile: vi.fn(async () => file),
    restorePoemEditorEntryFromSnapshot: vi.fn(),
    savePoemEditorValue: spies.saveValue,
  }));
};

type PageServer = {
  actions: Record<string, (input: never) => Promise<unknown>>;
};

const runPoemsDelete = async (
  page: PageServer,
  fields: Record<string, string>,
  search = "",
) =>
  settled(() =>
    page.actions.delete({
      cookies: fakeCookies(),
      request: { formData: async () => formOf(fields) },
      url: new URL(`http://localhost${POEMS_EDITOR_PATH}${search}`),
    } as never),
  );

describe("the poems editor's ?/delete runs the draft guard before it writes", () => {
  let spies: SpyBag;
  let page: PageServer;

  const load = async (file: unknown) => {
    vi.resetModules();
    spies = newSpies();
    mockSession();
    mockPoemsServer(spies, file);
    page =
      (await import("../../src/routes/poems/edit/[...pid]/+page.server")) as unknown as PageServer;
  };

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("refuses a delete from a page built from a draft the store no longer holds", async () => {
    await load(poemsFileWith(4, 2));

    const failure = asFailure(
      await runPoemsDelete(page, {
        id: "4",
        draftVersion: STALE_DRAFT_VERSION,
      }),
    );

    expect(failure.status).toBe(409);
    expect(failure.data).toMatchObject({
      action: "delete",
      conflict: true,
    });
    expect(failure.data.message).toContain(
      "no longer the draft the store holds",
    );
    expect(failure.data.message).toContain("Nothing was deleted");
    // A refusal is the whole of what it costs: the draft was read for the comparison, and nothing else was
    // asked - no baseline was filed, nothing was written, the delete seam was never called.
    expect(spies.deleteValue).not.toHaveBeenCalled();
    expect(spies.ensureBaseline).not.toHaveBeenCalled();
    expect(spies.saveValue).not.toHaveBeenCalled();
    expect(askedOfStore(spies)).toEqual(["readFile"]);
  });

  it("refuses a delete that names no draft at all, because a form that did not name its draft saw none", async () => {
    await load(poemsFileWith(4, 2));

    const failure = asFailure(await runPoemsDelete(page, { id: "4" }));

    expect(failure.status).toBe(409);
    expect(failure.data.conflict).toBe(true);
    expect(spies.deleteValue).not.toHaveBeenCalled();
    expect(askedOfStore(spies)).toEqual(["readFile"]);
  });

  it("deletes when the draft the form names is the draft the store holds", async () => {
    await load(poemsFileWith(4, 2));
    spies.deleteValue.mockResolvedValue(poemsFileWith(2));

    const redirect = asRedirect(
      await runPoemsDelete(page, {
        id: "4",
        draftVersion: CURRENT_DRAFT_VERSION,
      }),
    );

    expect(redirect.status).toBe(303);
    expect(redirect.location).toContain("?deleted=1");
    expect(spies.deleteValue).toHaveBeenCalledTimes(1);
    expect(spies.deleteValue.mock.calls[0]?.[0]).toBe(4);
  });

  it("deletes over a moved draft on purpose when the form posts the opt-in", async () => {
    await load(poemsFileWith(4, 2));
    spies.deleteValue.mockResolvedValue(poemsFileWith(2));

    const redirect = asRedirect(
      await runPoemsDelete(page, {
        id: "4",
        draftVersion: STALE_DRAFT_VERSION,
        overwrite: "true",
      }),
    );

    expect(redirect.status).toBe(303);
    expect(spies.deleteValue).toHaveBeenCalledTimes(1);
  });

  it("refuses a delete whose overwrite came only from the address, not the form", async () => {
    await load(poemsFileWith(4, 2));

    const failure = asFailure(
      await runPoemsDelete(
        page,
        { id: "4", draftVersion: STALE_DRAFT_VERSION },
        "?overwrite=true",
      ),
    );

    expect(failure.status).toBe(409);
    expect(spies.deleteValue).not.toHaveBeenCalled();
    expect(askedOfStore(spies)).toEqual(["readFile"]);
  });
});

// ------------------------------------------------------------------ lego-mocs: the guard on a second key

const LEGO_EDITOR_PATH = "/lego-mocs/edit/4";

const LEGO_FILE = {
  name: "lego-mocs",
  timestamp: STORE_TIMESTAMP,
  data: {
    data: [
      {
        id: 4,
        attributes: { title: "The Fourth Build", order: 2, images: [] },
      },
      {
        id: 2,
        attributes: { title: "The Second Build", order: 1, images: [] },
      },
    ],
  },
};

const mockLegoMocsServer = (spies: SpyBag) => {
  vi.doMock("#lib/editing/resources/lego-mocs/lego-mocs.server", () => ({
    createLegoMocEntry: vi.fn(),
    deleteLegoMocEntry: spies.deleteValue,
    ensureLegoMocsBaselineSnapshot: spies.ensureBaseline,
    fillLegoMocEntryImageSlot: vi.fn(),
    listLegoMocsEditorHistoryVersions: vi.fn(async () => []),
    persistLegoMocUpload: vi.fn(),
    readLegoMocsDraftFile: vi.fn(async () => LEGO_FILE),
    readLegoMocsEditorSnapshotEntries: vi.fn(async () => []),
    readLegoMocsFile: spies.readFile,
    restoreLegoMocsEditorEntryFromSnapshot: vi.fn(),
    saveLegoMocsEditorValue: spies.saveValue,
  }));
};

describe("the lego-mocs editor's ?/delete runs the draft guard too", () => {
  let spies: SpyBag;
  let page: PageServer;

  const load = async () => {
    vi.resetModules();
    spies = newSpies();
    spies.readFile.mockResolvedValue(LEGO_FILE);
    mockSession();
    mockLegoMocsServer(spies);
    page =
      (await import("../../src/routes/lego-mocs/edit/[...id]/+page.server")) as unknown as PageServer;
  };

  const runDelete = async (fields: Record<string, string>, search = "") =>
    settled(() =>
      page.actions.delete({
        cookies: fakeCookies(),
        request: { formData: async () => formOf(fields) },
        url: new URL(`http://localhost${LEGO_EDITOR_PATH}${search}`),
      } as never),
    );

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("refuses a stale delete and writes nothing", async () => {
    await load();

    const failure = asFailure(
      await runDelete({ id: "4", draftVersion: STALE_DRAFT_VERSION }),
    );

    expect(failure.status).toBe(409);
    expect(failure.data).toMatchObject({ action: "delete", conflict: true });
    expect(spies.deleteValue).not.toHaveBeenCalled();
    expect(spies.ensureBaseline).not.toHaveBeenCalled();
  });

  it("deletes a fresh one, and a stale one only with the opt-in", async () => {
    await load();
    spies.deleteValue.mockResolvedValue({
      ...LEGO_FILE,
      data: { data: [] },
    });

    const fresh = asRedirect(
      await runDelete({ id: "4", draftVersion: CURRENT_DRAFT_VERSION }),
    );

    expect(fresh.status).toBe(303);
    expect(fresh.location).toContain("?deleted=1");

    await load();
    spies.deleteValue.mockResolvedValue({
      ...LEGO_FILE,
      data: { data: [] },
    });

    const overwritten = asRedirect(
      await runDelete({
        id: "4",
        draftVersion: STALE_DRAFT_VERSION,
        overwrite: "true",
      }),
    );

    expect(overwritten.status).toBe(303);
    expect(spies.deleteValue).toHaveBeenCalledTimes(1);
  });
});

// ------------------------------------------------- the whole-record keys, measured from the sources

const WHOLE_RECORD_SOURCES = [
  "src/routes/landing/edit/[...sid]/+page.server.ts",
  "src/routes/layout/edit/+page.server.ts",
  "src/routes/terms-of-service/edit/+page.server.ts",
];

const WHOLE_RECORD_PANES = [
  "src/routes/landing/edit/_components/EditPane.svelte",
  "src/routes/layout/edit/_components/EditPane.svelte",
  "src/routes/terms-of-service/edit/_components/EditPane.svelte",
];

const repoFile = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

describe("the whole-record editors have no ?/delete to guard", () => {
  it("offers no delete action and no delete control on any whole-record screen", () => {
    WHOLE_RECORD_SOURCES.forEach((path) => {
      expect(repoFile(path), path).not.toContain("delete:");
    });

    WHOLE_RECORD_PANES.forEach((path) => {
      expect(repoFile(path), path).not.toContain("?/delete");
    });
  });
});
