import { describe, expect, it } from "vitest";

// Pure functions only: nothing in this file opens a connection, and no test here may ever
// construct an S3Client or send a command. The bucket half of the script runs under
// `invokedDirectly`, which importing this file never trips.
import {
  DEFAULT_PROMOTE_FROM,
  DEFAULT_PROMOTE_TO,
  applyGate,
  buildPromotePlan,
  dryRunClosingLine,
  historyTargetKeyFor,
  inspectSourceBody,
  liveKeyFor,
  parseArgs,
  planHistoryPromotion,
} from "../../scripts/s3/promote-content.mjs";
import { CONTENT_KEY_NAMES } from "../../scripts/s3/upload-history.mjs";

const LIVE_BODY = '{"title":"a landing","data":{"ok":true}}';

/** The seven-key fixture the plan builder expects: every source present, every target absent. */
type KeySides = {
  source: { body: string } | null;
  target: { body: string } | null;
};

const sevenKeyEntries = (overrides: Record<string, Partial<KeySides>> = {}) =>
  CONTENT_KEY_NAMES.map((name) => ({
    name,
    source: { body: LIVE_BODY },
    target: null,
    ...overrides[name],
  }));

describe("parseArgs", () => {
  it("defaults to dev-data/ -> data/, reading CONTENT_S3_PREFIX for the from root first", () => {
    const parsed = parseArgs([], { CONTENT_S3_PREFIX: "dev-data" });

    expect(parsed.from).toBe("dev-data");
    expect(parsed.to).toBe(DEFAULT_PROMOTE_TO);
    expect(parsed.to).toBe("data");
    expect(parsed.fromSource).toBe("CONTENT_S3_PREFIX");
    expect(parsed.toSource).toMatch(/default root/);
  });

  it("falls back to the dev-data default when CONTENT_S3_PREFIX is unset", () => {
    const parsed = parseArgs([], {});

    expect(parsed.from).toBe(DEFAULT_PROMOTE_FROM);
    expect(parsed.from).toBe("dev-data");
  });

  it("takes --from and --to over the environment", () => {
    const parsed = parseArgs(["--from=staging", "--to=data"], {
      CONTENT_S3_PREFIX: "dev-data",
    });

    expect(parsed.from).toBe("staging");
    expect(parsed.fromSource).toBe("--from");
  });

  it("reads the flags a promote can carry", () => {
    const parsed = parseArgs(["--apply", "--include-history"], {});

    expect(parsed.apply).toBe(true);
    expect(parsed.includeHistory).toBe(true);
    expect(parsed.overwrite).toBe(false);
  });

  it("refuses --overwrite without --apply, the way pull-content does", () => {
    expect(() => parseArgs(["--overwrite"], {})).toThrowError(
      /--overwrite only means something with --apply/,
    );
  });

  it("accepts --overwrite together with --apply", () => {
    const parsed = parseArgs(["--apply", "--overwrite"], {});

    expect(parsed.overwrite).toBe(true);
    expect(parsed.apply).toBe(true);
  });

  it("refuses a root that is not one lowercase path segment", () => {
    expect(() => parseArgs(["--from=Dev-Data"], {})).toThrowError(
      /not a valid root/,
    );
    expect(() => parseArgs(["--to=data/dev"], {})).toThrowError(
      /not a valid root/,
    );
  });

  it("refuses to promote a root onto itself", () => {
    expect(() => parseArgs(["--from=data", "--to=data"], {})).toThrowError(
      /both "data"/,
    );
  });

  it("refuses an unknown option rather than guessing", () => {
    expect(() => parseArgs(["--force"], {})).toThrowError(/Unknown option/);
  });

  it("treats --help as a flag, not an error", () => {
    expect(parseArgs(["--help"], {}).help).toBe(true);
    expect(parseArgs(["-h"], {}).help).toBe(true);
  });
});

describe("liveKeyFor / historyTargetKeyFor", () => {
  it("builds the live key the way createS3DataStore names it", () => {
    expect(liveKeyFor("dev-data", "poems")).toBe("dev-data/live/poems.json");
    expect(liveKeyFor("data", "poems")).toBe("data/live/poems.json");
  });

  it("maps a history key onto the same tier path under the target root", () => {
    expect(
      historyTargetKeyFor(
        "dev-data/history/draft/poems/111.json",
        "dev-data",
        "data",
      ),
    ).toBe("data/history/draft/poems/111.json");
  });

  it("returns null for a key that is not under the source history prefix", () => {
    expect(
      historyTargetKeyFor(
        "data/history/draft/poems/1.json",
        "dev-data",
        "data",
      ),
    ).toBeNull();
    expect(
      historyTargetKeyFor("dev-data/live/poems.json", "dev-data", "data"),
    ).toBeNull();
  });
});

