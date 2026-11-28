import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/svelte";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeNavigate, goto } from "$app/navigation";

import EditorShell from "#lib/editing/core/EditorShell.svelte";
import HistoryDialog from "#lib/editing/HistoryDialog.svelte";

import type { Mock } from "vitest";

import DraftGuard from "#lib/editing/core/DraftGuard.svelte";
import {
  OVERWRITE_FIELD,
  draftChangedSince,
  draftConflictMessage,
  parseDraftVersion,
  readDraftGuard,
  refuseIfDraftChanged,
} from "#lib/editing/core/draftGuard.server";

import { MissingSnapshotError } from "#lib/dataStore.server";

import type { DataStore, HistoryEntry } from "#lib/dataStore.server";
import { fakeCookies } from "../routes/fakeCookies";
import { loadResult } from "../routes/loadResult";

/**
 * Card T9 — a save or a restore may not write over a draft the editor never saw.
 *
 * Two halves, and they are proved differently.
 *
 * The first half is the rule itself: two whole numbers, and what may be concluded from them. That part is
 * `#lib/editing/core/draftGuard.server.ts` on its own, with nothing under it and nothing above it, so the
 * tests below are the whole of what that module is for - including the parts a route would never notice:
 * that a `draftVersion` the module cannot read is a mismatch rather than a pass, and that the word `true` is
 * the only word that names an overwrite.
 *
 * The second half is what the seven editor pages do with it. For that this file runs the routes two ways.
 *
 * - Mostly with the resource modules' own `*.server.ts` replaced by spies, which is exactly how every suite in
 *   `test/routes/` runs a page server, because that is the only way to see which collaborators a route asked
 *   for and which it did not. A refusal that files no baseline and calls no writer is proved there as "the
 *   store was asked for the draft, and for nothing else".
 * - For two keys - `poems` as the entry case and `landing` as the whole-record case - the resource modules
 *   and the restore seam are left in place, and only the store under them is replaced. There the claim is
 *   plainer than any spy could make it: nothing at all was written, and the copy the refusal would have
 *   protected is still the only copy in the store.
 *
 * The restore side of the arrangement - the version list, the confirmation step, what a restore writes - is
 * still covered by `test/lib/poems-restore-ui.test.ts`, `test/lib/editor-restore-rollout.test.ts` and
 * `test/lib/editor-whole-record-restore.test.ts`, which now expect the guard's draft read to come first. What
 * this file adds is the case those suites cannot reach: the draft the form was built from is not the draft the
 * store holds.
 */

// ------------------------------------------------------------------ the guard's rules

describe("the draft guard's own rules", () => {
  describe("what counts as a draft version", () => {
    it("reads a whole number of milliseconds as the number the page was holding", () => {
      expect(parseDraftVersion("1794524536985")).toBe(1794524536985);
      expect(parseDraftVersion("1000")).toBe(1000);
    });

    it("reads 0 as a version, because a copy this key has never written has no stamp of its own", () => {
      // The bundled copies a key falls back to before its first write are stamped at build time, but a draft
      // file that has never been written carries no `timestamp` - and 0 is the number a page built from such a
      // copy names. Treating it as "no version" would refuse a first save.
      expect(parseDraftVersion("0")).toBe(0);
    });

    it("refuses to read anything that is not a whole number as a version", () => {
      // Each of these is a form that either did not carry the field at all or carried something that is not a
      // timestamp - and a form that cannot name its draft is the case the guard exists for.
      [
        "",
        " ",
        "abc",
        "1000abc",
        "-1000",
        "+1000",
        "10.5",
        "1e9",
        "0x1000",
        "NaN",
      ]
        .filter((raw) => raw !== " ")
        .forEach((raw) => {
          expect(parseDraftVersion(raw), raw).toBeNull();
        });
      expect(parseDraftVersion(" ")).toBeNull();
    });

    it("refuses a version with a leading zero, which is not the number the stamp is", () => {
      expect(parseDraftVersion("01000")).toBeNull();
      expect(parseDraftVersion("00")).toBeNull();
    });

    it("refuses a number a JavaScript integer cannot hold, rather than rounding it into a match", () => {
      // 99999999999999999999 and 2^53+1 both come out of `Number()` as an approximation. Read as an
      // approximation, a form could name a draft it never saw.
      expect(parseDraftVersion("99999999999999999999")).toBeNull();
      expect(parseDraftVersion("9007199254740993")).toBeNull();
    });

    it("reads a null - the shape a form field that is not there at all takes", () => {
      expect(parseDraftVersion(null)).toBeNull();
    });
  });

  describe("both fields, read out of one form", () => {
    const formOf = (fields: Record<string, string>) => {
      const formData = new FormData();

      Object.entries(fields).forEach(([name, value]) =>
        formData.set(name, value),
      );

      return formData;
    };

    it("reads the draft the form names, and no opt-in when the opt-in is not in the form", () => {
      expect(
        readDraftGuard(
          formOf({ draftVersion: "1794524536985", title: "Poem" }),
        ),
      ).toEqual({ submitted: 1794524536985, overwrite: false });
    });

    it("reads a save form that carries neither field as no version and no opt-in", () => {
      // A page built before this card, or a form stripped of the field, is not exempt. It is a form that never
      // named its draft.
      expect(readDraftGuard(formOf({ title: "Poem" }))).toEqual({
        submitted: null,
        overwrite: false,
      });
    });

    it("reads a field set to an empty string as no version, not as version 0", () => {
      expect(readDraftGuard(formOf({ draftVersion: "" }))).toEqual({
        submitted: null,
        overwrite: false,
      });
      expect(readDraftGuard(formOf({ draftVersion: "   " }))).toEqual({
        submitted: null,
        overwrite: false,
      });
    });

    it("reads the opt-in only as the literal word the checkbox posts", () => {
      expect(readDraftGuard(formOf({ overwrite: "true" })).overwrite).toBe(
        true,
      );

      // A form field is a string, so anything else is somebody naming the overwrite in a shape the guard has
      // no way to mean: a truthy value, a translated label, a number, a value with the wrong case.
      ["1", "on", "yes", "True", "TRUE", "true ", " true", "truefalse", "t"]
        .concat("true\n")
        .forEach((raw) => {
          expect(
            readDraftGuard(formOf({ overwrite: raw })).overwrite,
            JSON.stringify(raw),
          ).toBe(false);
        });
    });

    it("names the field it reads the opt-in out of, so the form and the guard agree on it", () => {
      expect(OVERWRITE_FIELD).toBe("overwrite");
      expect(
        readDraftGuard(formOf({ [OVERWRITE_FIELD]: "true" })).overwrite,
      ).toBe(true);
    });
  });

  describe("whether the draft moved", () => {
    it("says the draft did not move when the form names the copy the store holds", () => {
      expect(draftChangedSince(1000, 1000)).toBe(false);
      expect(draftChangedSince(0, 0)).toBe(false);
    });

    it("says the draft moved when the numbers differ by even one millisecond", () => {
      expect(draftChangedSince(1000, 1001)).toBe(true);
      expect(draftChangedSince(1001, 1000)).toBe(true);
      expect(draftChangedSince(0, 1)).toBe(true);
    });

    it("says the draft moved when either side is missing, because that is a comparison it cannot make", () => {
      expect(draftChangedSince(null, 1000)).toBe(true);
      expect(draftChangedSince(1000, null)).toBe(true);
      expect(draftChangedSince(null, null)).toBe(true);
    });
  });

  describe("the refusal every save and restore action is obliged to return", () => {
    const message = "the route's own sentence";

    it("answers null when the draft is the copy the form was built from", () => {
      expect(
        refuseIfDraftChanged({
          submitted: 1000,
          current: 1000,
          overwrite: false,
          message,
        }),
      ).toBeNull();
    });

    it("answers null when the editor named the overwrite on purpose", () => {
      expect(
        refuseIfDraftChanged({
          submitted: 1000,
          current: 2000,
          overwrite: true,
          message,
        }),
      ).toBeNull();
    });

    it("refuses a form that names a draft the store does not hold", () => {
      expect(
        refuseIfDraftChanged({
          submitted: 1000,
          current: 2000,
          overwrite: false,
          message,
        }),
      ).toEqual({ status: 409, message });
    });

    it("refuses a form that names no draft at all, and a store that names none either", () => {
      expect(
        refuseIfDraftChanged({
          submitted: null,
          current: 2000,
          overwrite: false,
          message,
        })?.status,
      ).toBe(409);
      expect(
        refuseIfDraftChanged({
          submitted: 2000,
          current: null,
          overwrite: false,
          message,
        })?.status,
      ).toBe(409);
    });

    it("does not let the opt-in wave through a version the form could not read", () => {
      // The opt-in names the overwrite; it does not repair a missing field. A page that carries no
      // `draftVersion` carries no number to compare, and an editor who ticked the box has said "write over
      // whatever is there", which is what the guard lets it do only when the form said so too.
      expect(
        refuseIfDraftChanged({
          submitted: null,
          current: 2000,
          overwrite: true,
          message,
        }),
      ).toBeNull();
    });

    it("says the refusal in the route's own words, and carries no other decision", () => {
      const refusal = refuseIfDraftChanged({
        submitted: 1000,
        current: 2000,
        overwrite: false,
        message: "read this page again",
      });

      expect(refusal).toEqual({ status: 409, message: "read this page again" });
    });
  });

  describe("what an editor is told", () => {
    it("says a refused save saved nothing, and what is still in reach", () => {
      const save = draftConflictMessage("save");

      expect(save).toContain("no longer the draft the store holds");
      expect(save).toContain("Nothing was saved");
      expect(save).toContain("Reload this page");
      expect(save).toContain("tick the box");
    });

    it("says a refused restore restored nothing and left the draft alone", () => {
      const restore = draftConflictMessage("restore");

      expect(restore).toContain("Nothing was restored");
      expect(restore).toContain("your current draft is unchanged");
      expect(restore).toContain("Reload this page");
    });

    it("does not dress a refused restore up as a refused save, or the other way round", () => {
      // Both sentences describe a draft that moved, but they describe different things being untouched. A
      // single message would tell an editor who pressed Save that a restore had been refused, or the reverse.
      expect(draftConflictMessage("save")).not.toBe(
        draftConflictMessage("restore"),
      );
    });
  });
});

