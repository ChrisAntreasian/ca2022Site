import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";

import Nav from "../../src/routes/_modules/Nav.svelte";
import RichLink from "../../src/routes/_modules/RichLink.svelte";
import type { StrapiImageData } from "#lib/typing/art";
import type { StrapiPageDetails } from "#lib/typing/page";

/**
 * Render-side coverage for RichLink: the three layouts, the no-link text-only
 * case, the legacy `poems` favorites fallback, and the data-driven Nav loop.
 */

const fakeImage = (): StrapiImageData =>
  ({
    data: {
      id: 1,
      attributes: {
        name: "aside.png",
        url: "https://example.com/aside.png",
        formats: {
          small: { url: "https://example.com/small_aside.png" },
          thumbnail: { url: "https://example.com/thumb_aside.png" },
        },
      },
    },
  }) as unknown as StrapiImageData;

describe("RichLink layouts", () => {
  it("renders the simple text layout with no image and no sublist", () => {
    const { container } = render(RichLink, {
      props: {
        title: "Web Experience",
        description: "Where the experiments live.",
        link: "/web-experience",
      },
    });

    const link = screen.getByRole("link", { name: "Web Experience" });
    expect(link).toHaveAttribute("href", "/web-experience");
    expect(screen.getByText("Where the experiments live.")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("ul")).toBeNull();
  });

  it("renders the text-image layout with the small-format image", () => {
    const { container } = render(RichLink, {
      props: {
        title: "The Quintuplapus",
        description: "A comic in five parts.",
        link: "/the-quintuplapus",
        image: fakeImage(),
      },
    });

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("src", "https://example.com/small_aside.png");
    expect(img).toHaveAttribute("alt", "The Quintuplapus");
    expect(
      screen.getByRole("link", { name: "The Quintuplapus" }),
    ).toHaveAttribute("href", "/the-quintuplapus");
  });

  it("renders the text-list layout from embedded sublinks", () => {
    const { container } = render(RichLink, {
      props: {
        title: "Lego Mocs",
        description: "Bricks, catalogued.",
        link: "/lego-mocs",
        sublinks: [
          { title: "Prelims", link: "/lego-mocs/prelims" },
          { title: "City", link: "/lego-mocs/city" },
        ],
      },
    });

    expect(screen.getByRole("link", { name: "Prelims" })).toHaveAttribute(
      "href",
      "/lego-mocs/prelims",
    );
    expect(screen.getByRole("link", { name: "City" })).toHaveAttribute(
      "href",
      "/lego-mocs/city",
    );
    expect(container.querySelector("img")).toBeNull();
  });

  it("renders a section with no link as text with no anchor", () => {
    const { container } = render(RichLink, {
      props: {
        title: "Welcome!",
        description: "Intro copy without a destination.",
        link: null,
      },
    });

    expect(
      screen.getByRole("heading", { name: "Welcome!" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Welcome!" })).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("treats the empty image envelope as no image", () => {
    // Real landing sections carry `image: { data: null }` when they have no
    // image; the envelope is truthy but there is nothing to render.
    const { container } = render(RichLink, {
      props: {
        title: "Lego Mocs",
        description: "Bricks, catalogued.",
        link: "/lego-mocs",
        image: { data: null } as unknown as StrapiImageData,
      },
    });

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: "Lego Mocs" })).toHaveAttribute(
      "href",
      "/lego-mocs",
    );
  });

  it("lets an explicit style override the inferred layout", () => {
    const { container } = render(RichLink, {
      props: {
        title: "The Quintuplapus",
        description: "A comic in five parts.",
        link: "/the-quintuplapus",
        image: fakeImage(),
        style: "text",
      },
    });

    // style "text" is the simple stacked layout: no image element at all.
    expect(container.querySelector("img")).toBeNull();
    expect(
      screen.getByRole("link", { name: "The Quintuplapus" }),
    ).toHaveAttribute("href", "/the-quintuplapus");
  });

  it("renders the legacy poems relation as the favorites list", () => {
    const { container } = render(RichLink, {
      props: {
        title: "My Poetry",
        description: "Verses, collected.",
        link: "/poems",
        poems: {
          data: [{ id: 2, attributes: { title: "The Cheese Stands Alone" } }],
        },
      },
    });

    expect(screen.getByText("My Favorites")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "The Cheese Stands Alone" }),
    ).toHaveAttribute("href", "/poems/2/the-cheese-stands-alone");
    expect(container.querySelector("img")).toBeNull();
  });

  it("prefers embedded sublinks over the poems relation", () => {
    render(RichLink, {
      props: {
        title: "My Poetry",
        description: "Verses, collected.",
        link: "/poems",
        sublinks: [
          { title: "A New Favorite", link: "/poems/9/a-new-favorite" },
        ],
        poems: {
          data: [{ id: 2, attributes: { title: "The Cheese Stands Alone" } }],
        },
      },
    });

    expect(
      screen.getByRole("link", { name: "A New Favorite" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "The Cheese Stands Alone" }),
    ).toBeNull();
  });

  it("renders an unsafe title link as plain text, not an anchor", () => {
    const { container } = render(RichLink, {
      props: {
        title: "Tricky",
        description: "A stored javascript: link.",
        link: "javascript:alert(1)",
      },
    });

    expect(screen.getByRole("heading", { name: "Tricky" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Tricky" })).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("renders an unsafe sublink as text with no anchor", () => {
    render(RichLink, {
      props: {
        title: "Bad List",
        description: "One safe, one not.",
        link: "/bad",
        sublinks: [
          { title: "Safe", link: "/safe" },
          { title: "Evil", link: "javascript:alert(1)" },
        ],
      },
    });

    expect(screen.getByRole("link", { name: "Safe" })).toHaveAttribute(
      "href",
      "/safe",
    );
    expect(screen.getByText("Evil")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Evil" })).toBeNull();
  });
});

describe("Nav renders every section from data, not titles", () => {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
  );

  it("Nav.svelte contains no title-matching branches", () => {
    const source = readFileSync(
      path.join(repoRoot, "src", "routes", "_modules", "Nav.svelte"),
      "utf8",
    );
    expect(source).not.toMatch(/attributes\.title\s*===/);
  });

  it("gives a brand-new title the layout its style field names", () => {
    const links = [
      {
        id: 99,
        attributes: {
          title: "A Brand New Page",
          description: "Never seen before.",
          link: "/a-brand-new-page",
          poems: { data: [] },
          style: "text-image",
          image: fakeImage(),
        },
      },
    ] as unknown as StrapiPageDetails;

    const { container } = render(Nav, { props: { links } });

    expect(
      screen.getByRole("link", { name: "A Brand New Page" }),
    ).toHaveAttribute("href", "/a-brand-new-page");
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("src", "https://example.com/small_aside.png");
  });
});
