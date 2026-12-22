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
      load: (input: never) => Promise<Record<string, unknown>>;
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
    expect(redirect.location).toBe(
      `${POEMS_EDITOR_PATH}?released=${STORE_TIMESTAMP}`,
    );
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

describe("every editor route has a ?/release action", () => {
  it("offers a release action on every editor route, poems included", () => {
    EDITOR_SOURCES.forEach((path) => {
      expect(repoFile(path), path).toContain("release:");
    });
  });
});

describe("a successful release lands back on the editor it was released from", () => {
  it("redirects to the editor page the release form was posted from", async () => {
    const { spies, page } = await loadPage();
    spies.releaseFile.mockResolvedValue(STORE_TIMESTAMP);

    const redirect = asRedirect(
      await runRelease(page, { draftVersion: CURRENT_DRAFT_VERSION }),
    );

    expect(redirect.status).toBe(303);
    expect(redirect.location).toBe(
      `${POEMS_EDITOR_PATH}?released=${STORE_TIMESTAMP}`,
    );
    expect(redirect.location.startsWith("/poems?")).toBe(false);
  });

  it("renders the released confirmation when the editor loads that URL", async () => {
    const { page } = await loadPage();

    const data = await page.load({
      cookies: fakeCookies(),
      params: { pid: "4" },
      url: new URL(
        `http://localhost${POEMS_EDITOR_PATH}?released=${STORE_TIMESTAMP}`,
      ),
    } as never);

    expect(data.savedTitle).toBe("Poems released");
    expect(data.savedMessage).toBe(
      `The working draft was published to live (version ${STORE_TIMESTAMP}).`,
    );
    expect(data.releaseAvailable).toBe(true);
  });

  it("renders no status at all for the URL without the param", async () => {
    const { page } = await loadPage();

    const data = await page.load({
      cookies: fakeCookies(),
      params: { pid: "4" },
      url: new URL(`http://localhost${POEMS_EDITOR_PATH}`),
    } as never);

    expect(data.savedTitle).toBeNull();
    expect(data.savedMessage).toBeNull();
  });
});

const EDITOR_PAGE_SOURCES = [
  "src/routes/poems/edit/[...pid]/+page.svelte",
  "src/routes/web-experience/edit/[...wid]/+page.svelte",
  "src/routes/the-quintuplapus/edit/[...aid]/+page.svelte",
  "src/routes/the-souljuicer/edit/[...aid]/+page.svelte",
  "src/routes/landing/edit/[...sid]/+page.svelte",
  "src/routes/layout/edit/+page.svelte",
  "src/routes/terms-of-service/edit/+page.svelte",
  "src/routes/lego-mocs/edit/[...id]/+page.svelte",
  "src/routes/the-cloud-magician/edit/[...id]/+page.svelte",
  "src/routes/the-cloud-magician/prelims/edit/[...id]/+page.svelte",
];

const EDITOR_PANE_SOURCES = [
  "src/routes/poems/edit/_components/EditPane.svelte",
  "src/routes/web-experience/edit/_components/EditPane.svelte",
  "src/routes/the-quintuplapus/edit/_components/EditPane.svelte",
  "src/routes/the-souljuicer/edit/_components/EditPane.svelte",
  "src/routes/landing/edit/_components/EditPane.svelte",
  "src/routes/layout/edit/_components/EditPane.svelte",
  "src/routes/terms-of-service/edit/_components/EditPane.svelte",
  "src/routes/lego-mocs/edit/_components/EditPane.svelte",
  "src/routes/the-cloud-magician/edit/_components/EditPane.svelte",
  "src/routes/the-cloud-magician/prelims/edit/_components/EditPane.svelte",
];

describe("each form shows the conflict affordance only for the refusal its own action caused", () => {
  it("derives a save conflict that excludes the release refusal, and a release conflict that keeps it", () => {
    EDITOR_PAGE_SOURCES.forEach((path) => {
      const source = repoFile(path);

      expect(source, path).toContain(
        'const saveConflict = $derived(draftConflict && form?.action !== "release");',
      );
      expect(source, path).toContain(
        'const releaseConflict = $derived(draftConflict && form?.action === "release");',
      );
      expect(source, path).toContain("{saveConflict}");
      expect(source, path).toContain("{releaseConflict}");
      expect(source, path).not.toMatch(/\n\s*\{draftConflict\}/);
    });
  });

  it("keys the save form's guard off the save conflict and the release form's off the release conflict", () => {
    EDITOR_PANE_SOURCES.forEach((path) => {
      const source = repoFile(path);
      const saveAt = source.indexOf("?/save");
      const nextFormAt = source.indexOf("<form", saveAt + 1);
      const saveForm = source.slice(
        saveAt,
        nextFormAt === -1 ? source.indexOf("</form>", saveAt) : nextFormAt,
      );

      expect(saveForm, path).toContain(
        "<DraftGuard {draftVersion} draftConflict={saveConflict} />",
      );
      expect(saveForm, path).not.toContain("releaseConflict");
    });
  });
});

describe("the shared release form owns the release form's guard wiring", () => {
  it("keys its guard off the release conflict and never the save conflict", () => {
    const source = repoFile("src/lib/editing/core/ReleaseForm.svelte");

    expect(source).toContain('method="POST" action="?/release"');
    expect(source).toContain("draftConflict={releaseConflict}");
    expect(source).not.toContain("{saveConflict}");
  });

  it("is the release affordance each pane's gate wraps, and the pane holds no ?/release of its own", () => {
    EDITOR_PANE_SOURCES.forEach((path) => {
      const source = repoFile(path);
      const gateAt = source.indexOf("{#if showReleaseButton}");
      const gateEnd = source.indexOf("{/if}", gateAt);

      expect(gateAt, path).toBeGreaterThan(-1);
      expect(gateEnd, path).toBeGreaterThan(gateAt);
      expect(source.slice(gateAt, gateEnd), path).toContain("<ReleaseForm");
      expect(source, path).not.toContain("?/release");
    });
  });
});
