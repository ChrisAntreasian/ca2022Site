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

type Case = {
  slug: string;
  contentKey: string;
  editorPath: string;
  module: string;
  resource: string;
  read: string;
  release: string;
  releasedTitle: string;
  extraMocks: () => Record<string, unknown>;
};

const CASES: Case[] = [
  {
    slug: "web experience",
    contentKey: "web-experience",
    editorPath: "/web-experience/edit/1/bondlink",
    module: "../../src/routes/web-experience/edit/[...wid]/+page.server",
    resource: "#lib/editing/resources/web-experience/web-experience.server",
    read: "readWebExperienceFile",
    release: "releaseWebExperienceFile",
    releasedTitle: "Web experience released",
    extraMocks: () => ({
      deleteWebExperienceEntry: vi.fn(),
      deleteWebExperienceMedia: vi.fn(),
      ensureWebExperienceBaselineSnapshot: vi.fn(),
      listWebExperienceEditorHistoryVersions: vi.fn(async () => []),
      persistWebExperienceUpload: vi.fn(),
      readWebExperienceEditorSnapshotEntries: vi.fn(async () => []),
      restoreWebExperienceEditorEntryFromSnapshot: vi.fn(),
      saveWebExperienceEditorValue: vi.fn(),
      writeWebExperienceFile: vi.fn(),
    }),
  },
  {
    slug: "quintuplapus",
    contentKey: "the-quintuplapus",
    editorPath: "/the-quintuplapus/edit/1/a-quintet",
    module: "../../src/routes/the-quintuplapus/edit/[...aid]/+page.server",
    resource: "#lib/editing/resources/quintuplapus/quintuplapus.server",
    read: "readQuintuplapusFile",
    release: "releaseQuintuplapusFile",
    releasedTitle: "Quintuplapus released",
    extraMocks: () => ({
      deleteQuintuplapusEntry: vi.fn(),
      ensureQuintuplapusBaselineSnapshot: vi.fn(),
      listQuintuplapusEditorHistoryVersions: vi.fn(async () => []),
      persistQuintuplapusUpload: vi.fn(),
      readQuintuplapusEditorSnapshotEntries: vi.fn(async () => []),
      replaceQuintuplapusEntryImage: vi.fn(),
      restoreQuintuplapusEditorEntryFromSnapshot: vi.fn(),
      saveQuintuplapusEditorValue: vi.fn(),
    }),
  },
  {
    slug: "souljuicer",
    contentKey: "the-souljuicer",
    editorPath: "/the-souljuicer/edit/1/a-song",
    module: "../../src/routes/the-souljuicer/edit/[...aid]/+page.server",
    resource: "#lib/editing/resources/souljuicer/souljuicer.server",
    read: "readSouljuicerFile",
    release: "releaseSouljuicerFile",
    releasedTitle: "Souljuicer released",
    extraMocks: () => ({
      deleteSouljuicerEntry: vi.fn(),
      ensureSouljuicerBaselineSnapshot: vi.fn(),
      listSouljuicerEditorHistoryVersions: vi.fn(async () => []),
      persistSouljuicerUpload: vi.fn(),
      readSouljuicerEditorSnapshotEntries: vi.fn(async () => []),
      replaceSouljuicerEntryImage: vi.fn(),
      restoreSouljuicerEditorEntryFromSnapshot: vi.fn(),
      saveSouljuicerEditorValue: vi.fn(),
    }),
  },
  {
    slug: "landing",
    contentKey: "landing",
    editorPath: "/landing/edit/1",
    module: "../../src/routes/landing/edit/[...sid]/+page.server",
    resource: "#lib/editing/resources/landing/landing.server",
    read: "readLandingFile",
    release: "releaseLandingFile",
    releasedTitle: "Home page released",
    extraMocks: () => ({
      ensureLandingBaselineSnapshot: vi.fn(),
      LandingSectionNotFoundError: class LandingSectionNotFoundError2 extends Error {},
      listLandingEditorHistoryVersions: vi.fn(async () => []),
      readLandingEditorSnapshotRecord: vi.fn(async () => []),
      restoreLandingRecordFromSnapshot: vi.fn(),
      saveLandingSectionEditorValue: vi.fn(),
    }),
  },
  {
    slug: "layout",
    contentKey: "layout",
    editorPath: "/layout/edit",
    module: "../../src/routes/layout/edit/+page.server",
    resource: "#lib/editing/resources/layout/layout.server",
    read: "readLayoutFile",
    release: "releaseLayoutFile",
    releasedTitle: "Site layout released",
    extraMocks: () => ({
      ensureLayoutBaselineSnapshot: vi.fn(),
      listLayoutEditorHistoryVersions: vi.fn(async () => []),
      readLayoutEditorSnapshotRecord: vi.fn(async () => []),
      restoreLayoutRecordFromSnapshot: vi.fn(),
      saveLayoutEditorValue: vi.fn(),
    }),
  },
  {
    slug: "terms of service",
    contentKey: "terms-of-service",
    editorPath: "/terms-of-service/edit",
    module: "../../src/routes/terms-of-service/edit/+page.server",
    resource: "#lib/editing/resources/terms-of-service/terms-of-service.server",
    read: "readTermsOfServiceFile",
    release: "releaseTermsOfServiceFile",
    releasedTitle: "Terms of service released",
    extraMocks: () => ({
      ensureTermsOfServiceBaselineSnapshot: vi.fn(),
      listTermsOfServiceEditorHistoryVersions: vi.fn(async () => []),
      readTermsOfServiceEditorSnapshotRecord: vi.fn(async () => []),
      restoreTermsOfServiceRecordFromSnapshot: vi.fn(),
      saveTermsOfServiceEditorValue: vi.fn(),
    }),
  },
  {
    slug: "lego mocs",
    contentKey: "lego-mocs",
    editorPath: "/lego-mocs/edit/1/a-moc",
    module: "../../src/routes/lego-mocs/edit/[...id]/+page.server",
    resource: "#lib/editing/resources/lego-mocs/lego-mocs.server",
    read: "readLegoMocsFile",
    release: "releaseLegoMocsFile",
    releasedTitle: "Lego Mocs released",
    extraMocks: () => ({
      createLegoMocEntry: vi.fn(),
      deleteLegoMocEntry: vi.fn(),
      ensureLegoMocsBaselineSnapshot: vi.fn(),
      fillLegoMocEntryImageSlot: vi.fn(),
      listLegoMocsEditorHistoryVersions: vi.fn(async () => []),
      persistLegoMocUpload: vi.fn(),
      readLegoMocsDraftFile: vi.fn(),
      readLegoMocsEditorSnapshotEntries: vi.fn(async () => []),
      restoreLegoMocsEditorEntryFromSnapshot: vi.fn(),
      saveLegoMocsEditorValue: vi.fn(),
    }),
  },
  {
    slug: "cloud magician",
    contentKey: "the-cloud-magician",
    editorPath: "/the-cloud-magician/edit/1/a-post",
    module: "../../src/routes/the-cloud-magician/edit/[...id]/+page.server",
    resource: "#lib/editing/resources/cloud-magician/cloud-magician.server",
    read: "readCloudMagicianFile",
    release: "releaseCloudMagicianFile",
    releasedTitle: "Cloud Magician posts released",
    extraMocks: () => ({
      createCloudMagicianEntry: vi.fn(),
      deleteCloudMagicianEntry: vi.fn(),
      ensureCloudMagicianBaselineSnapshot: vi.fn(),
      fillCloudMagicianEntryImageSlot: vi.fn(),
      listCloudMagicianEditorHistoryVersions: vi.fn(async () => []),
      persistCloudMagicianUpload: vi.fn(),
      readCloudMagicianDraftFile: vi.fn(),
      readCloudMagicianEditorSnapshotEntries: vi.fn(async () => []),
      restoreCloudMagicianEditorEntryFromSnapshot: vi.fn(),
      saveCloudMagicianEditorValue: vi.fn(),
    }),
  },
  {
    slug: "cloud magician prelims",
    contentKey: "cloud-magician-prelims",
    editorPath: "/the-cloud-magician/prelims/edit/1/a-prelim",
    module:
      "../../src/routes/the-cloud-magician/prelims/edit/[...id]/+page.server",
    resource:
      "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims.server",
    read: "readCloudMagicianPrelimsFile",
    release: "releaseCloudMagicianPrelimsFile",
    releasedTitle: "Prelims released",
    extraMocks: () => ({
      createCloudMagicianPrelimEntry: vi.fn(),
      deleteCloudMagicianPrelimEntry: vi.fn(),
      ensureCloudMagicianPrelimsBaselineSnapshot: vi.fn(),
      listCloudMagicianPrelimsEditorHistoryVersions: vi.fn(async () => []),
      persistCloudMagicianPrelimUpload: vi.fn(),
      readCloudMagicianPrelimsDraftFile: vi.fn(),
      readCloudMagicianPrelimsEditorSnapshotEntries: vi.fn(async () => []),
      replaceCloudMagicianPrelimEntryImage: vi.fn(),
      restoreCloudMagicianPrelimsEditorEntryFromSnapshot: vi.fn(),
      saveCloudMagicianPrelimsEditorValue: vi.fn(),
    }),
  },
];

