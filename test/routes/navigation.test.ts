import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  beforeAll,
  afterAll,
} from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/svelte";
import { page } from "$app/state";
import { captureBehavior } from "#lib/analytics";
import type { Mock } from "vitest";

import Header from "../../src/routes/_modules/Header.svelte";
import Footer from "../../src/routes/_modules/Footer.svelte";
import type { StrapiImageData } from "../../src/lib/typing/art";

const { footerClicks } = vi.hoisted(() => ({
  footerClicks: [] as Array<[string, string]>,
}));

vi.mock("#lib/analytics", () => ({
  captureBehavior: vi.fn(),
  captureDetails: vi.fn(),
  captureClickThis: vi.fn((scope: string) => (name: string) => {
    footerClicks.push([scope, name]);
  }),
  initMixpanel: vi.fn(),
  initDistinctId: vi.fn(),
}));

const logo = {
  data: {
    attributes: {
      url: "/logo.png",
      formats: { thumbnail: { url: "/logo-thumb.png" } },
    },
  },
} as unknown as StrapiImageData;

const renderHeader = (editorEnabled = false) =>
  render(Header, {
    logo,
    title: "Chris Antreasian",
    mobileTitle: "CA",
    editorEnabled,
    headerHeight: 48,
  });

const setPath = (pathname: string) => {
  page.url = new URL(pathname, "http://localhost");
};

const headerNav = () => within(screen.getByRole("navigation"));
const navLink = (name: string) => headerNav().getByRole("link", { name });
const hamburger = () =>
  screen.getByRole("button", { name: "Toggle primary navigation" });
const dropdown = () => screen.getByRole("list", { name: "Site sections" });
const dropdownLink = (name: string) =>
  within(dropdown()).getByRole("link", { name });
const scrim = () => document.querySelector(".nav-menu-scrim");

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

const realAnimate = Element.prototype.animate;
beforeAll(() => {
  Element.prototype.animate = function () {
    let finish: (() => void) | null = null;
    return {
      set onfinish(value: (() => void) | null) {
        finish = value;
        if (value) queueMicrotask(() => finish?.());
      },
      get onfinish() {
        return finish;
      },
      cancel: () => undefined,
      play: () => undefined,
      playState: "finished",
      currentTime: 0,
      finished: Promise.resolve(),
    } as unknown as Animation;
  };
});
afterAll(() => {
  Element.prototype.animate = realAnimate;
});

beforeEach(() => {
  setPath("/");
  (captureBehavior as Mock).mockClear();
  footerClicks.length = 0;
});

