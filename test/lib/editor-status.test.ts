import { describe, expect, it } from "vitest";

import {
  buildEditorStatus,
  type EditorStatusDescriptor,
} from "#lib/editing/core/editorStatus";
import { formatVersionLabel } from "#lib/editing/core/restoreFormat";

const REFUSAL = "Nothing was restored: that version could not be read.";

const entryDescriptor: EditorStatusDescriptor = {
  noun: "Poem",
  deletable: true,
  entryFallback: "a poem",
  refusalMessage: REFUSAL,
};

const wholeRecordDescriptor: EditorStatusDescriptor = {
  noun: "Section",
  deletable: false,
  saved: { title: "Section saved", message: "Home page section saved." },
  refusalMessage: REFUSAL,
  record: { named: "the home page", note: "whole record, every section" },
};

const urlFor = (query: string) =>
  new URL(`https://example.test/poems/edit/1?${query}`);

describe("buildEditorStatus - the action branches", () => {
  it("answers deleted=1 with the noun's deleted pair on a deletable key", () => {
    expect(buildEditorStatus(urlFor("deleted=1"), entryDescriptor)).toEqual({
      title: "Poem deleted",
      message: "Poem deleted.",
    });
  });

  it("ignores deleted=1 on a whole-record key, which has no delete action", () => {
    expect(buildEditorStatus(urlFor("deleted=1"), wholeRecordDescriptor)).toBe(
      null,
    );
  });

  it("answers saved=1 with the noun's saved pair by default", () => {
    expect(buildEditorStatus(urlFor("saved=1"), entryDescriptor)).toEqual({
      title: "Poem saved",
      message: "Poem saved.",
    });
  });

  it("answers saved=1 with the descriptor's override when the wording is not the noun's", () => {
    expect(buildEditorStatus(urlFor("saved=1"), wholeRecordDescriptor)).toEqual(
      { title: "Section saved", message: "Home page section saved." },
    );
  });

  it("answers released=<version> through the released branch when the descriptor has one", () => {
    const descriptor: EditorStatusDescriptor = {
      ...entryDescriptor,
      released: {
        title: "Poems released",
        message: (version) =>
          `The working draft was published to live (version ${version}).`,
      },
    };

    expect(
      buildEditorStatus(urlFor("released=1793775110415"), descriptor),
    ).toEqual({
      title: "Poems released",
      message:
        "The working draft was published to live (version 1793775110415).",
    });
  });

  it("ignores released=<version> on a descriptor without a released branch", () => {
    expect(
      buildEditorStatus(urlFor("released=1793775110415"), entryDescriptor),
    ).toBe(null);
  });

  it("ignores a released=<version> that is not a whole number, like its sibling params", () => {
    const descriptor: EditorStatusDescriptor = {
      ...entryDescriptor,
      released: {
        title: "Poems released",
        message: (version) =>
          `The working draft was published to live (version ${version}).`,
      },
    };

    expect(buildEditorStatus(urlFor("released=not-a-number"), descriptor)).toBe(
      null,
    );
    expect(buildEditorStatus(urlFor("released="), descriptor)).toBe(null);
  });

  it("answers restore-failed with the page's own refusal wording", () => {
    expect(
      buildEditorStatus(urlFor("restore-failed=1"), entryDescriptor),
    ).toEqual({ title: "Nothing restored", message: REFUSAL });
  });

  it("says nothing when no branch matched", () => {
    expect(buildEditorStatus(urlFor(""), entryDescriptor)).toBe(null);
  });
});