const loadPage = async (
  testCase: Case,
  { releasable = true } = {},
): Promise<{ spies: SpyBag; page: LoadedPage }> => {
  vi.resetModules();

  const spies = newSpies();
  spies.readFile.mockResolvedValue({
    name: testCase.contentKey,
    timestamp: STORE_TIMESTAMP,
    data: {},
  });

  vi.doMock("#lib/editing/core/session.server", () => ({
    requireEditorAccess: vi.fn(),
    isEditorUnlockedForRequest: vi.fn(() => true),
  }));

  vi.doMock("#lib/content.server", () => ({
    isReleasable: vi.fn(() => releasable),
  }));

  vi.doMock(testCase.resource, () => ({
    [testCase.read]: spies.readFile,
    [testCase.release]: spies.releaseFile,
    ...testCase.extraMocks(),
  }));

  const page = (await import(testCase.module)) as unknown as LoadedPage;

  return { spies, page };
};

type LoadedPage = {
  actions: Record<string, (input: never) => Promise<unknown>>;
};

const runRelease = (
  page: LoadedPage,
  testCase: Case,
  fields: Record<string, string>,
) =>
  settled(() =>
    page.actions.release({
      cookies: fakeCookies(),
      request: { formData: async () => formOf(fields) },
      url: new URL(`http://localhost${testCase.editorPath}`),
    } as never),
  );