describe("inspectSourceBody - the live-shape check", () => {
  it("accepts a plain-object record", () => {
    expect(inspectSourceBody(LIVE_BODY).ok).toBe(true);
  });

  it("refuses bytes that do not parse as JSON", () => {
    const result = inspectSourceBody("{not json");

    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/does not parse as JSON/);
  });

  it("refuses an array, null or a scalar - a live record is an object", () => {
    expect(inspectSourceBody("[]").ok).toBe(false);
    expect(inspectSourceBody("null").reason).toMatch(/null/);
    expect(inspectSourceBody("42").reason).toMatch(/number/);
    expect(inspectSourceBody("").reason).toMatch(/does not parse/);
  });

  it("reports the byte count either way", () => {
    expect(inspectSourceBody(LIVE_BODY).bytes).toBe(
      Buffer.byteLength(LIVE_BODY),
    );
  });
});

describe("buildPromotePlan", () => {
  it("plans all seven keys in one pass, in the repo's key order", () => {
    const rows = buildPromotePlan(sevenKeyEntries());

    expect(rows).toHaveLength(7);
    expect(rows.map((row) => row.name)).toEqual(CONTENT_KEY_NAMES);
    expect(rows.every((row) => row.verdict === "would-write")).toBe(true);
    expect(rows.every((row) => /absent from the target/.test(row.reason))).toBe(
      true,
    );
  });

  it("calls a byte-identical target identical and plans nothing for it", () => {
    const rows = buildPromotePlan(
      sevenKeyEntries({
        poems: { source: { body: LIVE_BODY }, target: { body: LIVE_BODY } },
      }),
    );
    const poems = rows.find((row) => row.name === "poems");

    expect(poems?.verdict).toBe("identical");
    expect(poems?.reason).toMatch(/byte-identical/);
  });

  it("plans a write when the target differs, naming both byte counts", () => {
    const rows = buildPromotePlan(
      sevenKeyEntries({
        landing: {
          source: { body: LIVE_BODY },
          target: { body: '{"other":true}' },
        },
      }),
    );
    const landing = rows.find((row) => row.name === "landing");

    expect(landing?.verdict).toBe("would-write");
    expect(landing?.targetBytes).toBe(Buffer.byteLength('{"other":true}'));
    expect(landing?.sourceBytes).toBe(Buffer.byteLength(LIVE_BODY));
  });

  it("refuses a key whose source is absent", () => {
    const rows = buildPromotePlan(
      sevenKeyEntries({ layout: { source: null, target: null } }),
    );
    const layout = rows.find((row) => row.name === "layout");

    expect(layout?.verdict).toBe("refused");
    expect(layout?.reason).toMatch(/absent from the source root/);
  });

  it("refuses a key whose source fails the JSON parse or the live-shape check", () => {
    const badJson = buildPromotePlan(
      sevenKeyEntries({ poems: { source: { body: "{oops" }, target: null } }),
    ).find((row) => row.name === "poems");
    const badShape = buildPromotePlan(
      sevenKeyEntries({ poems: { source: { body: "[]" }, target: null } }),
    ).find((row) => row.name === "poems");

    expect(badJson?.verdict).toBe("refused");
    expect(badJson?.reason).toMatch(/does not parse as JSON/);
    expect(badShape?.verdict).toBe("refused");
    expect(badShape?.reason).toMatch(/not the object a live content record is/);
  });

  it("names both keys on every row", () => {
    const row = buildPromotePlan(sevenKeyEntries())[2];

    expect(row.sourceKey).toBe("dev-data/live/poems.json");
    expect(row.targetKey).toBe("data/live/poems.json");
  });
});

