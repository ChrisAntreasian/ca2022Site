import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fakeCookies } from "../routes/fakeCookies";

import type { Mock } from "vitest";

const STORE_TIMESTAMP = 1_794_524_536_985;
const STALE_DRAFT_VERSION = "1794524536000";
const CURRENT_DRAFT_VERSION = String(STORE_TIMESTAMP);

type SpyBag = {
  readFile: Mock;
  releaseFile: Mock;
};

const newSpies = (): SpyBag => ({
  readFile: vi.fn(),
  releaseFile: vi.fn(),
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

const askedOfStore = (spies: SpyBag) =>
  Object.entries(spies)
    .filter(([, spy]) => spy.mock.calls.length > 0)
    .map(([role]) => role);

const POEMS_EDITOR_PATH = "/poems/edit/4/the-carpal-tunnel";

const poemsFile = () => ({
  name: "poems",
  timestamp: STORE_TIMESTAMP,
  data: {
    data: [
      {
        id: 4,
        attributes: {
          title: "The Carpal Tunnel",
          body: "a body this page holds",
          position: 10,
        },
      },
    ],
  },
});

const loadPage = async ({ releasable = true } = {}) => {
  vi.resetModules();

  const spies = newSpies();
  spies.readFile.mockResolvedValue(poemsFile());

  vi.doMock("#lib/editing/core/session.server", () => ({
    requireEditorAccess: vi.fn(),
    isEditorUnlockedForRequest: vi.fn(() => true),
  }));

  vi.doMock("#lib/content.server", () => ({
    isReleasable: vi.fn(() => releasable),
  }));

  vi.doMock("#lib/editing/resources/poems/poems.server", () => ({
    deletePoemEditorValue: vi.fn(),
    ensurePoemsBaselineSnapshot: vi.fn(),
    listPoemEditorHistoryVersions: vi.fn(async () => []),
    readPoemEditorSnapshotEntries: vi.fn(async () => []),
    readPoemsFile: spies.readFile,
    releasePoemsFile: spies.releaseFile,
    restorePoemEditorEntryFromSnapshot: vi.fn(),
    savePoemEditorValue: vi.fn(),
  }));

  const page =
    (await import("../../src/routes/poems/edit/[...pid]/+page.server")) as unknown as {
      actions: Record<string, (input: never) => Promise<unknown>>;
    };

  return { spies, page };
};

const runRelease = (
  page: { actions: Record<string, (input: never) => Promise<unknown>> },
  fields: Record<string, string>,
) =>
  settled(() =>
    page.actions.release({
      cookies: fakeCookies(),
      request: { formData: async () => formOf(fields) },
      url: new URL(`http://localhost${POEMS_EDITOR_PATH}`),
    } as never),
  );

describe("the poems editor's ?/release runs the draft guard before it writes", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("refuses a release from a page built from a draft the store no longer holds, and writes no live tier", async () => {
    const { spies, page } = await loadPage();

    const failure = asFailure(
      await runRelease(page, { draftVersion: STALE_DRAFT_VERSION }),
    );

    expect(failure.status).toBe(409);
    expect(failure.data).toMatchObject({
      action: "release",
      conflict: true,
    });
    expect(failure.data.message).toContain(
      "no longer the draft the store holds",
    );
    expect(failure.data.message).toContain("Nothing was released");
    expect(spies.releaseFile).not.toHaveBeenCalled();
    expect(askedOfStore(spies)).toEqual(["readFile"]);
  });

  it("refuses a release that names no draft at all, because a form that did not name its draft saw none", async () => {
    const { spies, page } = await loadPage();

    const failure = asFailure(await runRelease(page, {}));

    expect(failure.status).toBe(409);
    expect(failure.data.conflict).toBe(true);
    expect(spies.releaseFile).not.toHaveBeenCalled();
    expect(askedOfStore(spies)).toEqual(["readFile"]);
  });

  it("releases when the draft the form names is the draft the store holds", async () => {
    const { spies, page } = await loadPage();
    spies.releaseFile.mockResolvedValue(STORE_TIMESTAMP);

    const redirect = asRedirect(
      await runRelease(page, { draftVersion: CURRENT_DRAFT_VERSION }),
    );

    expect(redirect.status).toBe(303);
    expect(redirect.location).toContain(`?released=${STORE_TIMESTAMP}`);
    expect(spies.releaseFile).toHaveBeenCalledTimes(1);
  });

  it("releases over a moved draft on purpose when the form posts the opt-in", async () => {
    const { spies, page } = await loadPage();
    spies.releaseFile.mockResolvedValue(STORE_TIMESTAMP);

    const redirect = asRedirect(
      await runRelease(page, {
        draftVersion: STALE_DRAFT_VERSION,
        overwrite: "true",
      }),
    );

    expect(redirect.status).toBe(303);
    expect(spies.releaseFile).toHaveBeenCalledTimes(1);
  });

  it("answers the not-releasable 400 before the guard, unchanged", async () => {
    const { spies, page } = await loadPage({ releasable: false });

    const failure = asFailure(
      await runRelease(page, { draftVersion: STALE_DRAFT_VERSION }),
    );

    expect(failure.status).toBe(400);
    expect(failure.data).toMatchObject({ action: "release" });
    expect(spies.releaseFile).not.toHaveBeenCalled();
    expect(spies.readFile).not.toHaveBeenCalled();
  });
});

const EDITOR_SOURCES = [
  "src/routes/poems/edit/[...pid]/+page.server.ts",
  "src/routes/web-experience/edit/[...wid]/+page.server.ts",
  "src/routes/the-quintuplapus/edit/[...aid]/+page.server.ts",
  "src/routes/the-souljuicer/edit/[...aid]/+page.server.ts",
  "src/routes/landing/edit/[...sid]/+page.server.ts",
  "src/routes/layout/edit/+page.server.ts",
  "src/routes/terms-of-service/edit/+page.server.ts",
  "src/routes/lego-mocs/edit/[...id]/+page.server.ts",
  "src/routes/the-cloud-magician/edit/[...id]/+page.server.ts",
  "src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server.ts",
];

const repoFile = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

describe("poems is the only editor with a ?/release action", () => {
  it("offers no release action on any other editor route", () => {
    EDITOR_SOURCES.filter((path) => path.includes("poems/edit")).forEach(
      (path) => {
        expect(repoFile(path), path).toContain("release:");
      },
    );

    EDITOR_SOURCES.filter((path) => !path.includes("poems/edit")).forEach(
      (path) => {
        expect(repoFile(path), path).not.toContain("release:");
      },
    );
  });
});
