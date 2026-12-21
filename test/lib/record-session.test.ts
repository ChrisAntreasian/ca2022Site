import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";

import RecordSessionHarness from "./RecordSessionHarness.svelte";
import { recordDirty } from "#lib/editing/core/recordDirty";

const EDITOR_PAGE_FILES = [
  "src/routes/landing/edit/[...sid]/+page.svelte",
  "src/routes/layout/edit/+page.svelte",
  "src/routes/poems/edit/[...pid]/+page.svelte",
  "src/routes/terms-of-service/edit/+page.svelte",
  "src/routes/web-experience/edit/[...wid]/+page.svelte",
  "src/routes/lego-mocs/edit/[...id]/+page.svelte",
  "src/routes/the-cloud-magician/edit/[...id]/+page.svelte",
  "src/routes/the-cloud-magician/prelims/edit/[...id]/+page.svelte",
  "src/routes/the-souljuicer/edit/[...aid]/+page.svelte",
  "src/routes/the-quintuplapus/edit/[...aid]/+page.svelte",
];

describe("recordDirty", () => {
  it("reports a record equal to its baseline as clean", () => {
    expect(
      recordDirty({ title: "a", body: "b" }, { title: "a", body: "b" }),
    ).toBe(false);
  });

  it("reports any changed field as dirty", () => {
    expect(
      recordDirty({ title: "a", body: "b" }, { title: "a", body: "c" }),
    ).toBe(true);
    expect(recordDirty({ title: "a" }, { title: "a", body: "b" })).toBe(true);
  });
});

describe("RecordSession", () => {
  it("takes the incoming value on mount", async () => {
    render(RecordSessionHarness, { props: { incoming: "seeded" } });
    expect(await screen.findByTestId("current")).toHaveTextContent("seeded");
  });

  it("picks up a new incoming value the way a refused save's form.values arrives", async () => {
    const { rerender } = render(RecordSessionHarness, {
      props: { incoming: "first" },
    });
    expect(await screen.findByTestId("current")).toHaveTextContent("first");

    await rerender({ incoming: "second" });
    expect(screen.getByTestId("current")).toHaveTextContent("second");
  });

  it("leaves the value alone while the incoming value does not change", async () => {
    const { rerender } = render(RecordSessionHarness, {
      props: { incoming: "same" },
    });
    expect(await screen.findByTestId("current")).toHaveTextContent("same");

    await rerender({ incoming: "same" });
    expect(screen.getByTestId("current")).toHaveTextContent("same");
  });
});

describe("prefer-writable-derived debt", () => {
  const repoRoot = process.cwd();

  it("keeps the eslint config free of a prefer-writable-derived carve-out", () => {
    const config = readFileSync(resolve(repoRoot, "eslint.config.js"), "utf8");
    expect(config).not.toContain("prefer-writable-derived");
  });

  it.each(EDITOR_PAGE_FILES)("%s carries no $effect mirror", (file) => {
    const source = readFileSync(resolve(repoRoot, file), "utf8");
    expect(source).not.toContain("$effect");
  });

  it("EditorShell.svelte no longer mirrors savedMessage into state", () => {
    const source = readFileSync(
      resolve(repoRoot, "src/lib/editing/core/EditorShell.svelte"),
      "utf8",
    );
    expect(source).not.toContain("showSavedNotice = Boolean(savedMessage)");
  });
});