for (const testCase of CASES) {
  describe(`the ${testCase.slug} editor's ?/release runs the draft guard before it writes`, () => {
    beforeEach(() => {
      vi.resetModules();
    });

    afterEach(() => {
      vi.resetModules();
    });

    it("refuses a release from a page built from a draft the store no longer holds, and writes no live tier", async () => {
      const { spies, page } = await loadPage(testCase);

      const failure = asFailure(
        await runRelease(page, testCase, { draftVersion: STALE_DRAFT_VERSION }),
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

    it("refuses a release that names no draft at all", async () => {
      const { spies, page } = await loadPage(testCase);

      const failure = asFailure(await runRelease(page, testCase, {}));

      expect(failure.status).toBe(409);
      expect(failure.data.conflict).toBe(true);
      expect(spies.releaseFile).not.toHaveBeenCalled();
      expect(askedOfStore(spies)).toEqual(["readFile"]);
    });

    it("releases when the draft the form names is the draft the store holds", async () => {
      const { spies, page } = await loadPage(testCase);
      spies.releaseFile.mockResolvedValue(STORE_TIMESTAMP);

      const redirect = asRedirect(
        await runRelease(page, testCase, {
          draftVersion: CURRENT_DRAFT_VERSION,
        }),
      );

      expect(redirect.status).toBe(303);
      expect(redirect.location).toBe(
        `${testCase.editorPath}?released=${STORE_TIMESTAMP}`,
      );
      expect(spies.releaseFile).toHaveBeenCalledTimes(1);
    });

    it("releases over a moved draft on purpose when the form posts the opt-in", async () => {
      const { spies, page } = await loadPage(testCase);
      spies.releaseFile.mockResolvedValue(STORE_TIMESTAMP);

      const redirect = asRedirect(
        await runRelease(page, testCase, {
          draftVersion: STALE_DRAFT_VERSION,
          overwrite: "true",
        }),
      );

      expect(redirect.status).toBe(303);
      expect(spies.releaseFile).toHaveBeenCalledTimes(1);
    });

    it("answers the not-releasable 400 before the guard", async () => {
      const { spies, page } = await loadPage(testCase, { releasable: false });

      const failure = asFailure(
        await runRelease(page, testCase, { draftVersion: STALE_DRAFT_VERSION }),
      );

      expect(failure.status).toBe(400);
      expect(failure.data).toMatchObject({ action: "release" });
      expect(spies.releaseFile).not.toHaveBeenCalled();
      expect(spies.readFile).not.toHaveBeenCalled();
    });
  });
}

const repoFile = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

describe("every wired route computes release availability and carries a released banner", () => {
  it("gates load on isReleasable for its own key, and names its released banner", () => {
    CASES.forEach((testCase) => {
      const source = repoFile(
        `${testCase.module.replace(/^\.\.\/\.\.\//, "")}.ts`,
      );

      expect(source, testCase.slug).toContain(
        `releaseAvailable: isReleasable("${testCase.contentKey}")`,
      );
      expect(source, testCase.slug).toContain(
        `title: "${testCase.releasedTitle}"`,
      );

      const collapsed = source.replace(/\s+/g, " ");

      expect(
        new RegExp(
          `release: createReleaseAction\\( "${testCase.contentKey}", \\(\\) => ${testCase.read}\\(\\), \\(\\) => ${testCase.release}\\(\\)`,
        ).test(collapsed),
        testCase.slug,
      ).toBe(true);
    });
  });
});

describe("the shared release action factory carries the whole release sequence", () => {
  it("redirects to the released param on the editor the release was posted from", () => {
    const source = repoFile("src/lib/editing/core/releaseAction.server.ts");

    expect(source).toContain("?released=${timestamp}");
  });

  it("runs access, releasable, guard, release and redirect in that order", () => {
    const source = repoFile("src/lib/editing/core/releaseAction.server.ts");

    const accessAt = source.indexOf("requireEditorAccess(cookies)");
    const releasableAt = source.indexOf("isReleasable(key)");
    const guardAt = source.indexOf("refuseDraftGuard({");
    const releasedAt = source.indexOf("release()");
    const redirectAt = source.indexOf("redirect(303,");

    expect(accessAt).toBeGreaterThan(-1);
    expect(releasableAt).toBeGreaterThan(accessAt);
    expect(guardAt).toBeGreaterThan(releasableAt);
    expect(releasedAt).toBeGreaterThan(guardAt);
    expect(redirectAt).toBeGreaterThan(releasedAt);
  });
});

describe("the terms of service load renders the released confirmation", () => {
  it("answers the released banner and the release affordance when the URL carries the param", async () => {
    vi.resetModules();

    vi.doMock("#lib/editing/core/session.server", () => ({
      requireEditorAccess: vi.fn(),
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock("#lib/content.server", () => ({
      isReleasable: vi.fn(() => true),
    }));

    vi.doMock(
      "#lib/editing/resources/terms-of-service/terms-of-service.server",
      () => ({
        ensureTermsOfServiceBaselineSnapshot: vi.fn(),
        listTermsOfServiceEditorHistoryVersions: vi.fn(async () => []),
        readTermsOfServiceEditorSnapshotRecord: vi.fn(async () => []),
        readTermsOfServiceFile: vi.fn(async () => ({
          name: "terms-of-service",
          timestamp: 1,
          data: { title: "Terms", bodyMarkdown: "Body" },
        })),
        releaseTermsOfServiceFile: vi.fn(),
        restoreTermsOfServiceRecordFromSnapshot: vi.fn(),
        saveTermsOfServiceEditorValue: vi.fn(),
      }),
    );

    const page =
      (await import("../../src/routes/terms-of-service/edit/+page.server")) as unknown as {
        load: (input: never) => Promise<Record<string, unknown>>;
      };

    const data = await page.load({
      cookies: fakeCookies(),
      url: new URL(
        `http://localhost/terms-of-service/edit?released=${STORE_TIMESTAMP}`,
      ),
    } as never);

    expect(data.savedTitle).toBe("Terms of service released");
    expect(data.savedMessage).toBe(
      `The working draft was published to live (version ${STORE_TIMESTAMP}).`,
    );
    expect(data.releaseAvailable).toBe(true);
  });
});
