import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";

import EditPane from "../../src/routes/landing/edit/_components/EditPane.svelte";
import type { LandingSection } from "#lib/editing/resources/landing/landing";

const section = (overrides: Partial<LandingSection> = {}): LandingSection => ({
  id: 2,
  title: "The Quintuplapus",
  description: "A story.",
  link: "/the-quintuplapus",
  style: "text-image",
  image_content_margin: 0,
  image_vertical_offset: 0.5,
  image: {
    data: {
      id: 5,
      attributes: { url: "quintuplapus.png" },
    },
  } as unknown as LandingSection["image"],
  ...overrides,
});

describe("landing image position fields", () => {
  afterEach(cleanup);

  it("shows number controls for text-image sections with an image", () => {
    const { container } = render(EditPane, {
      props: {
        section: section(),
        saveLabel: "Save section",
        draftVersion: 1,
      },
    });

    expect(
      container.querySelector<HTMLInputElement>(
        'input[name="image_content_margin"]',
      )?.type,
    ).toBe("number");
    expect(
      container.querySelector<HTMLInputElement>(
        'input[name="image_vertical_offset"]',
      )?.type,
    ).toBe("number");
  });

  it("keeps hidden values for other layout styles", () => {
    const { container } = render(EditPane, {
      props: {
        section: section({ style: "text" }),
        saveLabel: "Save section",
        draftVersion: 1,
      },
    });

    expect(
      container.querySelector<HTMLInputElement>(
        'input[name="image_content_margin"]',
      )?.type,
    ).toBe("hidden");
    expect(
      container.querySelector<HTMLInputElement>(
        'input[name="image_vertical_offset"]',
      )?.type,
    ).toBe("hidden");
  });
});