// ------------------------------------------------------------- what the form carries

describe("the hidden version and the opt-in a draft-writing form carries", () => {
  const field = (container: HTMLElement) =>
    container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="draftVersion"]',
    );
  const optIn = (container: HTMLElement) =>
    container.querySelector<HTMLInputElement>('input[name="overwrite"]');

  it("names the draft the page was built from in a field the editor is not asked to touch", () => {
    const { container } = render(DraftGuard, { draftVersion: 1794524536985 });
    const hidden = field(container);

    expect(hidden?.value).toBe("1794524536985");
    expect(hidden?.getAttribute("type")).toBe("hidden");
  });

  it("names a draft that has never been stamped as 0 rather than leaving the field out", () => {
    const { container } = render(DraftGuard, { draftVersion: 0 });

    expect(field(container)?.value).toBe("0");
  });

  it("carries no opt-in of any kind on an ordinary form", () => {
    const { container } = render(DraftGuard, { draftVersion: 1000 });

    expect(optIn(container)).toBeNull();
    expect(container.textContent).not.toContain("newer draft");
  });

  it("shows the notice and the opt-in only after a save was refused for a draft that had moved", () => {
    const { container } = render(DraftGuard, {
      draftVersion: 1000,
      draftConflict: true,
    });

    expect(container.textContent).toContain("newer draft");
    expect(optIn(container)?.getAttribute("type")).toBe("checkbox");
    expect(optIn(container)?.value).toBe("true");
    // Unticked on every render: naming the overwrite is something the editor does, never what a save does.
    expect(optIn(container)?.checked).toBe(false);
  });

  it("renders no submit button of its own, so an ordinary submission cannot carry the opt-in", () => {
    // Implicit submission (Enter) and `formElement.requestSubmit()` - which is how `EditorShell.svelte` saves
    // before navigating - pick the form's first submit button. A guard that rendered a submit button could be
    // the thing a save picks, and a save that names an overwrite would be a save the editor did not name.
    ["save", "conflict"].forEach((kind) => {
      const { container, unmount } = render(DraftGuard, {
        draftVersion: 1000,
        draftConflict: kind === "conflict",
      });

      expect(
        container.querySelectorAll(
          'button[type="submit"], input[type="submit"]',
        ),
      ).toHaveLength(0);
      unmount();
    });
  });
});

// --------------------------------------------- the same rule, against a fake store

/**
 * The two tiers of these pages, run against a stand-in store with the resource modules and the restore seam
 * left real underneath them.
 *
 * A spy can say "this function was not called", which is a claim about a route. A store that records what it
 * was asked to do says "nothing was written", which is a claim about the drafts - and lets a test read back the
 * copy a save or a restore was about to write over, still whole, in the only store these tests have.
 */
const DRAFT_TIMESTAMP = 1_000;
const SNAPSHOT_TIMESTAMP = 700;

type StoreState = {
  draftText: Record<string, string | undefined>;
  /** The copy each key held when its baseline was filed - what the seam protected. */
  baselined: Record<string, string | undefined>;
  snapshotText: Record<string, string | undefined>;
  history: Record<string, HistoryEntry[]>;
  calls: string[];
  writes: Array<{ name: string; scope: string; file: unknown }>;
};

const makeStateStore = (state: StoreState): DataStore => ({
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
  /**
   * The store's own rule, kept: a baseline files a copy of the copy that is there now, and answers false when
   * there is nothing to file. Recording what was filed is what makes "the refusal protected the draft it would
   * have written over" a thing a test can read back.
   */
  ensureBaselineSnapshot: async (name, scope) => {
    const scoped = scope ?? "draft";
    const current = state.draftText[name];

    state.calls.push(`baseline:${name}:${scoped}`);

    if (current === undefined) return false;

    state.baselined[name] = current;

    return true;
  },
  release: async (name) => {
    state.calls.push(`release:${name}`);

    return 1;
  },
  listHistory: async (name) => {
    state.calls.push(`listHistory:${name}`);

    return state.history[name] ?? [];
  },
  readHistory: async (name, timestamp, scope) => {
    const scoped = scope ?? "draft";

    state.calls.push(`readHistory:${name}:${timestamp}:${scoped}`);

    const text = state.snapshotText[name];

    if (text === undefined) {
      throw new MissingSnapshotError(name, timestamp, scoped);
    }

    return text;
  },
});