describe("buildEditorStatus - the entry-list restore branch", () => {
  const timestamp = 1793775110415;
  const date = formatVersionLabel(timestamp);

  it("names the entry by its title when the entries carry one", () => {
    const status = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=draft`),
      entryDescriptor,
      { entries: [{ id: 7, title: "First poem" }] },
    );

    expect(status).toEqual({
      title: "Restore complete",
      message: `Restored "First poem" from the version saved ${date} (draft).`,
    });
  });

  it("falls back to the descriptor's phrase when no entry matches", () => {
    const status = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=draft`),
      entryDescriptor,
      { entries: [{ id: 8, title: "Another poem" }] },
    );

    expect(status?.message).toBe(
      `Restored a poem from the version saved ${date} (draft).`,
    );
  });

  it("falls back to the descriptor's phrase when the entry's title is empty or whitespace", () => {
    const blank = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=draft`),
      entryDescriptor,
      { entries: [{ id: 7, title: "   " }] },
    );

    expect(blank?.message).toBe(
      `Restored a poem from the version saved ${date} (draft).`,
    );
  });

  it("always falls back when the key passes no entries at all", () => {
    const status = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=draft`),
      entryDescriptor,
    );

    expect(status?.message).toBe(
      `Restored a poem from the version saved ${date} (draft).`,
    );
  });

  it("names each tier the way the tier labels say", () => {
    const live = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=live`),
      entryDescriptor,
      { entries: [{ id: 7, title: "First poem" }] },
    );

    expect(live?.message).toBe(
      `Restored "First poem" from the version saved ${date} (published version).`,
    );

    const legacy = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=legacy`),
      entryDescriptor,
      { entries: [{ id: 7, title: "First poem" }] },
    );

    expect(legacy?.message).toBe(
      `Restored "First poem" from the version saved ${date} (pre-S3 copy).`,
    );
  });

  it("adds no tier label when the scope param is missing or junk", () => {
    const missing = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7`),
      entryDescriptor,
      { entries: [{ id: 7, title: "First poem" }] },
    );

    expect(missing?.message).toBe(
      `Restored "First poem" from the version saved ${date}.`,
    );

    const junk = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=7&scope=Draft`),
      entryDescriptor,
      { entries: [{ id: 7, title: "First poem" }] },
    );

    expect(junk?.message).toBe(
      `Restored "First poem" from the version saved ${date}.`,
    );
  });

  it("says nothing when restored, entry or the timestamp cannot be read", () => {
    expect(
      buildEditorStatus(urlFor("entry=7&scope=draft"), entryDescriptor, {
        entries: [{ id: 7, title: "First poem" }],
      }),
    ).toBe(null);
    expect(
      buildEditorStatus(
        urlFor(`restored=${timestamp}&scope=draft`),
        entryDescriptor,
        {
          entries: [{ id: 7, title: "First poem" }],
        },
      ),
    ).toBe(null);
    expect(
      buildEditorStatus(
        urlFor("restored=abc&entry=7&scope=draft"),
        entryDescriptor,
      ),
    ).toBe(null);
  });
});

describe("buildEditorStatus - the whole-record restore branch", () => {
  const timestamp = 1686461314503;
  const date = formatVersionLabel(timestamp);

  it("names the record bare when it carries no title, with its scope note", () => {
    const status = buildEditorStatus(
      urlFor(`restored=${timestamp}&scope=draft`),
      wholeRecordDescriptor,
      { recordTitle: "" },
    );

    expect(status).toEqual({
      title: "Restore complete",
      message: `Restored the home page - whole record, every section - from the version saved ${date} (draft).`,
    });
  });

  it("quotes the record's title after its name when it carries one", () => {
    const status = buildEditorStatus(
      urlFor(`restored=${timestamp}&scope=draft`),
      wholeRecordDescriptor,
      { recordTitle: "Welcome" },
    );

    expect(status?.message).toBe(
      `Restored the home page ("Welcome") - whole record, every section - from the version saved ${date} (draft).`,
    );
  });

  it("reads no entry param at all - one record, nothing to pick", () => {
    const withoutEntry = buildEditorStatus(
      urlFor(`restored=${timestamp}&scope=draft`),
      wholeRecordDescriptor,
      { recordTitle: "Welcome" },
    );
    const withJunkEntry = buildEditorStatus(
      urlFor(`restored=${timestamp}&entry=not-a-number&scope=draft`),
      wholeRecordDescriptor,
      { recordTitle: "Welcome" },
    );

    expect(withoutEntry).toEqual(withJunkEntry);
    expect(withoutEntry?.message).toContain("Restored the home page");
  });

  it("treats a missing recordTitle the same as an empty one", () => {
    const bare = buildEditorStatus(
      urlFor(`restored=${timestamp}&scope=live`),
      wholeRecordDescriptor,
    );

    expect(bare?.message).toBe(
      `Restored the home page - whole record, every section - from the version saved ${date} (published version).`,
    );
  });

  it("says nothing when restored cannot be read", () => {
    expect(
      buildEditorStatus(urlFor("scope=draft"), wholeRecordDescriptor, {
        recordTitle: "Welcome",
      }),
    ).toBe(null);
  });
});
