import { describe, it, expect } from "vitest";

import {
  headerNavLinks,
  footerNavColumns,
  navLinkActive,
} from "../../src/routes/_modules/navLinks";

const everyLink = () => [
  ...headerNavLinks,
  ...footerNavColumns.flatMap((column) => column.links),
];

describe("navLinks data", () => {
  it("lists the six public header links in the pinned order", () => {
    expect(headerNavLinks.map((link) => link.href)).toEqual([
      "/",
      "/the-quintuplapus",
      "/the-cloud-magician",
      "/poems",
      "/lego-mocs",
      "/web-experience",
    ]);
  });

  it("groups the footer into three columns with the pinned memberships", () => {
    expect(
      footerNavColumns.map((column) => column.links.map((link) => link.href)),
    ).toEqual([
      ["/", "/the-quintuplapus", "/the-cloud-magician"],
      ["/poems", "/lego-mocs"],
      ["/web-experience", "/terms-of-service"],
    ]);
  });

  it("keeps Souljuicer out of both navs", () => {
    expect(
      everyLink().some((link) =>
        link.href.toLowerCase().includes("souljuicer"),
      ),
    ).toBe(false);
  });

  it("matches exact pathnames, with the prefix rule only for The Cloud Magician", () => {
    expect([
      ...new Set(
        everyLink()
          .filter((link) => link.activePrefixes.length > 0)
          .map((link) => link.href),
      ),
    ]).toEqual(["/the-cloud-magician"]);

    const cloudMagician = headerNavLinks.find(
      (link) => link.href === "/the-cloud-magician",
    )!;
    expect(navLinkActive(cloudMagician, "/the-cloud-magician")).toBe(true);
    expect(navLinkActive(cloudMagician, "/the-cloud-magician/prelims")).toBe(
      true,
    );
    expect(navLinkActive(cloudMagician, "/the-cloud-magicianish")).toBe(false);

    const home = headerNavLinks[0];
    expect(navLinkActive(home, "/")).toBe(true);
    expect(navLinkActive(home, "/poems")).toBe(false);

    const quintuplapus = headerNavLinks.find(
      (link) => link.href === "/the-quintuplapus",
    )!;
    expect(navLinkActive(quintuplapus, "/the-quintuplapus")).toBe(true);
    expect(navLinkActive(quintuplapus, "/the-quintuplapus/prelims")).toBe(
      false,
    );
  });
});