describe("planHistoryPromotion - additive by default", () => {
  const sourceKeys = [
    "dev-data/history/draft/poems/111.json",
    "dev-data/history/live/poems/222.json",
    "dev-data/history/draft/landing/333.json",
  ];

  it("plans a write for every source the target does not have", () => {
    const rows = planHistoryPromotion({
      sourceKeys,
      existingTargetKeys: new Set(),
      fromPrefix: "dev-data",
      toPrefix: "data",
    });

    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.verdict === "would-write")).toBe(true);
    expect(rows.map((row) => row.targetKey)).toEqual([
      "data/history/draft/poems/111.json",
      "data/history/live/poems/222.json",
      "data/history/draft/landing/333.json",
    ]);
  });

  it("skips an existing target instead of replacing it", () => {
    const rows = planHistoryPromotion({
      sourceKeys: ["dev-data/history/draft/poems/111.json"],
      existingTargetKeys: new Set(["data/history/draft/poems/111.json"]),
      fromPrefix: "dev-data",
      toPrefix: "data",
    });

    expect(rows[0].verdict).toBe("skipped-exists");
    expect(rows[0].reason).toMatch(/left alone/);
  });

  it("plans an overwrite only when overwrite is passed", () => {
    const rows = planHistoryPromotion({
      sourceKeys: ["dev-data/history/draft/poems/111.json"],
      existingTargetKeys: new Set(["data/history/draft/poems/111.json"]),
      fromPrefix: "dev-data",
      toPrefix: "data",
      overwrite: true,
    });

    expect(rows[0].verdict).toBe("would-overwrite");
  });

  it("refuses a source key that is not under the source history prefix", () => {
    const rows = planHistoryPromotion({
      sourceKeys: ["dev-data/live/poems.json"],
      existingTargetKeys: new Set(),
      fromPrefix: "dev-data",
      toPrefix: "data",
    });

    expect(rows[0].verdict).toBe("refused");
    expect(rows[0].targetKey).toBeNull();
  });
});

describe("applyGate - the all-or-nothing rule", () => {
  it("allows the write when no row is refused", () => {
    const plan = buildPromotePlan(sevenKeyEntries());
    const gate = applyGate(plan, []);

    expect(gate.canWrite).toBe(true);
    expect(gate.refused).toHaveLength(0);
  });

  it("blocks the whole run when a single live key is refused", () => {
    const plan = buildPromotePlan(
      sevenKeyEntries({ landing: { source: null, target: null } }),
    );
    const gate = applyGate(plan, []);

    expect(gate.canWrite).toBe(false);
    expect(gate.refused).toHaveLength(1);
    expect(gate.refused[0].name).toBe("landing");
  });

  it("blocks the run on a refused history row too", () => {
    const plan = buildPromotePlan(sevenKeyEntries());
    const history = planHistoryPromotion({
      sourceKeys: ["stray/poems/1.json"],
      existingTargetKeys: new Set(),
      fromPrefix: "dev-data",
      toPrefix: "data",
    });
    const gate = applyGate(plan, history);

    expect(gate.canWrite).toBe(false);
  });

  it("does not block on identical or skipped-exists rows", () => {
    const plan = buildPromotePlan(
      sevenKeyEntries({
        poems: { source: { body: LIVE_BODY }, target: { body: LIVE_BODY } },
      }),
    );
    const history = planHistoryPromotion({
      sourceKeys: ["dev-data/history/draft/poems/1.json"],
      existingTargetKeys: new Set(["data/history/draft/poems/1.json"]),
      fromPrefix: "dev-data",
      toPrefix: "data",
    });

    expect(applyGate(plan, history).canWrite).toBe(true);
  });
});

describe("the closing line", () => {
  it("reports the counts and says Nothing written", () => {
    const line = dryRunClosingLine({
      wouldWrite: 3,
      identical: 3,
      refused: 1,
      historyPlanned: 2,
      historySkipped: 5,
    });

    expect(line).toMatch(/3 live key\(s\) would be written/);
    expect(line).toMatch(/3 identical/);
    expect(line).toMatch(/1 refused/);
    expect(line).toMatch(/history: 2 would be written, 5 skipped or refused/);
    expect(line).toMatch(/Nothing written\.$/);
  });
});

describe("verdict vocabulary", () => {
  it("uses exactly the verdicts the ticket names, and no others", () => {
    const allowed = new Set([
      "would-write",
      "identical",
      "refused",
      "skipped-exists",
      "would-overwrite",
    ]);
    const seen = new Set<string>();
    const collect = (rows: { verdict: string }[]) =>
      rows.forEach((row) => seen.add(row.verdict));

    collect(buildPromotePlan(sevenKeyEntries()));
    collect(
      buildPromotePlan(
        sevenKeyEntries({
          poems: { source: { body: LIVE_BODY }, target: { body: LIVE_BODY } },
          layout: { source: null, target: null },
        }),
      ),
    );
    collect(
      planHistoryPromotion({
        sourceKeys: ["dev-data/history/draft/poems/1.json"],
        existingTargetKeys: new Set(["data/history/draft/poems/1.json"]),
        fromPrefix: "dev-data",
        toPrefix: "data",
      }),
    );
    collect(
      planHistoryPromotion({
        sourceKeys: ["dev-data/history/draft/poems/1.json"],
        existingTargetKeys: new Set(["data/history/draft/poems/1.json"]),
        fromPrefix: "dev-data",
        toPrefix: "data",
        overwrite: true,
      }),
    );

    expect([...seen].sort()).toEqual([...allowed].sort());
  });
});
