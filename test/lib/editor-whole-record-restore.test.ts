import { MissingSnapshotError } from "#lib/dataStore.server";
import type { DataStore, HistoryEntry } from "#lib/dataStore.server";
import { formatVersionLabel } from "#lib/editing/core/restoreFormat";
import {
  describe,
  beforeAll,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from "vitest";

import {
  toLandingEditorValue,
  type LandingFile,
} from "#lib/editing/resources/landing/landing";
import {
  toLayoutEditorValue,
  type LayoutFile,
} from "#lib/editing/resources/layout/layout";
import {
  toTermsOfServiceEditorValue,
  type TermsOfServiceFile,
} from "#lib/editing/resources/terms-of-service/terms-of-service";

import { fakeCookies } from "../routes/fakeCookies";
import { loadResult } from "../routes/loadResult";

const NOW = new Date("2026-03-01T00:00:00.000Z");

type LandingSectionFixture = {
  id: number;
  title: string;
  description: string;
  link: string | null;
  image?: { id: number; url: string };
};

/** The image envelope the real Strapi payload uses - `landing.json` never carries a bare image object or null. */
const landingImageEnvelope = (image: { id: number; url: string }) => ({
  data: {
    id: image.id,
    attributes: {
      createdAt: "2019-01-01T00:00:00.000Z",
      updatedAt: "2019-01-01T00:00:00.000Z",
      alternativeText: image.url,
      caption: image.url,
      provider: "fixture",
      provider_metadata: null,
      previewUrl: null,
      url: image.url,
      name: image.url,
    },
  },
});

const landingFileFixture = ({
  timestamp,
  pageTitle,
  sections,
}: {
  timestamp: number;
  pageTitle: string;
  sections: LandingSectionFixture[];
}) => ({
  name: "landing",
  timestamp,
  data: {
    id: 1,
    meta: {
      pagination: {
        page: 1,
        pageCount: 1,
        pageSize: 25,
        total: sections.length,
      },
    },
    data: [
      {
        id: 1,
        attributes: {
          title: pageTitle,
          createdAt: "2019-01-01T00:00:00.000Z",
          updatedAt: "2019-01-01T00:00:00.000Z",
          order: "asc",
          publishedAt: null,
          page_details: {
            id: 7,
            docId: "page-details-doc",
            data: sections.map((section) => ({
              id: section.id,
              attributes: {
                title: section.title,
                description: section.description,
                link: section.link,
                image: section.image
                  ? landingImageEnvelope(section.image)
                  : { data: null },
              },
            })),
          },
        },
      },
    ],
  },
});

const landingDraftFile = () =>
  landingFileFixture({
    timestamp: 1000,
    pageTitle: "Home page, edited since",
    sections: [
      {
        id: 5,
        title: "Intro, edited since",
        description: "written since the version on offer",
        link: null,
        image: { id: 91, url: "/uploads/intro-now.png" },
      },
      {
        id: 2,
        title: "Books, edited since",
        description: "changed since the version on offer",
        link: "/books-now",
        image: { id: 92, url: "/uploads/books-now.png" },
      },
      {
        id: 9,
        title: "Rants, only in the draft",
        description: "a section no saved version holds",
        link: "/rants",
      },
    ],
  });

const landingSnapshotFile = () =>
  landingFileFixture({
    timestamp: 700,
    pageTitle: "Home page as it was",
    sections: [
      {
        id: 5,
        title: "Intro as it was",
        description: "the intro this version held",
        link: null,
        image: { id: 51, url: "/uploads/intro-then.png" },
      },
      {
        id: 7,
        title: "News as it was",
        description: "a section a later save deleted",
        link: null,
        image: { id: 57, url: "/uploads/news-then.png" },
      },
      {
        id: 2,
        title: "Books as it was",
        description: "the books page this version held",
        link: "/books-then",
        image: { id: 52, url: "/uploads/books-then.png" },
      },
      {
        id: 4,
        title: "Galleries as it was",
        description: "the galleries page this version held",
        link: null,
      },
    ],
  });

const layoutFileFixture = ({
  timestamp,
  title,
  logoUrl,
}: {
  timestamp: number;
  title: string;
  logoUrl: string;
}) => ({
  name: "layout",
  timestamp,
  data: {
    data: [
      {
        id: 3,
        attributes: {
          title,
          description: null,
          link: null,
          createdAt: "2019-01-01T00:00:00.000Z",
          updatedAt: "2019-01-01T00:00:00.000Z",
          image: {
            data: {
              id: 9,
              attributes: {
                url: logoUrl,
                caption: title,
                alt: "alt text",
                formats: { thumbnail: { url: `${logoUrl}?w=140` } },
              },
            },
          },
          form: {
            id: 42,
            data: [
              {
                id: 43,
                attributes: { headline: "the header this version renders" },
              },
            ],
          },
        },
      },
    ],
  },
});

const layoutDraftFile = () =>
  layoutFileFixture({
    timestamp: 1000,
    title: "Header title, edited since",
    logoUrl: "/uploads/logo-now.png",
  });

const layoutSnapshotFile = () =>
  layoutFileFixture({
    timestamp: 700,
    title: "Header title as it was",
    logoUrl: "/uploads/logo-then.png",
  });

const TERMS_DRAFT_BODY =
  "# Terms now\n\nA body an editor rewrote after the version on offer.";
const TERMS_SNAPSHOT_BODY =
  "# Terms as they were\n\nThe body this version held, paragraph for paragraph.";

const termsFileFixture = ({
  timestamp,
  title,
  bodyMarkdown,
}: {
  timestamp: number;
  title: string;
  bodyMarkdown: string;
}) => ({
  name: "terms-of-service",
  timestamp,
  data: {
    title,
    bodyMarkdown,
    legacyPdfUrl: "/uploads/terms-2019.pdf",
  },
});

const termsDraftFile = () =>
  termsFileFixture({
    timestamp: 1000,
    title: "Terms, edited since",
    bodyMarkdown: TERMS_DRAFT_BODY,
  });

const termsSnapshotFile = () =>
  termsFileFixture({
    timestamp: 700,
    title: "Terms as they were",
    bodyMarkdown: TERMS_SNAPSHOT_BODY,
  });

type FakeState = {
  draftText: Record<string, string | undefined>;
  snapshotText: Record<string, string | undefined>;
  history: Record<string, HistoryEntry[]>;
  snapshotFailure?: Record<string, Error>;
  calls: string[];
  writes: Array<{ name: string; scope: string; file: unknown }>;
  historyLimits: Array<number | undefined>;
};

const draftText = (): Record<string, string | undefined> => ({
  landing: JSON.stringify(landingDraftFile()),
  layout: JSON.stringify(layoutDraftFile()),
  "terms-of-service": JSON.stringify(termsDraftFile()),
});

const snapshotText = (): Record<string, string | undefined> => ({
  landing: JSON.stringify(landingSnapshotFile()),
  layout: JSON.stringify(layoutSnapshotFile()),
  "terms-of-service": JSON.stringify(termsSnapshotFile()),
});

const history = (): Record<string, HistoryEntry[]> => ({
  landing: [
    { timestamp: 1000, scope: "draft" },
    { timestamp: 900, scope: "live" },
    { timestamp: 700, scope: "legacy" },
  ],
  layout: [
    { timestamp: 1000, scope: "draft" },
    { timestamp: 900, scope: "live" },
    { timestamp: 700, scope: "legacy" },
  ],
  "terms-of-service": [
    { timestamp: 1000, scope: "draft" },
    { timestamp: 900, scope: "live" },
    { timestamp: 700, scope: "legacy" },
  ],
});

const makeFakeStore = (state: FakeState): DataStore => ({
  readFile: async (name, scope) => {
    const scoped = scope ?? "draft";
    state.calls.push(`readFile:${name}:${scoped}`);

    const text = state.draftText[name];

    if (text === undefined) {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    }

    return text;
  },
  writeFile: async (name, file, scope) => {
    const scoped = scope ?? "draft";
    state.calls.push(`writeFile:${name}:${scoped}`);
    state.writes.push({
      name,
      scope: scoped,
      file: JSON.parse(JSON.stringify(file)) as unknown,
    });
    state.draftText[name] = JSON.stringify(file);
  },
  ensureBaselineSnapshot: async (name, scope) => {
    const scoped = scope ?? "draft";
    state.calls.push(`baseline:${name}:${scoped}`);

    return state.draftText[name] !== undefined;
  },
  release: async (name) => {
    state.calls.push(`release:${name}`);

    return 1;
  },
  listHistory: async (name, options) => {
    state.calls.push(`listHistory:${name}:${options?.scope ?? "all"}`);
    state.historyLimits.push(options?.limit);

    return state.history[name] ?? [];
  },
  readHistory: async (name, timestamp, scope) => {
    const scoped = scope ?? "draft";
    state.calls.push(`readHistory:${name}:${timestamp}:${scoped}`);

    const failure = state.snapshotFailure?.[name];

    if (failure) throw failure;

    const text = state.snapshotText[name];

    if (text === undefined) {
      throw new MissingSnapshotError(name, timestamp, scoped);
    }

    return text;
  },
});

const state: FakeState = {
  draftText: draftText(),
  snapshotText: snapshotText(),
  history: history(),
  calls: [],
  writes: [],
  historyLimits: [],
};

const resetState = () => {
  state.draftText = draftText();
  state.snapshotText = snapshotText();
  state.history = history();
  state.snapshotFailure = undefined;
  state.calls.length = 0;
  state.writes.length = 0;
  state.historyLimits.length = 0;
};

vi.mock("#lib/s3", () => ({
  initS3: vi.fn(),
  getS3Client: vi.fn(),
  getOptionalS3Bucket: vi.fn(() => undefined),
  getS3File: vi.fn(),
  uploadS3File: vi.fn(),
  deleteS3File: vi.fn(),
  s3BodyToString: vi.fn(),
}));

vi.mock("#lib/content.server", async () => {
  const actual = await vi.importActual<typeof import("#lib/content.server")>(
    "#lib/content.server",
  );

  return {
    ...actual,
    contentDataStore: () => makeFakeStore(state),
  };
});

type RestoreRecordParams = {
  scope: "draft" | "live" | "legacy";
  timestamp: number;
  now?: Date;
};

type WholeRecordWiring = {
  key: string;
  label: string;
  invalidMessage: string;
  snapshotTitles: string[];
  unnamedFieldMarker: string;
  snapshotFile: () => unknown;
  draftFile: () => unknown;
  titlesOf: (file: unknown) => string[];
  idsOf: (file: unknown) => number[];
  draftIds: number[];
  snapshotIds: number[];
  listVersions: (
    limit?: number,
  ) => Promise<Array<{ timestamp: number; scope: string }>>;
  readSnapshotRecord: (
    scope: "draft" | "live" | "legacy",
    timestamp: number,
  ) => Promise<unknown>;
  restore: (params: RestoreRecordParams) => Promise<unknown>;
};

const landingTitlesOf = (file: unknown) =>
  toLandingEditorValue(file as LandingFile).sections.map(
    (section) => section.title,
  );

let servers: {
  landing: typeof import("#lib/editing/resources/landing/landing.server");
  layout: typeof import("#lib/editing/resources/layout/layout.server");
  termsOfService: typeof import("#lib/editing/resources/terms-of-service/terms-of-service.server");
};

const resources: WholeRecordWiring[] = [
  {
    key: "landing",
    label: "home page",
    invalidMessage: "Invalid landing data file.",
    snapshotTitles: [
      "Intro as it was",
      "News as it was",
      "Books as it was",
      "Galleries as it was",
    ],
    unnamedFieldMarker: '"order":',
    snapshotFile: landingSnapshotFile,
    draftFile: landingDraftFile,
    titlesOf: landingTitlesOf,
    idsOf: (file) =>
      toLandingEditorValue(file as LandingFile).sections.map(
        (section) => section.id,
      ),
    draftIds: [5, 2, 9],
    snapshotIds: [5, 7, 2, 4],
    listVersions: (limit) =>
      servers.landing.listLandingEditorHistoryVersions(limit),
    readSnapshotRecord: (scope, timestamp) =>
      servers.landing.readLandingEditorSnapshotRecord(scope, timestamp),
    restore: (params) =>
      servers.landing.restoreLandingRecordFromSnapshot(params),
  },
  {
    key: "layout",
    label: "site layout",
    invalidMessage: "Invalid layout data file.",
    snapshotTitles: ["Header title as it was"],
    unnamedFieldMarker: '"form":',
    snapshotFile: layoutSnapshotFile,
    draftFile: layoutDraftFile,
    titlesOf: (file) => [toLayoutEditorValue(file as LayoutFile).title],
    idsOf: (file) =>
      ((file as LayoutFile).data?.data ?? []).map((entry) => entry.id ?? 0),
    draftIds: [3],
    snapshotIds: [3],
    listVersions: (limit) =>
      servers.layout.listLayoutEditorHistoryVersions(limit),
    readSnapshotRecord: (scope, timestamp) =>
      servers.layout.readLayoutEditorSnapshotRecord(scope, timestamp),
    restore: (params) => servers.layout.restoreLayoutRecordFromSnapshot(params),
  },
  {
    key: "terms-of-service",
    label: "terms of service",
    invalidMessage: "Invalid terms-of-service data file.",
    snapshotTitles: ["Terms as they were"],
    unnamedFieldMarker: '"legacyPdfUrl":',
    snapshotFile: termsSnapshotFile,
    draftFile: termsDraftFile,
    titlesOf: (file) => [
      toTermsOfServiceEditorValue(file as TermsOfServiceFile).title,
    ],
    idsOf: () => [],
    draftIds: [],
    snapshotIds: [],
    listVersions: (limit) =>
      servers.termsOfService.listTermsOfServiceEditorHistoryVersions(limit),
    readSnapshotRecord: (scope, timestamp) =>
      servers.termsOfService.readTermsOfServiceEditorSnapshotRecord(
        scope,
        timestamp,
      ),
    restore: (params) =>
      servers.termsOfService.restoreTermsOfServiceRecordFromSnapshot(params),
  },
];

const settled = async (run: () => Promise<unknown>) =>
  await run().then(
    () => undefined,
    (cause: unknown) => cause,
  );

const messageOf = (cause: unknown) =>
  String((cause as Error)?.message ?? cause);

const writtenFile = (index = 0) =>
  state.writes[index]?.file as { name: string; timestamp: number };

describe("restoring a whole saved record through each whole-record key's own wiring", () => {
  beforeAll(async () => {
    servers = {
      landing: await import("#lib/editing/resources/landing/landing.server"),
      layout: await import("#lib/editing/resources/layout/layout.server"),
      termsOfService:
        await import("#lib/editing/resources/terms-of-service/terms-of-service.server"),
    };
  });

  resources.forEach((resource) => {
    describe(`the ${resource.key} wiring`, () => {
      beforeEach(() => {
        resetState();
      });

      it(`lists the versions a whole-record restore screen offers, legacy tier visible`, async () => {
        const versions = await resource.listVersions();

        expect(versions).toEqual([
          { timestamp: 1000, scope: "draft" },
          { timestamp: 900, scope: "live" },
          { timestamp: 700, scope: "legacy" },
        ]);
        expect(state.calls).toEqual([`listHistory:${resource.key}:all`]);
      });

      it(`asks for no more versions than it was told to, and leaves the rest unread`, async () => {
        await resource.listVersions(2);

        expect(state.historyLimits).toEqual([2]);
        expect(state.calls).toEqual([`listHistory:${resource.key}:all`]);
      });

      it(`reads one saved version as the whole record its schema names`, async () => {
        const record = await resource.readSnapshotRecord("legacy", 700);

        expect(resource.titlesOf(record)).toEqual(resource.snapshotTitles);
        expect(JSON.stringify(record)).not.toContain(
          resource.unnamedFieldMarker,
        );
        expect(JSON.stringify(resource.snapshotFile())).toContain(
          resource.unnamedFieldMarker,
        );
        expect(state.calls).toEqual([`readHistory:${resource.key}:700:legacy`]);
      });

      it(`restores the whole record as a new draft, filing what it replaces first`, async () => {
        await resource.restore({ scope: "legacy", timestamp: 700, now: NOW });

        expect(state.calls).toEqual([
          `readHistory:${resource.key}:700:legacy`,
          `baseline:${resource.key}:draft`,
          `writeFile:${resource.key}:draft`,
        ]);

        const written = writtenFile();

        expect(written.name).toBe(resource.key);
        expect(written.timestamp).toBe(NOW.getTime());
        expect(state.writes.map((write) => write.scope)).toEqual(["draft"]);
      });

      it(`brings the saved version's own record back, whole`, async () => {
        await resource.restore({ scope: "legacy", timestamp: 700, now: NOW });

        expect(resource.titlesOf(state.writes[0]?.file)).toEqual(
          resource.snapshotTitles,
        );
      });

      it(`restores a whole record whole, not as a merge into what the draft holds`, async () => {
        await resource.restore({ scope: "legacy", timestamp: 700, now: NOW });

        expect(resource.idsOf(resource.draftFile())).toEqual(resource.draftIds);
        expect(resource.idsOf(state.writes[0]?.file)).toEqual(
          resource.snapshotIds,
        );
      });

      it(`restores out of a published version without touching that version`, async () => {
        await resource.restore({ scope: "live", timestamp: 900, now: NOW });

        expect(state.calls).toEqual([
          `readHistory:${resource.key}:900:live`,
          `baseline:${resource.key}:draft`,
          `writeFile:${resource.key}:draft`,
        ]);
        expect(
          state.calls.filter(
            (call) =>
              call.startsWith("writeFile") || call.startsWith("release"),
          ),
        ).toEqual([`writeFile:${resource.key}:draft`]);
        expect(state.writes.map((write) => write.scope)).toEqual(["draft"]);
      });

      it(`restores into a key that has no draft yet, without inventing a copy nobody filed`, async () => {
        state.draftText[resource.key] = undefined;

        await resource.restore({ scope: "legacy", timestamp: 700, now: NOW });

        expect(state.calls).toEqual([
          `readHistory:${resource.key}:700:legacy`,
          `baseline:${resource.key}:draft`,
          `writeFile:${resource.key}:draft`,
        ]);
        expect(state.writes.length).toBe(1);
        expect(state.writes[0]?.scope).toBe("draft");
      });

      it(`refuses a version that is not in the history as a missing version, not as an outage`, async () => {
        state.snapshotText[resource.key] = undefined;

        const cause = await settled(() =>
          resource.restore({ scope: "legacy", timestamp: 700, now: NOW }),
        );

        expect(messageOf(cause)).toMatch(/700/);
        expect(messageOf(cause)).toMatch(/is not held in legacy history/);
        expect(cause).not.toBeInstanceOf(MissingSnapshotError);
        expect(state.writes).toEqual([]);
      });

      it(`refuses a saved copy that is not this key's shape, with this key's own message`, async () => {
        state.snapshotText[resource.key] = JSON.stringify({
          nonsense: { sections: [] },
        });

        const cause = await settled(() =>
          resource.restore({ scope: "legacy", timestamp: 700, now: NOW }),
        );

        expect(messageOf(cause)).toContain(resource.invalidMessage);
        expect(state.calls).toEqual([`readHistory:${resource.key}:700:legacy`]);
        expect(state.writes).toEqual([]);
      });

      it(`hands a store outage up as itself rather than as a version that is not there`, async () => {
        state.snapshotFailure = {
          [resource.key]: new Error("bucket unreachable"),
        };

        const cause = await settled(() =>
          resource.restore({ scope: "legacy", timestamp: 700, now: NOW }),
        );

        expect(cause).toBeInstanceOf(Error);
        expect(messageOf(cause)).toBe("bucket unreachable");
        expect(cause).not.toBeInstanceOf(MissingSnapshotError);
        expect(state.writes).toEqual([]);
      });

      it(`writes back only what this key's own codec can name`, async () => {
        expect(JSON.stringify(resource.snapshotFile())).toContain(
          resource.unnamedFieldMarker,
        );

        await resource.restore({ scope: "legacy", timestamp: 700, now: NOW });

        expect(JSON.stringify(state.writes[0]?.file)).not.toContain(
          resource.unnamedFieldMarker,
        );
        expect(JSON.stringify(state.writes[0]?.file)).toContain(
          resource.snapshotTitles[0] ?? "",
        );
      });
    });
  });
});

vi.mock("#lib/editing/core/session.server", () => ({
  requireEditorAccess: vi.fn(),
  isEditorUnlockedForRequest: vi.fn(() => true),
}));

vi.mock("@sveltejs/kit", async () => {
  const actual =
    await vi.importActual<typeof import("@sveltejs/kit")>("@sveltejs/kit");

  return {
    ...actual,
    redirect: (status: number, location: string) => ({ status, location }),
  };
});

const READ_NOTE =
  "That version could not be read. Pick a version from the list below - nothing has been written to your draft.";

const NAME_NOTE =
  "A version to restore must be named by a timestamp and one of draft, live or legacy. Pick a version from the list below.";

type RestorePanelData = {
  open: boolean;
  href: string;
  closeHref: string;
  versionsHref: string;
  actionHref: string;
  draftVersion: number;
  note: string | null;
  versions: Array<{
    timestamp: number;
    scope: string;
    dateLabel: string;
    tierLabel: string;
    href: string;
  }>;
  record: {
    timestamp: number;
    scope: string;
    dateLabel: string;
    tierLabel: string;
    items: Array<{ label: string; value: string }>;
    comparison: string;
  } | null;
};

type EditorPageData = {
  savedTitle: string | null;
  savedMessage: string | null;
  restore: RestorePanelData;
};

type WholeRecordRoute = {
  key: string;
  label: string;
  editorPath: string;
  heldPath: string;
  paramKey: string | null;
  pathPrefix: string | null;
  successMessage: (restored: { title: string }) => string;
  refusalMessage: string;
  importPage: () => Promise<unknown>;
};

const routes: WholeRecordRoute[] = [
  {
    key: "landing",
    label: "home page",
    editorPath: "/landing/edit/9",
    heldPath: "/landing/edit/5",
    paramKey: "sid",
    pathPrefix: "/landing/edit",
    successMessage: ({ title }) =>
      `Restored the home page ("${title}") - whole record, every section - from the version saved ${formatVersionLabel(
        700,
      )} (pre-S3 copy).`,
    refusalMessage:
      "Nothing was restored: that version of the home page could not be read. Your current home page draft is unchanged.",
    importPage: () =>
      import("../../src/routes/landing/edit/[...sid]/+page.server"),
  },
  {
    key: "layout",
    label: "site layout",
    editorPath: "/layout/edit",
    heldPath: "/layout/edit",
    paramKey: null,
    pathPrefix: null,
    successMessage: ({ title }) =>
      `Restored the site layout ("${title}") - header title and logo, whole record - from the version saved ${formatVersionLabel(
        700,
      )} (pre-S3 copy).`,
    refusalMessage:
      "Nothing was restored: that version of the site layout could not be read. Your current site layout draft is unchanged.",
    importPage: () => import("../../src/routes/layout/edit/+page.server"),
  },
  {
    key: "terms-of-service",
    label: "terms of service",
    editorPath: "/terms-of-service/edit",
    heldPath: "/terms-of-service/edit",
    paramKey: null,
    pathPrefix: null,
    successMessage: ({ title }) =>
      `Restored the terms of service ("${title}") - title and body, whole record - from the version saved ${formatVersionLabel(
        700,
      )} (pre-S3 copy).`,
    refusalMessage:
      "Nothing was restored: that version of the terms of service could not be read. Your current terms of service draft is unchanged.",
    importPage: () =>
      import("../../src/routes/terms-of-service/edit/+page.server"),
  },
];

const RESTORED_TITLES: Record<string, string> = {
  landing: "Home page as it was",
  layout: "Header title as it was",
  "terms-of-service": "Terms as they were",
};

const paramsFor = (route: WholeRecordRoute, pathname: string) =>
  route.paramKey === null || route.pathPrefix === null
    ? {}
    : { [route.paramKey]: pathname.slice(route.pathPrefix.length + 1) };

const openPageAt = async (
  route: WholeRecordRoute,
  pathname: string,
  search: string,
) => {
  const page = (await route.importPage()) as {
    load: (input: never) => Promise<unknown>;
  };

  return loadResult(
    await page.load({
      cookies: fakeCookies(),
      params: paramsFor(route, pathname),
      url: new URL(`http://localhost${pathname}${search}`),
    } as never),
  ) as unknown as EditorPageData;
};

const openPage = (route: WholeRecordRoute, search: string) =>
  openPageAt(route, route.editorPath, search);

const confirmRestore = async (
  route: WholeRecordRoute,
  fields: Record<string, string> = {},
) => {
  const page = (await route.importPage()) as {
    actions: Record<string, (input: never) => Promise<unknown>>;
  };
  const formData = new FormData();

  Object.entries({
    scope: "legacy",
    timestamp: "700",
    draftVersion: "1000",
    ...fields,
  }).forEach(([name, value]) => formData.set(name, value));

  return (await settled(() =>
    page.actions.restore({
      cookies: fakeCookies(),
      request: { formData: async () => formData },
      url: new URL(`http://localhost${route.editorPath}`),
    } as never),
  )) as { status: number; location: string };
};

const searchOf = (location: string) => {
  const index = location.indexOf("?");

  return index === -1 ? "" : location.slice(index);
};

const pathOf = (location: string) => {
  const index = location.indexOf("?");

  return index === -1 ? location : location.slice(0, index);
};

describe("restoring a whole saved record out of a version in each whole-record editor route", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetState();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  routes.forEach((route) => {
    describe(`${route.key}: the whole record through the version list, the confirmation and the line afterwards`, () => {
      it("restores the whole record into the draft and sends the editor to a link naming version and tier", async () => {
        const refusal = await confirmRestore(route);

        expect(refusal.status).toBe(303);
        expect(pathOf(refusal.location)).toBe(route.heldPath);
        expect(searchOf(refusal.location)).toBe("?restored=700&scope=legacy");

        expect(state.calls).toEqual([
          `readFile:${route.key}:draft`,
          `readHistory:${route.key}:700:legacy`,
          `baseline:${route.key}:draft`,
          `writeFile:${route.key}:draft`,
        ]);
        expect(state.writes.map((write) => write.scope)).toEqual(["draft"]);
        expect(
          state.calls.filter((call) => call.startsWith("release")),
        ).toEqual([]);

        const written = writtenFile();

        expect(written.timestamp).toBeGreaterThan(
          new Date("2026-01-01T00:00:00.000Z").getTime(),
        );
      });

      it("lands on a record the restored version actually holds, not on the page the editor was standing on", async () => {
        const refusal = await confirmRestore(route);

        expect(pathOf(refusal.location)).toBe(route.heldPath);

        const page = await openPageAt(
          route,
          route.heldPath,
          searchOf(refusal.location),
        );

        expect(page.savedTitle).toBe("Restore complete");
      });

      it("names the record that came back and the version it came out of, in the line the page shows next", async () => {
        const refusal = await confirmRestore(route);
        const page = await openPageAt(
          route,
          route.heldPath,
          searchOf(refusal.location),
        );

        expect(page.savedTitle).toBe("Restore complete");
        expect(page.savedMessage).toBe(
          route.successMessage({ title: RESTORED_TITLES[route.key] ?? "" }),
        );
      });

      it("refuses out loud when a restore failed, without pretending a record was restored", async () => {
        const page = await openPage(route, "?restore-failed=1");

        expect(page.savedTitle).toBe("Nothing restored");
        expect(page.savedMessage).toBe(route.refusalMessage);
        expect(page.restore.open).toBe(false);

        const guessed = await openPage(route, "?restored=maybe&scope=legacy");

        expect(guessed.savedTitle).toBeNull();
        expect(guessed.savedMessage).toBeNull();
      });

      it.each([
        {
          label: "a tier it was never allowed to name",
          fields: { scope: "published" },
        },
        {
          label: "a tier that is one of its own words, but spelt wrong",
          fields: { scope: "Draft" },
        },
        {
          label: "a version number that is not a number",
          fields: { timestamp: "not-a-number" },
        },
        {
          label: "a version number with a decimal point in it",
          fields: { timestamp: "700.5" },
        },
        {
          label: "a version number that is negative",
          fields: { timestamp: "-700" },
        },
        { label: "the version number zero", fields: { timestamp: "0" } },
        { label: "no version at all", fields: { timestamp: "" } },
      ])(
        "refuses a confirmation form holding $label before asking the store for anything",
        async ({ fields }) => {
          const refusal = await confirmRestore(route, fields);

          expect(refusal.status).toBe(303);
          expect(pathOf(refusal.location)).toBe(route.editorPath);
          expect(searchOf(refusal.location)).toBe("?restore-failed=1");
          expect(state.calls).toEqual([]);
          expect(state.writes).toEqual([]);
        },
      );

      it("ignores an entry id it is handed, because a whole-record restore has no entry to name", async () => {
        const refusal = await confirmRestore(route, { entryId: "42" });

        expect(pathOf(refusal.location)).toBe(route.heldPath);
        expect(state.writes.map((write) => write.scope)).toEqual(["draft"]);
      });

      it("writes nothing when the version it was sent is not held in the tier it was named in, and keeps that refusal out of the log", async () => {
        state.snapshotText[route.key] = undefined;

        const refusal = await confirmRestore(route);

        expect(searchOf(refusal.location)).toBe("?restore-failed=1");
        expect(state.writes).toEqual([]);
        expect(state.calls).toEqual([
          `readFile:${route.key}:draft`,
          `readHistory:${route.key}:700:legacy`,
        ]);
        expect(consoleError).not.toHaveBeenCalled();
      });

      it("writes nothing when the store is not answering, and refuses to call an outage a missing version", async () => {
        state.snapshotFailure = {
          [route.key]: new Error("bucket unreachable"),
        };

        const refusal = await confirmRestore(route);

        expect(searchOf(refusal.location)).toBe("?restore-failed=1");
        expect(state.writes).toEqual([]);
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(consoleError.mock.calls[0]?.[1]).toBeInstanceOf(Error);
      });

      it("offers the versions it can reach, five at most, each link sending the tier it was found in", async () => {
        state.history[route.key] = [
          { timestamp: 5000, scope: "draft" },
          { timestamp: 4000, scope: "live" },
          { timestamp: 3000, scope: "legacy" },
          { timestamp: 2000, scope: "draft" },
          { timestamp: 1500, scope: "live" },
          { timestamp: 1000, scope: "legacy" },
        ];

        const page = await openPage(route, "?restore=1");

        expect(page.restore.open).toBe(true);
        expect(state.historyLimits).toEqual([5]);
        expect(
          page.restore.versions.map((version) => version.timestamp),
        ).toEqual([5000, 4000, 3000, 2000, 1500]);
        expect(
          page.restore.versions.map((version) => version.tierLabel),
        ).toEqual([
          "(draft)",
          "(published version)",
          "(pre-S3 copy)",
          "(draft)",
          "(published version)",
        ]);
        expect(page.restore.versions[2]?.href).toBe(
          `${route.editorPath}?restore=1&restoreVersion=3000&restoreScope=legacy`,
        );
        expect(page.restore.actionHref).toBe(`${route.editorPath}?/restore`);
        expect(page.restore.closeHref).toBe(route.editorPath);
      });

      it("opens on a bare ?restore and on ?restore=1 alike, and never hands the sentinel's value to the store as a version number", async () => {
        const bare = await openPage(route, "?restore");
        const valued = await openPage(route, "?restore=1700000000000");

        expect(bare.restore.open).toBe(true);
        expect(bare.restore.record).toBeNull();
        expect(valued.restore.open).toBe(true);
        expect(valued.restore.record).toBeNull();
        expect(
          state.calls.filter((call) => call.startsWith("readHistory")),
        ).toEqual([]);
        expect(state.historyLimits).toEqual([5, 5]);
      });

      it("pays nothing in history for the ordinary editor view", async () => {
        const page = await openPage(route, "");

        expect(page.restore.open).toBe(false);
        expect(page.restore.record).toBeNull();
        expect(page.restore.versions).toEqual([]);
        expect(
          state.calls.filter(
            (call) =>
              call.startsWith("readHistory") || call.startsWith("listHistory"),
          ),
        ).toEqual([]);
      });

      it("refuses a version named by a timestamp it cannot read, before asking the store for anything", async () => {
        const page = await openPage(
          route,
          "?restore=1&restoreVersion=0&restoreScope=maybe",
        );

        expect(page.restore.record).toBeNull();
        expect(page.restore.note).toBe(NAME_NOTE);
        expect(state.historyLimits).toEqual([5]);
        expect(
          state.calls.filter((call) => call.startsWith("readHistory")),
        ).toEqual([]);
      });

      it("refuses a version named by a tier it does not know, and still names no record", async () => {
        const page = await openPage(
          route,
          "?restore=1&restoreVersion=700&restoreScope=bundled",
        );

        expect(page.restore.record).toBeNull();
        expect(page.restore.note).toBe(NAME_NOTE);
        expect(
          state.calls.filter((call) => call.startsWith("readHistory")),
        ).toEqual([]);
      });

      it("says which version it could not read, instead of showing an empty record or a raw outage", async () => {
        state.snapshotText[route.key] = undefined;

        const missing = await openPage(
          route,
          "?restore=1&restoreVersion=700&restoreScope=legacy",
        );

        expect(missing.restore.record).toBeNull();
        expect(missing.restore.note).toBe(READ_NOTE);
        expect(
          missing.restore.versions.map((version) => version.timestamp),
        ).toEqual([1000, 900, 700]);
        expect(consoleError).not.toHaveBeenCalled();

        state.snapshotFailure = {
          [route.key]: new Error("bucket unreachable"),
        };

        const outage = await openPage(
          route,
          "?restore=1&restoreVersion=700&restoreScope=legacy",
        );

        expect(outage.restore.note).toBe(READ_NOTE);
        expect(consoleError).toHaveBeenCalledTimes(1);
      });

      it("keeps an editor out of a record the restored version does not hold", async () => {
        state.snapshotText[route.key] = undefined;

        const before = state.draftText[route.key];
        const refusal = await confirmRestore(route);

        expect(searchOf(refusal.location)).toBe("?restore-failed=1");
        expect(state.draftText[route.key]).toBe(before);
      });
    });
  });
});
describe("the confirmation step of a whole-record restore, one test for each of the three", () => {
  beforeEach(() => {
    resetState();
  });

  it("names the whole home page a saved version holds, section by section, before anything is replaced", async () => {
    const confirm = await openPageAt(
      routes[0]!,
      routes[0]!.editorPath,
      "?restore=1&restoreVersion=700&restoreScope=legacy",
    );
    const record = confirm.restore.record!;
    const draft = toLandingEditorValue(landingDraftFile());
    const saved = toLandingEditorValue(landingSnapshotFile());

    expect(confirm.restore.open).toBe(true);
    expect(record.scope).toBe("legacy");
    expect(record.tierLabel).toBe("(pre-S3 copy)");
    expect(record.dateLabel).toBe(formatVersionLabel(700));
    expect(record.items).toEqual([
      { label: "Section 5 (1 of 4)", value: '"Intro as it was"' },
      { label: "Section 7 (2 of 4)", value: '"News as it was"' },
      { label: "Section 2 (3 of 4)", value: '"Books as it was"' },
      { label: "Section 4 (4 of 4)", value: '"Galleries as it was"' },
    ]);
    expect(record.comparison).toContain("which held 4 sections");
    expect(record.comparison).toContain("holds 3 sections");
    expect(record.comparison).toContain("all 3 of them are replaced");
    expect(draft.sections.map((section) => section.id)).toEqual([5, 2, 9]);
    expect(saved.sections.map((section) => section.id)).toEqual([5, 7, 2, 4]);
  });

  it("names the header this editor changes, in the one version a layout restore could replace", async () => {
    const confirm = await openPageAt(
      routes[1]!,
      routes[1]!.editorPath,
      "?restore=1&restoreVersion=700&restoreScope=legacy",
    );
    const record = confirm.restore.record!;

    expect(record.scope).toBe("legacy");
    expect(record.tierLabel).toBe("(pre-S3 copy)");
    expect(record.items).toEqual([
      { label: "Header title", value: '"Header title as it was"' },
      { label: "Logo", value: "/uploads/logo-then.png" },
    ]);
    expect(record.comparison).toContain("held 1 header record");
    expect(record.comparison).toContain("holds 1 header record");
    expect(record.comparison).toContain("it is replaced whole");
    expect(record.comparison).toContain("header title and logo both");
  });

  it("names the title and counts the body a terms record holds, both records read out of the store", async () => {
    const confirm = await openPageAt(
      routes[2]!,
      routes[2]!.editorPath,
      "?restore=1&restoreVersion=700&restoreScope=legacy",
    );
    const record = confirm.restore.record!;
    const draft = toTermsOfServiceEditorValue(termsDraftFile());
    const saved = toTermsOfServiceEditorValue(termsSnapshotFile());

    expect(record.scope).toBe("legacy");
    expect(record.tierLabel).toBe("(pre-S3 copy)");
    expect(record.dateLabel).toBe(formatVersionLabel(700));
    expect(record.items).toEqual([
      { label: "Title", value: '"Terms as they were"' },
      {
        label: "Body",
        value: `${TERMS_SNAPSHOT_BODY.length} characters of markdown`,
      },
    ]);
    expect(record.comparison).toContain(
      `body ${TERMS_SNAPSHOT_BODY.length} characters long`,
    );
    expect(record.comparison).toContain(
      `run ${TERMS_DRAFT_BODY.length} characters long`,
    );
    expect(saved.bodyMarkdown).toContain("Terms as they were");
    expect(draft.bodyMarkdown).toContain("Terms now");
  });
});