const poemItem = (
  id: number,
  title: string,
  body: string,
  position: number,
) => ({
  id,
  attributes: {
    createdAt: "2024-01-03T00:00:00.000Z",
    updatedAt: "2024-01-04T00:00:00.000Z",
    publishedAt: "2024-01-03T00:00:00.000Z",
    title,
    body,
    featured: false,
    position,
  },
});

const poemsFileAt = (timestamp: number, poems: unknown[]) => ({
  name: "poems",
  timestamp,
  data: {
    data: poems,
    meta: {
      pagination: { page: 1, pageCount: 1, pageSize: 25, total: poems.length },
    },
  },
});

/** The draft under edit: poem 2 and poem 4, with 19 deleted out of it long ago. */
const poemsDraft = () =>
  poemsFileAt(DRAFT_TIMESTAMP, [
    poemItem(2, "Cheese", "the poem the editor keeps", 10),
    poemItem(4, "The Carpal Tunnel", "the body this page holds", 40),
  ]);

/** A saved version of the same key, holding one entry this draft no longer has. */
const poemsSnapshot = () =>
  poemsFileAt(SNAPSHOT_TIMESTAMP, [
    poemItem(2, "Cheese", "the poem the editor keeps", 10),
    poemItem(4, "The Carpal Tunnel", "the body an older editor wrote", 40),
    poemItem(19, "The Deleted Poem", "the entry this draft lost", 90),
  ]);

const landingSection = (
  id: number,
  title: string,
  description: string,
  link: string,
) => ({
  id,
  attributes: { title, description, link, image: null },
});

const landingFileAt = (timestamp: number, sections: unknown[]) => ({
  name: "landing",
  timestamp,
  data: {
    id: 1,
    meta: { pagination: { total: sections.length } },
    data: [
      {
        id: 1,
        attributes: {
          title: "Card and Board",
          createdAt: "2019-01-01T00:00:00.000Z",
          updatedAt: "2019-01-01T00:00:00.000Z",
          order: "asc",
          publishedAt: null,
          page_details: {
            id: 7,
            docId: "page-details-doc",
            data: sections,
          },
        },
      },
    ],
  },
});

const landingDraft = () =>
  landingFileAt(DRAFT_TIMESTAMP, [
    landingSection(6, "Poems", "Read my poems.", "/poems"),
    landingSection(
      7,
      "The Quintuplapus",
      "Look at the panels.",
      "/the-quintuplapus/panel-one",
    ),
  ]);

const landingSnapshot = () =>
  landingFileAt(SNAPSHOT_TIMESTAMP, [
    landingSection(
      6,
      "Poems",
      "The description a saved version held.",
      "/poems",
    ),
  ]);

const storeState: StoreState = {
  draftText: {
    poems: JSON.stringify(poemsDraft()),
    landing: JSON.stringify(landingDraft()),
  },
  baselined: {},
  snapshotText: {
    poems: JSON.stringify(poemsSnapshot()),
    landing: JSON.stringify(landingSnapshot()),
  },
  history: {
    poems: [
      { timestamp: DRAFT_TIMESTAMP, scope: "draft" },
      { timestamp: SNAPSHOT_TIMESTAMP, scope: "legacy" },
    ],
    landing: [
      { timestamp: DRAFT_TIMESTAMP, scope: "draft" },
      { timestamp: SNAPSHOT_TIMESTAMP, scope: "legacy" },
    ],
  },
  calls: [],
  writes: [],
};