describe("Header navigation", () => {
  it("renders the six public links including Lego Mocs and The Cloud Magician", () => {
    renderHeader();
    expect(navLink("Home").getAttribute("href")).toBe("/");
    expect(navLink("Web Experience").getAttribute("href")).toBe(
      "/web-experience",
    );
    expect(navLink("The Quintuplapus").getAttribute("href")).toBe(
      "/the-quintuplapus",
    );
    expect(navLink("Lego Mocs").getAttribute("href")).toBe("/lego-mocs");
    expect(navLink("The Cloud Magician").getAttribute("href")).toBe(
      "/the-cloud-magician",
    );
    expect(navLink("Poems").getAttribute("href")).toBe("/poems");
  });

  it("keeps the Cloud Magician link active on its sub-pages", () => {
    setPath("/the-cloud-magician/prelims");
    renderHeader();
    expect(navLink("The Cloud Magician").closest("li")?.className).toContain(
      "active",
    );
  });

  it("keeps Edit layout out of the nav until the editor is enabled", () => {
    const { unmount } = renderHeader(false);
    expect(
      headerNav().queryByRole("link", { name: "Edit layout" }),
    ).not.toBeInTheDocument();
    unmount();
    renderHeader(true);
    expect(navLink("Edit layout").getAttribute("href")).toBe("/layout/edit");
  });

  it("tracks a new-page nav click through the header capture pattern", async () => {
    renderHeader();
    await fireEvent.click(hamburger());
    await fireEvent.click(dropdownLink("Lego Mocs"));
    expect(captureBehavior).toHaveBeenCalledWith("click header nav Lego Mocs");
    await fireEvent.click(hamburger());
    await fireEvent.click(dropdownLink("The Cloud Magician"));
    expect(captureBehavior).toHaveBeenCalledWith(
      "click header nav The Cloud Magician",
    );
  });

  it("exposes the hamburger state through aria-expanded", async () => {
    renderHeader();
    expect(hamburger()).toHaveAttribute("aria-expanded", "false");
    await fireEvent.click(hamburger());
    expect(hamburger()).toHaveAttribute("aria-expanded", "true");
    await fireEvent.click(hamburger());
    expect(hamburger()).toHaveAttribute("aria-expanded", "false");
    await settle();
  });

  it("closes the menu on Escape", async () => {
    renderHeader();
    await fireEvent.click(hamburger());
    expect(hamburger()).toHaveAttribute("aria-expanded", "true");
    await fireEvent.keyDown(window, { key: "Escape" });
    expect(hamburger()).toHaveAttribute("aria-expanded", "false");
    await settle();
  });

  it("closes the dropdown when a nav item is clicked", async () => {
    renderHeader();
    await fireEvent.click(hamburger());
    expect(hamburger()).toHaveAttribute("aria-expanded", "true");
    await fireEvent.click(dropdownLink("Poems"));
    expect(hamburger()).toHaveAttribute("aria-expanded", "false");
    await settle();
  });

  it("closes the dropdown on an outside click", async () => {
    renderHeader();
    await fireEvent.click(hamburger());
    expect(hamburger()).toHaveAttribute("aria-expanded", "true");
    await fireEvent.click(scrim() as Element);
    expect(hamburger()).toHaveAttribute("aria-expanded", "false");
    await settle();
  });

  it("marks the current page's dropdown item active", async () => {
    setPath("/the-cloud-magician/prelims");
    renderHeader();
    await fireEvent.click(hamburger());
    expect(
      dropdownLink("The Cloud Magician").closest("li")?.className,
    ).toContain("active");
    await settle();
  });

  it("returns focus to the hamburger when the dropdown closes on Escape", async () => {
    renderHeader();
    await fireEvent.click(hamburger());
    await fireEvent.keyDown(window, { key: "Escape" });
    expect(hamburger()).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(hamburger());
    await settle();
  });
});

describe("Footer columns", () => {
  const renderFooter = () => render(Footer, { footerHeight: 96 });

  it("groups the links into Works, Read and Site columns, three links max per column", () => {
    renderFooter();
    const columns = screen
      .getAllByRole("heading", { level: 5 })
      .map((h) => h.textContent?.trim());
    expect(columns).toEqual(["Works", "Read", "Site"]);

    const works = screen.getByText("Works").parentElement;
    const read = screen.getByText("Read").parentElement;
    const site = screen.getByText("Site").parentElement;
    expect(works?.querySelectorAll("a")).toHaveLength(3);
    expect(read?.querySelectorAll("a")).toHaveLength(2);
    expect(site?.querySelectorAll("a")).toHaveLength(2);

    expect(works?.textContent).toContain("The Quintuplapus");
    expect(works?.textContent).toContain("Lego Mocs");
    expect(works?.textContent).toContain("The Cloud Magician");
    expect(read?.textContent).toContain("Poems");
    expect(read?.textContent).toContain("Web Experience");
    expect(site?.textContent).toContain("Home");
    expect(site?.textContent).toContain("Terms of Service");
  });

  it("keeps the Cloud Magician column link active on its sub-pages", () => {
    setPath("/the-cloud-magician/prelims");
    renderFooter();
    const link = within(screen.getByRole("navigation")).getByRole("link", {
      name: "The Cloud Magician",
    });
    expect(link.closest("li")?.className).toContain("active");
  });

  it("keeps Souljuicer out and the GitHub link in", () => {
    renderFooter();
    expect(
      screen.queryByRole("link", { name: /souljuicer/i }),
    ).not.toBeInTheDocument();
    const github = screen
      .getByAltText("check the source out on github")
      .closest("a");
    expect(github?.getAttribute("href")).toBe(
      "https://github.com/ChrisAntreasian/ca2022Site",
    );
  });

  it("tracks footer clicks through the footer nav scope", async () => {
    renderFooter();
    await fireEvent.click(
      within(screen.getByRole("navigation")).getByRole("link", {
        name: "Lego Mocs",
      }),
    );
    await fireEvent.click(
      within(screen.getByRole("navigation")).getByRole("link", {
        name: "Home",
      }),
    );
    expect(footerClicks).toEqual([
      ["footer nav", "Lego Mocs"],
      ["footer nav", "Home"],
    ]);
  });
});
