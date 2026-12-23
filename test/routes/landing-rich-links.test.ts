import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";

import Nav from "../../src/routes/_modules/Nav.svelte";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";
import bundledLanding from "#data/landing.json";
import {
  parseLandingEditorParam,
  selectLandingSection,
} from "#lib/editing/resources/landing/landing-editor";
import type { LandingEditorValue } from "#lib/editing/resources/landing/landing";
import type { StrapiPageDetails } from "#lib/typing/page";

const mockLoadEvent = { cookies: fakeCookies() };

const pageSection = (id: number, title: string, link: string | null) => ({
  id,
  attributes: {
    createdAt: "2026-12-09T00:00:00.000Z",
    updatedAt: "2026-12-09T00:00:00.000Z",
    publishedAt: "2026-12-09T00:00:00.000Z",
    title,
    description: `${title} sidebar copy.`,
    link,
    poems: { data: [] },
  },
});

const realSections = bundledLanding.data.data[0].attributes.page_details.data;

describe("Landing rich links for Lego Mocs and The Cloud Magician", () => {
  describe("Nav.svelte render branches", () => {
    const links = [
      pageSection(7, "Web Experience", "/web-experience"),
      pageSection(8, "Lego Mocs", "/lego-mocs"),
      pageSection(9, "The Cloud Magician", "/the-cloud-magician"),
      pageSection(10, "Prelims Draft", "/the-cloud-magician/prelims"),
    ] as unknown as StrapiPageDetails;

    it("renders the Lego Mocs link with its href", () => {
      render(Nav, { props: { links } });

      const link = screen.getByRole("link", { name: "Lego Mocs" });
      expect(link).toHaveAttribute("href", "/lego-mocs");
      expect(screen.getByText("Lego Mocs sidebar copy.")).toBeInTheDocument();
    });

    it("renders The Cloud Magician link with its href", () => {
      render(Nav, { props: { links } });

      const link = screen.getByRole("link", {
        name: "The Cloud Magician",
      });
      expect(link).toHaveAttribute("href", "/the-cloud-magician");
      expect(
        screen.getByText("The Cloud Magician sidebar copy."),
      ).toBeInTheDocument();
    });

    it("still renders the Web Experience simple layout", () => {
      render(Nav, { props: { links } });

      const link = screen.getByRole("link", { name: "Web Experience" });
      expect(link).toHaveAttribute("href", "/web-experience");
    });

    it("renders a generic link for a title with no branch", () => {
      render(Nav, { props: { links } });

      const link = screen.getByRole("link", { name: "Prelims Draft" });
      expect(link).toHaveAttribute("href", "/the-cloud-magician/prelims");
      expect(
        screen.getByText("Prelims Draft sidebar copy."),
      ).toBeInTheDocument();
    });
  });

  describe("landing.json data", () => {
    it("carries the two new sections with distinct ids and links", () => {
      const lego = realSections.find((s) => s.attributes.title === "Lego Mocs");
      const cloud = realSections.find(
        (s) => s.attributes.title === "The Cloud Magician",
      );

      expect(lego).toBeDefined();
      expect(cloud).toBeDefined();
      expect(lego?.attributes.link).toBe("/lego-mocs");
      expect(cloud?.attributes.link).toBe("/the-cloud-magician");

      const ids = realSections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(lego?.id);
      expect(ids).toContain(cloud?.id);
    });

    it("splits the real landing file so only id 5 stays in the intro column", async () => {
      vi.resetModules();
      vi.doMock("#lib/content.server", () => ({
        readPublicFile: async () => bundledLanding,
      }));

      const { load } = await import("../../src/routes/+page.server.ts");
      const result = loadResult(await load(mockLoadEvent as never));

      expect(result.intro).toHaveLength(1);
      expect(result.intro[0].id).toBe(5);
      expect(result.links.map((s: { id: number }) => s.id)).toContain(
        realSections.find((s) => s.attributes.title === "Lego Mocs")?.id,
      );
      expect(result.links.map((s: { id: number }) => s.id)).toContain(
        realSections.find((s) => s.attributes.title === "The Cloud Magician")
          ?.id,
      );
    });
  });

  describe("landing editor reachability", () => {
    it("selects the new sections by id from the real landing value", () => {
      const value: LandingEditorValue = {
        sections: realSections.map((s) => ({
          id: s.id,
          title: s.attributes.title,
          description: s.attributes.description,
          link: s.attributes.link ?? "",
        })),
      };

      expect(parseLandingEditorParam("8")).toBe(8);
      expect(parseLandingEditorParam("9")).toBe(9);

      const lego = selectLandingSection(value, 8);
      const cloud = selectLandingSection(value, 9);

      expect(lego?.title).toBe("Lego Mocs");
      expect(lego?.link).toBe("/lego-mocs");
      expect(cloud?.title).toBe("The Cloud Magician");
      expect(cloud?.link).toBe("/the-cloud-magician");
    });
  });
});