const resetStoreState = () => {
  storeState.draftText = {
    poems: JSON.stringify(poemsDraft()),
    landing: JSON.stringify(landingDraft()),
  };
  storeState.snapshotText = {
    poems: JSON.stringify(poemsSnapshot()),
    landing: JSON.stringify(landingSnapshot()),
  };
  storeState.baselined = {};
  storeState.calls.length = 0;
  storeState.writes.length = 0;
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

// Every resource module builds its store once, at module-load time, out of this one function - which is why
// the fake has to outlive the load rather than be made afresh per test.
vi.mock("#lib/content.server", async () => {
  const actual = await vi.importActual<typeof import("#lib/content.server")>(
    "#lib/content.server",
  );

  return {
    ...actual,
    contentDataStore: () => makeStateStore(storeState),
  };
});

vi.mock("#lib/editing/core/session.server", () => ({
  requireEditorAccess: vi.fn(),
  isEditorUnlockedForRequest: vi.fn(() => true),
}));

describe("a refused save and a refused restore leave the drafts exactly as they were", () => {
  const POEMS_PATH = "poems/edit/4/the-carpal-tunnel";
  const LANDING_PATH = "landing/edit/6/poems";

  const poemsPage = async () =>
    (await import("../../src/routes/poems/edit/[...pid]/+page.server")) as PageServer;
  const landingPage = async () =>
    (await import("../../src/routes/landing/edit/[...sid]/+page.server")) as PageServer;

  const runOn = async (
    page: PageServer,
    action: "save" | "restore",
    fields: Record<string, string>,
    path: string,
  ) =>
    settled(() =>
      page.actions[action]({
        cookies: fakeCookies(),
        request: { formData: async () => formOf(fields) },
        url: new URL(`http://localhost/${path}`),
      } as never),
    );

  const poemsAction = (
    action: "save" | "restore",
    fields: Record<string, string>,
  ) => poemsPage().then((page) => runOn(page, action, fields, POEMS_PATH));
  const landingAction = (
    action: "save" | "restore",
    fields: Record<string, string>,
  ) => landingPage().then((page) => runOn(page, action, fields, LANDING_PATH));

  /** The draft these tests start from, read back out of the store exactly as it was filed. */
  const storedPoemsDraft = () => storeState.draftText.poems;
  const storedLandingDraft = () => storeState.draftText.landing;

  const bodyOf = (file: unknown, id: number) =>
    (
      file as {
        data: { data: Array<{ id: number; attributes: { body: string } }> };
      }
    ).data.data.find((item) => item.id === id)?.attributes.body;

  const idsOf = (file: unknown) =>
    (file as { data: { data: Array<{ id: number }> } }).data.data.map(
      (item) => item.id,
    );

  beforeEach(() => {
    vi.resetModules();
    resetStoreState();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("hands every form on an editor page the stamp of the draft that page was built from", async () => {
    const poems = await poemsPage();
    const landing = await landingPage();

    const poemsData = loadResult(
      await poems.load?.({
        cookies: fakeCookies(),
        params: { pid: "4/the-carpal-tunnel" },
        url: new URL(`http://localhost/${POEMS_PATH}`),
      } as never),
    ) as Record<string, unknown>;
    const landingData = loadResult(
      await landing.load?.({
        cookies: fakeCookies(),
        params: { sid: "6" },
        url: new URL(`http://localhost/${LANDING_PATH}`),
      } as never),
    ) as Record<string, unknown>;

    // The number a form will post is the number the page was built out of, and the version picker is given the
    // same number the save form is given: a page that named two different numbers would be a page that could
    // not tell its own forms apart.
    expect(poemsData.draftVersion).toBe(DRAFT_TIMESTAMP);
    expect(landingData.draftVersion).toBe(DRAFT_TIMESTAMP);
    expect((poemsData.restore as { draftVersion: number }).draftVersion).toBe(
      DRAFT_TIMESTAMP,
    );
    expect((landingData.restore as { draftVersion: number }).draftVersion).toBe(
      DRAFT_TIMESTAMP,
    );
  });

  it("refuses an entry-tier save over a draft that had moved without asking the store for anything but that draft", async () => {
    const failure = asFailure(
      await poemsAction("save", {
        id: "4",
        title: "The Carpal Tunnel",
        bodyMarkdown: "A body this page was going to write",
        sortOrder: "40",
        draftVersion: "999",
      }),
    );

    expect(failure.status).toBe(409);
    expect(storeState.calls).toEqual(["readFile:poems:draft"]);
    expect(storeState.writes).toEqual([]);
    // The draft the refusal refused to write over is still the draft, stamp and all, and nothing was filed as
    // a copy of it.
    expect(storedPoemsDraft()).toBe(JSON.stringify(poemsDraft()));
    expect(storeState.baselined.poems).toBeUndefined();
  });

  it("files the draft an accepted save is about to write over, as a copy, before it writes", async () => {
    const redirect = asRedirect(
      await poemsAction("save", {
        id: "4",
        title: "The Carpal Tunnel",
        bodyMarkdown: "A body the editor wrote into this draft",
        sortOrder: "40",
        draftVersion: String(DRAFT_TIMESTAMP),
      }),
    );

    expect(redirect.status).toBe(303);
    // The order the guard's own permission is built on: read the draft, file a copy of it, then write. A save
    // the guard let through is still a save that protects what it replaces.
    expect(storeState.baselined.poems).toBe(JSON.stringify(poemsDraft()));
    expect(storeState.calls).toEqual([
      // The draft is read twice on a save the guard let through: once by the guard, asking what the draft
      // currently is, and once by the seam, reading the draft it is about to merge a single entry into.
      "readFile:poems:draft",
      "readFile:poems:draft",
      "baseline:poems:draft",
      "writeFile:poems:draft",
    ]);

    const written = storeState.writes[0]?.file;

    expect((written as { timestamp: number }).timestamp).toBeGreaterThan(
      DRAFT_TIMESTAMP,
    );
    expect(bodyOf(written, 4)).toBe("A body the editor wrote into this draft");
    // The other entry in the same draft is untouched: a save of one poem is not a save of the file.
    expect(bodyOf(written, 2)).toBe("the poem the editor keeps");
  });

  it("refuses an entry-tier restore of a draft the page was not built from, and asks the store for that draft only", async () => {
    const failure = asFailure(
      await poemsAction("restore", {
        scope: "legacy",
        timestamp: String(SNAPSHOT_TIMESTAMP),
        entryId: "19",
        draftVersion: "999",
      }),
    );

    expect(failure.status).toBe(409);
    // Not the saved version, not a baseline, not a write. The guard's own draft read is the only thing the
    // store was asked for, which is the whole of what a refusal costs.
    expect(storeState.calls).toEqual(["readFile:poems:draft"]);
    expect(storeState.writes).toEqual([]);
    expect(storedPoemsDraft()).toBe(JSON.stringify(poemsDraft()));
  });

  it("lets an entry-tier restore the editor named go on, and protects the draft it wrote over", async () => {
    const redirect = asRedirect(
      await poemsAction("restore", {
        scope: "legacy",
        timestamp: String(SNAPSHOT_TIMESTAMP),
        entryId: "19",
        draftVersion: String(DRAFT_TIMESTAMP),
        overwrite: "true",
      }),
    );

    expect(redirect.status).toBe(303);
    expect(
      storeState.writes.map((write) => `${write.scope}:${write.name}`),
    ).toEqual(["draft:poems"]);

    const restored = storeState.writes[0]?.file;

    // The opt-in is not a licence to write carelessly: the accepted restore still filed the draft it wrote
    // over before it wrote, and it still restores one entry rather than the whole record.
    expect(storeState.baselined.poems).toBe(JSON.stringify(poemsDraft()));
    expect(idsOf(restored)).toEqual([2, 4, 19]);
    expect(bodyOf(restored, 4)).toBe("the body this page holds");
  });

  it("refuses a whole-record save over a draft that had moved without writing anywhere", async () => {
    const failure = asFailure(
      await landingAction("save", {
        id: "6",
        title: "Poems",
        description: "A description this page was going to write.",
        link: "/poems",
        draftVersion: "999",
      }),
    );

    expect(failure.status).toBe(409);
    expect(storeState.calls).toEqual(["readFile:landing:draft"]);
    expect(storeState.writes).toEqual([]);
    expect(storeState.baselined.landing).toBeUndefined();
    expect(storedLandingDraft()).toBe(JSON.stringify(landingDraft()));
  });

  it("refuses a whole-record restore of a draft the page was not built from, and never reads the version it was offered", async () => {
    const failure = asFailure(
      await landingAction("restore", {
        scope: "legacy",
        timestamp: String(SNAPSHOT_TIMESTAMP),
        draftVersion: "999",
      }),
    );

    expect(failure.status).toBe(409);
    expect(storeState.calls).toEqual(["readFile:landing:draft"]);
    expect(storeState.writes).toEqual([]);
    expect(storedLandingDraft()).toBe(JSON.stringify(landingDraft()));
  });
});

// ------------------------------------------------- the seven editor pages, as page servers

/** The draft the store holds in these tests, and the draft a stale page was built from. */
const STORE_TIMESTAMP = 1_794_524_536_985;
const STALE_DRAFT_VERSION = "1794524536000";
const CURRENT_DRAFT_VERSION = String(STORE_TIMESTAMP);

type SpyBag = {
  readFile: Mock;
  saveValue: Mock;
  ensureBaseline: Mock;
  listHistory: Mock;
  readHistory: Mock;
  readSnapshotEntries: Mock;
  readSnapshotRecord: Mock;
  restoreFromSnapshot: Mock;
  releaseFile: Mock;
  deleteValue: Mock;
  persistUpload: Mock;
  replaceImage: Mock;
  deleteMedia: Mock;
  writeFile: Mock;
};

const newSpies = (): SpyBag => ({
  readFile: vi.fn(async () => undefined),
  saveValue: vi.fn(async () => undefined),
  ensureBaseline: vi.fn(async () => false),
  listHistory: vi.fn(async () => []),
  readHistory: vi.fn(async () => undefined),
  readSnapshotEntries: vi.fn(async () => []),
  readSnapshotRecord: vi.fn(async () => undefined),
  restoreFromSnapshot: vi.fn(async () => undefined),
  releaseFile: vi.fn(async () => undefined),
  deleteValue: vi.fn(async () => undefined),
  persistUpload: vi.fn(async () => undefined),
  replaceImage: vi.fn(async () => undefined),
  deleteMedia: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
});

/**
 * The store a route is asked to write through, in spy form.
 *
 * `readFile` reports the draft the store holds; every other function is a hole a route could fall into and
 * that a refusal must not let it fall into. The three that a route may keep a result of answer a record of
 * their own - a write answers with the record it wrote - because these tests are about which holes a route
 * asked about, not about what it wrote into them.
 */
const draftReadingSpies = (spies: SpyBag) => {
  const record = {
    name: "stub",
    timestamp: STORE_TIMESTAMP,
    data: { data: [] },
  };

  return {
    ...spies,
    readFile: spies.readFile.mockResolvedValue(record),
    saveValue: spies.saveValue.mockResolvedValue(record),
    writeFile: spies.writeFile.mockResolvedValue(record),
    restoreFromSnapshot: spies.restoreFromSnapshot.mockResolvedValue(record),
  };
};

/** Wire one resource server module's own export names onto one spy bag. */
const mockServerModule = (
  path: string,
  spies: SpyBag,
  exportNames: Partial<Record<keyof SpyBag, string>>,
) =>
  vi.doMock(path, () =>
    Object.fromEntries(
      Object.entries(exportNames).map(([role, exportName]) => [
        exportName,
        spies[role as keyof SpyBag],
      ]),
    ),
  );

const mockSession = () =>
  vi.doMock("#lib/editing/core/session.server", () => ({
    requireEditorAccess: vi.fn(),
    isEditorUnlockedForRequest: vi.fn(() => true),
  }));

type PageServer = {
  load?: (input: never) => Promise<unknown>;
  actions: Record<string, (input: never) => Promise<unknown>>;
};

type KeyCase = {
  /** The content-key name the store knows this record by. */
  key: string;
  /** Where the editor page sits, so an action's URL is a real one. */
  editorPath: string;
  /** Fields that pass this route's own validation, before the guard is reached. */
  saveForm: Record<string, string>;
  /** Fields the restore picker posts, before the guard is reached. */
  restoreForm: Record<string, string>;
  importPage: () => Promise<PageServer>;
  /** Does this case's `vi.doMock` wiring and answers the spy bag the tests then read. */
  mock: () => SpyBag;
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

const formOf = (fields: Record<string, string>) => {
  const formData = new FormData();

  Object.entries(fields).forEach(([name, value]) => formData.set(name, value));

  return formData;
};

const runAction = async (
  page: PageServer,
  action: "save" | "restore",
  caseKey: KeyCase,
  fields: Record<string, string>,
  search = "",
) =>
  settled(() =>
    page.actions[action]({
      cookies: fakeCookies(),
      request: { formData: async () => formOf(fields) },
      url: new URL(`http://localhost${caseKey.editorPath}${search}`),
    } as never),
  );

/** Everything a route was asked to do, and did. */
const askedOfStore = (spies: SpyBag) =>
  Object.entries(spies)
    .filter(([, spy]) => spy.mock.calls.length > 0)
    .map(([role]) => role);

const WEB_EDITOR_VALUE = {
  pageId: 12,
  pageTitle: "Web Experience",
  introId: 3,
  introTitle: "The Web Experience",
  introBodyMarkdown: "Something to click on.",
  entries: [
    {
      id: 5,
      title: "Souljuicer",
      bodyMarkdown: "A body an editor wrote",
      primaryLink: "https://example.com/soul",
      secondaryLink: null,
      sortOrder: 15,
    },
  ],
};

const QUINTUPLAPUS_EDITOR_VALUE = {
  categoryId: 2,
  categoryTitle: "Drawings",
  entries: [
    {
      id: 5,
      title: "Panel Five",
      description: "The panel under edit",
      createdDate: "2024-01-01T00:00:00.000Z",
      medium: "Ink",
      sortOrder: 15,
      imageUrl: null,
    },
  ],
};

const SOULJUICER_EDITOR_VALUE = {
  entries: [
    {
      id: 5,
      title: "Souljuicer Five",
      createdDate: "2024-01-01T00:00:00.000Z",
      medium: "Screenprint",
      description: "The print under edit",
      sortOrder: 15,
      imageUrl: null,
    },
  ],
};

const keyCases: KeyCase[] = [
  {
    key: "poems",
    editorPath: "/poems/edit/4/the-carpal-tunnel",
    saveForm: {
      id: "4",
      title: "The Carpal Tunnel",
      bodyMarkdown: "A body the editor is writing",
      sortOrder: "20",
    },
    restoreForm: { scope: "legacy", timestamp: "700", entryId: "4" },
    importPage: async () =>
      (await import("../../src/routes/poems/edit/[...pid]/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      mockServerModule("#lib/editing/resources/poems/poems.server", spies, {
        readFile: "readPoemsFile",
        saveValue: "savePoemEditorValue",
        ensureBaseline: "ensurePoemsBaselineSnapshot",
        listHistory: "listPoemEditorHistoryVersions",
        readSnapshotEntries: "readPoemEditorSnapshotEntries",
        restoreFromSnapshot: "restorePoemEditorEntryFromSnapshot",
        releaseFile: "releasePoemsFile",
        deleteValue: "deletePoemEditorValue",
      });

      return spies;
    },
  },
  {
    key: "web-experience",
    editorPath: "/web-experience/edit/5/souljuicer",
    saveForm: {
      kind: "entry",
      id: "5",
      title: "Souljuicer",
      bodyMarkdown: "A body the editor is writing",
      primaryLink: "https://example.com/soul",
      secondaryLink: "",
      sortOrder: "15",
    },
    restoreForm: { scope: "legacy", timestamp: "700", entryId: "5" },
    importPage: async () =>
      (await import("../../src/routes/web-experience/edit/[...wid]/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      // The editor value this page reads its form into is replaced, and only that: the parse, the merge and
      // the target selection stay real, so the form fields below are the route's own contract.
      vi.doMock(
        "#lib/editing/resources/web-experience/web-experience",
        async () => {
          const actual = await vi.importActual<Record<string, unknown>>(
            "#lib/editing/resources/web-experience/web-experience",
          );

          return {
            ...actual,
            toWebExperienceEditorValue: () => WEB_EDITOR_VALUE,
          };
        },
      );
      mockServerModule(
        "#lib/editing/resources/web-experience/web-experience.server",
        spies,
        {
          readFile: "readWebExperienceFile",
          saveValue: "saveWebExperienceEditorValue",
          ensureBaseline: "ensureWebExperienceBaselineSnapshot",
          listHistory: "listWebExperienceEditorHistoryVersions",
          readSnapshotEntries: "readWebExperienceEditorSnapshotEntries",
          restoreFromSnapshot: "restoreWebExperienceEditorEntryFromSnapshot",
          deleteValue: "deleteWebExperienceEntry",
          persistUpload: "persistWebExperienceUpload",
          deleteMedia: "deleteWebExperienceMedia",
          writeFile: "writeWebExperienceFile",
        },
      );

      return spies;
    },
  },
  {
    key: "the-quintuplapus",
    editorPath: "/the-quintuplapus/edit/5/panel-five",
    saveForm: {
      id: "5",
      categoryTitle: "Drawings",
      title: "Panel Five",
      description: "A description the editor is writing",
      createdDate: "2024-01-01T00:00:00.000Z",
      medium: "Ink",
      sortOrder: "15",
    },
    restoreForm: { scope: "legacy", timestamp: "700", entryId: "5" },
    importPage: async () =>
      (await import("../../src/routes/the-quintuplapus/edit/[...aid]/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      vi.doMock(
        "#lib/editing/resources/quintuplapus/quintuplapus",
        async () => {
          const actual = await vi.importActual<Record<string, unknown>>(
            "#lib/editing/resources/quintuplapus/quintuplapus",
          );

          return {
            ...actual,
            toQuintuplapusEditorValue: () => QUINTUPLAPUS_EDITOR_VALUE,
          };
        },
      );
      mockServerModule(
        "#lib/editing/resources/quintuplapus/quintuplapus.server",
        spies,
        {
          readFile: "readQuintuplapusFile",
          saveValue: "saveQuintuplapusEditorValue",
          ensureBaseline: "ensureQuintuplapusBaselineSnapshot",
          listHistory: "listQuintuplapusEditorHistoryVersions",
          readSnapshotEntries: "readQuintuplapusEditorSnapshotEntries",
          restoreFromSnapshot: "restoreQuintuplapusEditorEntryFromSnapshot",
          deleteValue: "deleteQuintuplapusEntry",
          persistUpload: "persistQuintuplapusUpload",
          replaceImage: "replaceQuintuplapusEntryImage",
        },
      );

      return spies;
    },
  },
  {
    key: "the-souljuicer",
    editorPath: "/the-souljuicer/edit/5/souljuicer-five",
    saveForm: {
      id: "5",
      title: "Souljuicer Five",
      createdDate: "2024-01-01T00:00:00.000Z",
      medium: "Screenprint",
      description: "A description the editor is writing",
      sortOrder: "15",
    },
    restoreForm: { scope: "legacy", timestamp: "700", entryId: "5" },
    importPage: async () =>
      (await import("../../src/routes/the-souljuicer/edit/[...aid]/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      vi.doMock("#lib/editing/resources/souljuicer/souljuicer", async () => {
        const actual = await vi.importActual<Record<string, unknown>>(
          "#lib/editing/resources/souljuicer/souljuicer",
        );

        return {
          ...actual,
          toSouljuicerEditorValue: () => SOULJUICER_EDITOR_VALUE,
        };
      });
      mockServerModule(
        "#lib/editing/resources/souljuicer/souljuicer.server",
        spies,
        {
          readFile: "readSouljuicerFile",
          saveValue: "saveSouljuicerEditorValue",
          ensureBaseline: "ensureSouljuicerBaselineSnapshot",
          listHistory: "listSouljuicerEditorHistoryVersions",
          readSnapshotEntries: "readSouljuicerEditorSnapshotEntries",
          restoreFromSnapshot: "restoreSouljuicerEditorEntryFromSnapshot",
          deleteValue: "deleteSouljuicerEntry",
          persistUpload: "persistSouljuicerUpload",
          replaceImage: "replaceSouljuicerEntryImage",
        },
      );

      return spies;
    },
  },
  {
    key: "landing",
    editorPath: "/landing/edit/6/poems",
    saveForm: {
      id: "6",
      title: "Poems",
      description: "Read my poems.",
      link: "/poems",
    },
    restoreForm: { scope: "legacy", timestamp: "700" },
    importPage: async () =>
      (await import("../../src/routes/landing/edit/[...sid]/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      mockServerModule("#lib/editing/resources/landing/landing.server", spies, {
        readFile: "readLandingFile",
        saveValue: "saveLandingSectionEditorValue",
        ensureBaseline: "ensureLandingBaselineSnapshot",
        listHistory: "listLandingEditorHistoryVersions",
        readSnapshotRecord: "readLandingEditorSnapshotRecord",
        restoreFromSnapshot: "restoreLandingRecordFromSnapshot",
      });

      return spies;
    },
  },
  {
    key: "layout",
    editorPath: "/layout/edit",
    saveForm: {
      title: "Card and Board",
      logoUrl: "https://cdn.example.com/logo.png",
    },
    restoreForm: { scope: "legacy", timestamp: "700" },
    importPage: async () =>
      (await import("../../src/routes/layout/edit/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      mockServerModule("#lib/editing/resources/layout/layout.server", spies, {
        readFile: "readLayoutFile",
        saveValue: "saveLayoutEditorValue",
        ensureBaseline: "ensureLayoutBaselineSnapshot",
        listHistory: "listLayoutEditorHistoryVersions",
        readSnapshotRecord: "readLayoutEditorSnapshotRecord",
        restoreFromSnapshot: "restoreLayoutRecordFromSnapshot",
      });

      return spies;
    },
  },
  {
    key: "terms-of-service",
    editorPath: "/terms-of-service/edit",
    saveForm: { title: "Terms of Service", bodyMarkdown: "No model training." },
    restoreForm: { scope: "legacy", timestamp: "700" },
    importPage: async () =>
      (await import("../../src/routes/terms-of-service/edit/+page.server")) as PageServer,
    mock: () => {
      const spies = draftReadingSpies(newSpies());

      mockSession();
      mockServerModule(
        "#lib/editing/resources/terms-of-service/terms-of-service.server",
        spies,
        {
          readFile: "readTermsOfServiceFile",
          saveValue: "saveTermsOfServiceEditorValue",
          ensureBaseline: "ensureTermsOfServiceBaselineSnapshot",
          listHistory: "listTermsOfServiceEditorHistoryVersions",
          readSnapshotRecord: "readTermsOfServiceEditorSnapshotRecord",
          restoreFromSnapshot: "restoreTermsOfServiceRecordFromSnapshot",
        },
      );

      return spies;
    },
  },
];

describe("each editor page refuses to write over a draft it was not built from", () => {
  keyCases.forEach((caseKey) => {
    describe(`${caseKey.key}`, () => {
      let spies: SpyBag;
      let page: PageServer;

      beforeEach(async () => {
        vi.resetModules();
        spies = caseKey.mock();
        page = await caseKey.importPage();
      });

      afterEach(() => {
        vi.resetModules();
      });

      it("refuses a save that names a draft the store does not hold, and asks the store for nothing else", async () => {
        const failure = asFailure(
          await runAction(page, "save", caseKey, {
            ...caseKey.saveForm,
            draftVersion: STALE_DRAFT_VERSION,
          }),
        );

        expect(failure.status).toBe(409);
        expect(failure.data).toMatchObject({
          action: "save",
          conflict: true,
        });
        expect(failure.data.message).toContain(
          "no longer the draft the store holds",
        );
        // The editor's own text comes back with the refusal: what was refused was the write, not the typing.
        expect(failure.data.values).toBeTruthy();
        // Nothing was written, nothing was baselined, nothing was uploaded, and the only thing the store was
        // asked for is the draft the guard needed in order to compare.
        expect(askedOfStore(spies)).toEqual(["readFile"]);
      });

      it("refuses a save that names no draft at all, because a form that did not name its draft saw none", async () => {
        const failure = asFailure(
          await runAction(page, "save", caseKey, { ...caseKey.saveForm }),
        );

        expect(failure.status).toBe(409);
        expect(failure.data.conflict).toBe(true);
        expect(askedOfStore(spies)).toEqual(["readFile"]);
      });

      it("lets a save through when the draft it names is the draft the store holds", async () => {
        const redirect = asRedirect(
          await runAction(page, "save", caseKey, {
            ...caseKey.saveForm,
            draftVersion: CURRENT_DRAFT_VERSION,
          }),
        );

        expect(redirect.status).toBe(303);
        expect(spies.saveValue).toHaveBeenCalled();
      });

      it("lets the editor overwrite on purpose, but only with the field the opt-in posts", async () => {
        const redirect = asRedirect(
          await runAction(page, "save", caseKey, {
            ...caseKey.saveForm,
            draftVersion: STALE_DRAFT_VERSION,
            overwrite: "true",
          }),
        );

        expect(redirect.status).toBe(303);
        expect(spies.saveValue).toHaveBeenCalled();
      });

      it("refuses a save whose overwrite was named in the address rather than in the form", async () => {
        // Every one of these actions is a POST, and the guard reads the posted form. A link, a bookmark or a
        // form built in a dev tools panel is not a form the editor submitted from this page.
        const failure = asFailure(
          await runAction(
            page,
            "save",
            caseKey,
            { ...caseKey.saveForm, draftVersion: STALE_DRAFT_VERSION },
            "?overwrite=true",
          ),
        );

        expect(failure.status).toBe(409);
        expect(askedOfStore(spies)).toEqual(["readFile"]);
      });

      it("refuses a restore of the draft the page was not built from, and never reaches the restore seam", async () => {
        const failure = asFailure(
          await runAction(page, "restore", caseKey, {
            ...caseKey.restoreForm,
            draftVersion: STALE_DRAFT_VERSION,
          }),
        );

        expect(failure.status).toBe(409);
        expect(failure.data).toMatchObject({
          action: "restore",
          conflict: true,
        });
        expect(failure.data.message).toContain("Nothing was restored");
        // The seam is what files a copy of the draft it is about to write over. A refused restore is one the
        // seam was never asked to run, so no version was read, no copy was filed and nothing was written.
        expect(askedOfStore(spies)).toEqual(["readFile"]);
      });

      it("refuses a restore that names no draft, and writes nothing when it does", async () => {
        const failure = asFailure(
          await runAction(page, "restore", caseKey, { ...caseKey.restoreForm }),
        );

        expect(failure.status).toBe(409);
        expect(askedOfStore(spies)).toEqual(["readFile"]);
      });

      it("still refuses a restore whose overwrite came only from the address", async () => {
        const failure = asFailure(
          await runAction(
            page,
            "restore",
            caseKey,
            { ...caseKey.restoreForm, draftVersion: STALE_DRAFT_VERSION },
            `?overwrite=${encodeURIComponent("true")}`,
          ),
        );

        expect(failure.status).toBe(409);
        expect(askedOfStore(spies)).toEqual(["readFile"]);
      });
    });
  });
});

// ------------- the forms these pages write the draft through, and the guard they navigate with

/**
 * The last part of this card is a claim about the pages rather than a rule of the guard, and it has two shapes.
 *
 * The form claim is read out of the wiring: which form a control sits inside, which element is bound to the
 * shell that saves-and-then-navigates, and which function a restore link hands its path to are facts a reader
 * cannot get from behaviour alone, and the guard only works where a form posts the number.
 *
 * The navigation claim is mounted, because it is behaviour: the card says use the dirty guard the editor pages
 * already have rather than build a second one, so this test mounts the real guard in `EditorShell.svelte` and
 * runs a restore path through it.
 */
const EDITOR_PAGE_SOURCES = [
  "src/routes/poems/edit/[...pid]/+page.svelte",
  "src/routes/web-experience/edit/[...wid]/+page.svelte",
  "src/routes/the-quintuplapus/edit/[...aid]/+page.svelte",
  "src/routes/the-souljuicer/edit/[...aid]/+page.svelte",
  "src/routes/landing/edit/[...sid]/+page.svelte",
  "src/routes/layout/edit/+page.svelte",
  "src/routes/terms-of-service/edit/+page.svelte",
];

const EDITOR_PANE_SOURCES = [
  "src/routes/poems/edit/_components/EditPane.svelte",
  "src/routes/web-experience/edit/_components/EditPane.svelte",
  "src/routes/the-quintuplapus/edit/_components/EditPane.svelte",
  "src/routes/the-souljuicer/edit/_components/EditPane.svelte",
  "src/routes/landing/edit/_components/EditPane.svelte",
  "src/routes/layout/edit/_components/EditPane.svelte",
  "src/routes/terms-of-service/edit/_components/EditPane.svelte",
];

/** Sources are read as they are on disk: a card about wiring is answered by the wiring, not by a summary of it. */
const repoFile = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

const countOf = (haystack: string, needle: string) =>
  haystack.split(needle).length - 1;

/**
 * The span of a screen's save form: from the form action it saves through to the next form it opens, if any.
 *
 * A guard component sitting anywhere else on the screen would post its fields to a different form, and the
 * action that reads them would never see them.
 */
const saveFormSpan = (source: string) => {
  const start = source.indexOf("?/save");
  const next = source.indexOf("<form", start + 1);

  return {
    start,
    end: next === -1 ? source.length : next,
  };
};

describe("every form these pages write the draft through carries the number", () => {
  it("names one save form per screen, and puts the guard inside it", () => {
    EDITOR_PANE_SOURCES.forEach((path) => {
      const source = repoFile(path);
      const span = saveFormSpan(source);

      expect(countOf(source, "?/save"), path).toBe(1);
      expect(countOf(source, "<DraftGuard"), path).toBe(1);
      expect(source.slice(span.start, span.end), path).toContain("<DraftGuard");
    });
  });

  it("keeps the delete control inside the same form, so a delete posts the number too", () => {
    EDITOR_PANE_SOURCES.filter((path) =>
      repoFile(path).includes("?/delete"),
    ).forEach((path) => {
      const source = repoFile(path);
      const span = saveFormSpan(source);
      const deleteAt = source.indexOf("?/delete");

      // The delete button is a `formaction` on the save form rather than a form of its own, which is how it
      // comes by the same hidden field the save posts.
      expect(deleteAt, path).toBeGreaterThan(span.start);
      expect(deleteAt, path).toBeLessThan(span.end);
    });
  });

  it("leaves the release form out of it, because releasing is not a draft this page was asked to write over", () => {
    const poemsPane = repoFile(
      "src/routes/poems/edit/_components/EditPane.svelte",
    );
    const span = saveFormSpan(poemsPane);

    expect(poemsPane.indexOf("?/release")).toBeGreaterThan(-1);
    // The poems screen opens a second form, for release, and the guard is not inside it: a release copies the
    // draft into the published tier, which is a different promise from writing over a draft the editor was
    // never shown, and it has its own rules for who may be asked to do it.
    expect(poemsPane.slice(span.end)).toContain("?/release");
    expect(poemsPane.slice(span.end)).not.toContain("<DraftGuard");
    expect(countOf(poemsPane, "<form")).toBe(2);
  });

  it("binds one form element to both the shell and the form, so a save-then-navigate is this save", () => {
    EDITOR_PAGE_SOURCES.forEach((pagePath, index) => {
      const panePath = EDITOR_PANE_SOURCES[index];
      const pageSource = repoFile(pagePath);
      const paneSource = repoFile(panePath);

      // The same element, in the same name, in both places: the shell's way out of a dirty navigation is to
      // submit the form it was handed, and the form it was handed is the one carrying the number.
      expect(paneSource, panePath).toContain("bind:this={formElement}");
      expect(
        countOf(pageSource, "bind:formElement={saveAndContinueForm}"),
        pagePath,
      ).toBe(2);
    });
  });

  it("hands the restore link to the shell guard, and keeps no second dirty guard of its own", () => {
    EDITOR_PAGE_SOURCES.forEach((path) => {
      const pageSource = repoFile(path);

      // The restore link is a real link, and its path is handed to the function the shell made: which is the
      // dirty guard this card was told to use, not a new one.
      expect(pageSource, path).toContain(
        "requestNavigation(data.restore.href)",
      );
      expect(pageSource, path).toContain("isDirty={dirty}");
      expect(pageSource, path).not.toContain("beforeNavigate");
    });
  });

  it("keeps the dirty guard itself in the shell, where every editor page already meets it", () => {
    const shell = repoFile("src/lib/editing/core/EditorShell.svelte");

    expect(shell).toContain("beforeNavigate(");
    expect(shell).toContain("requestNavigation");
    expect(shell).toContain("navigation.cancel()");
    // The way out of a dirty navigation this card depends on: save first, through the one form the page bound
    // to the shell, then move. That form is the form carrying the number.
    expect(shell).toContain("formElement.requestSubmit()");
  });
});

describe("the dirty guard an editor page already has, running over a restore path", () => {
  const RESTORE_HREF =
    "/poems/edit/4/the-carpal-tunnel?restore=700&scope=legacy";

  /**
   * `Shell.svelte` mounts its sidebar with a 300ms global fade, and happy-dom rejects an animation that is
   * cancelled mid-flight. Letting the transition finish before the component is torn down is what keeps that
   * machinery quiet: the tests below are about the guard, not about the shell's animation setup.
   */
  const settleTransitions = () => new Promise((done) => setTimeout(done, 400));

  const shellGuards = () =>
    vi
      .mocked(beforeNavigate)
      .mock.calls.map(
        ([callback]) => callback as (navigation: unknown) => void,
      );

  /** The navigation object a SvelteKit router hands the guard, in the shape it hands it. */
  const fakeRestoreNavigation = () => ({
    type: "link",
    to: {
      url: new URL(`http://localhost${RESTORE_HREF}`),
      route: { id: "/poems/edit/[...pid]" },
    },
    cancel: vi.fn(),
    redirect: vi.fn(),
    state: {},
    navigationElement: null,
    navigate: vi.fn(),
  });

  const mountShell = async (isDirty: boolean) => {
    vi.mocked(beforeNavigate).mockClear();

    const rendered = render(EditorShell, {
      activeTitle: "Poems",
      defaultHeadline: "Poems",
      editorTitle: "Edit poem 4",
      editorDescription: "The poem under edit.",
      savedTitle: "Saved",
      isDirty,
    });

    const guards = shellGuards();
    const guard = guards[0];

    if (!guard) {
      throw new Error("the shell registered no beforeNavigate guard");
    }

    return { ...rendered, guard };
  };

  it("stops a restore navigation when the editor has work in the form, and says what it stopped", async () => {
    const { guard, unmount } = await mountShell(true);
    const navigation = fakeRestoreNavigation();

    await act(async () => {
      guard(navigation);
    });

    expect(navigation.cancel).toHaveBeenCalled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    // The guard offers the way through that keeps this card standing: save first, through the form that
    // carries the number, then move to the version the picker was offering.
    expect(screen.getByText("Save and continue")).toBeInTheDocument();
    expect(vi.mocked(goto)).not.toHaveBeenCalled();

    await settleTransitions();
    unmount();
  });

  it("lets the same restore path through when nothing is in the form", async () => {
    const { guard, unmount } = await mountShell(false);
    const navigation = fakeRestoreNavigation();

    await act(async () => {
      guard(navigation);
    });

    // An editor with nothing at stake is not stopped at the restore link: the guard is a guard against losing
    // work, not a wall built around the version picker.
    expect(navigation.cancel).not.toHaveBeenCalled();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    await settleTransitions();
    unmount();
  });

  it("keeps the path the link was aiming at, and takes the editor there when the editor agrees to leave", async () => {
    const { guard, unmount } = await mountShell(true);
    const navigation = fakeRestoreNavigation();

    await act(async () => {
      guard(navigation);
    });
    await fireEvent.click(screen.getByText("Leave"));

    expect(vi.mocked(goto)).toHaveBeenCalledWith(RESTORE_HREF);
    expect(navigation.cancel).toHaveBeenCalled();

    await settleTransitions();
    unmount();
  });
});

describe("the opt-in a refused restore hands back to the editor", () => {
  const VERSION = {
    timestamp: 700,
    scope: "legacy",
    dateLabel: "1 January 2024 at 00:00",
    tierLabel: "(pre-S3 copy)",
    href: "/poems/edit/4/the-carpal-tunnel?restore=700&scope=legacy",
  };

  const EDITOR_PATH = "/poems/edit/4/the-carpal-tunnel";

  /** Svelte option names are also this dialog's props, so the props have to be nested for render to tell them apart. */
  const renderDialog = (props: Record<string, unknown>) =>
    render(HistoryDialog, { props: props as never });

  const commonProps = {
    open: true,
    versions: [VERSION],
    actionHref: `${EDITOR_PATH}?/restore`,
    versionsHref: `${EDITOR_PATH}?restore=1`,
    closeHref: EDITOR_PATH,
    draftVersion: 1000,
  };

  const restoreForms = () =>
    Array.from(
      document.querySelectorAll("form.restore-form"),
    ) as HTMLFormElement[];

  it("carries no opt-in of any kind in a version picker that was not refused", () => {
    renderDialog({
      ...commonProps,
      target: {
        ...VERSION,
        entries: [{ id: 19, title: "The deleted poem", willReplace: false }],
      },
    });

    const form = restoreForms()[0];

    expect(form).toBeDefined();
    expect(form.querySelector('input[name="draftVersion"]')).not.toBeNull();
    expect(form.querySelector('input[name="overwrite"]')).toBeNull();
  });

  it("hands every entry restore form the box to tick when that restore was refused", () => {
    renderDialog({
      ...commonProps,
      restoreConflict: true,
      target: {
        ...VERSION,
        entries: [
          { id: 4, title: "The poem in the draft", willReplace: true },
          { id: 19, title: "The deleted poem", willReplace: false },
        ],
      },
    });

    expect(
      screen.getAllByText("Restore over the newer draft, on purpose").length,
    ).toBeGreaterThan(0);

    const tickable = restoreForms().filter(
      (form) => form.querySelector('input[name="overwrite"]') !== null,
    );

    // Every entry this picker will restore is aimed by its own form, so each of them needs the opt-in inside
    // it: a box sitting outside the forms would post to none of them.
    expect(tickable.length).toBe(2);
    tickable.forEach((form) => {
      const box = form.querySelector<HTMLInputElement>(
        'input[name="overwrite"]',
      );

      expect(box?.getAttribute("type")).toBe("checkbox");
      expect(box?.value).toBe("true");
      expect(box?.checked).toBe(false);
      expect(form.querySelector('input[name="draftVersion"]')).not.toBeNull();
    });
  });

  it("hands the whole record restore form the box to tick when that restore was refused", () => {
    renderDialog({
      ...commonProps,
      restoreConflict: true,
      wholeRecordNoun: "home page",
      record: {
        scope: "legacy",
        timestamp: 700,
        dateLabel: "1 January 2024 at 00:00",
        tierLabel: "(pre-S3 copy)",
        comparison: "The version held one section; the draft holds two.",
        items: [{ label: "Poems", value: "Read my poems." }],
      },
    });

    const form = restoreForms()[0];
    const box = form?.querySelector<HTMLInputElement>(
      'input[name="overwrite"]',
    );

    expect(box?.getAttribute("type")).toBe("checkbox");
    expect(box?.value).toBe("true");
    expect(box?.checked).toBe(false);
    expect(form.querySelector('input[name="draftVersion"]')).not.toBeNull();
  });
});
