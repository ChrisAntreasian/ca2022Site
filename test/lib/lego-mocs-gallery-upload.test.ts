import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/svelte";

import ImageUploadSection from "#lib/form/ImageUploadSection.svelte";

import {
  applyLegoMocImageGalleryPatch,
  legoMocImageAlt,
  type LegoMocsFile,
} from "#lib/editing/resources/lego-mocs/lego-mocs";
import { parseLegoMocImageDescriptions } from "#lib/editing/resources/lego-mocs/lego-mocs-editor";

const repoFile = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

const imageSlot = (
  id: number,
  url: string,
  description?: string,
): LegoMocsFile["data"]["data"][number]["attributes"]["images"][number] => ({
  image: {
    data: {
      id,
      attributes: {
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
        alternativeText: `${id}.png`,
        caption: `${id}.png`,
        provider: "local",
        provider_metadata: null,
        previewUrl: null,
        url,
        formats: null,
      },
    },
  },
  date: "2026-05-01",
  ...(description === undefined ? {} : { description }),
});

const legoFile = (): LegoMocsFile => ({
  name: "lego-mocs",
  timestamp: 1796688000000,
  data: {
    data: [
      {
        id: 4,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "The Fourth Build",
          order: 2,
          images: [
            imageSlot(40, "/uploads/fourth.png", "the original caption"),
            imageSlot(41, "/uploads/second.png"),
          ],
        },
      },
      {
        id: 2,
        attributes: {
          createdAt: "2026-05-01T00:00:00.000Z",
          updatedAt: "2026-05-01T00:00:00.000Z",
          publishedAt: "2026-05-01T00:00:00.000Z",
          title: "The Second Build",
          order: 1,
          images: [imageSlot(42, "/uploads/clone.png")],
        },
      },
    ],
    meta: {
      pagination: { page: 1, pageSize: 25, pageCount: 1, total: 2 },
    },
  },
});

const entryImages = (file: LegoMocsFile, entryId: number) =>
  file.data.data.find((entry) => entry.id === entryId)?.attributes.images ?? [];

describe("applyLegoMocImageGalleryPatch appends uploads the way web-experience appends screenshots", () => {
  it("assigns each uploaded asset an id one past the highest id the whole file holds", () => {
    const patched = applyLegoMocImageGalleryPatch(
      legoFile(),
      4,
      {
        images: [
          { name: "one.png", mime: "image/png", size: 3, url: "/u/one.png" },
          { name: "two.png", mime: "image/png", size: 4, url: "/u/two.png" },
        ],
      },
      new Date("2026-06-02T10:00:00.000Z"),
    );

    const images = entryImages(patched, 4);

    expect(images.map((image) => image.image.data?.id)).toEqual([
      40, 41, 43, 44,
    ]);
    expect(images[2]?.image.data?.attributes.url).toBe("/u/one.png");
    expect(images[3]?.image.data?.attributes.url).toBe("/u/two.png");
  });

  it("dates every appended image the day the save runs, keeping the stored dates", () => {
    const patched = applyLegoMocImageGalleryPatch(
      legoFile(),
      4,
      {
        images: [{ name: "one.png", mime: "image/png", size: 3, url: "/u/1" }],
      },
      new Date("2026-06-02T10:00:00.000Z"),
    );

    const images = entryImages(patched, 4);

    expect(images.map((image) => image.date)).toEqual([
      "2026-05-01",
      "2026-05-01",
      "2026-06-02",
    ]);
  });

  it("merges staged descriptions onto the appended images by upload order", () => {
    const patched = applyLegoMocImageGalleryPatch(
      legoFile(),
      4,
      {
        images: [
          { name: "one.png", mime: "image/png", size: 3, url: "/u/one.png" },
          { name: "two.png", mime: "image/png", size: 4, url: "/u/two.png" },
        ],
        stagedDescriptions: ["the first new one", ""],
      },
      new Date("2026-06-02T10:00:00.000Z"),
    );

    const images = entryImages(patched, 4);

    expect(images[2]).toMatchObject({ description: "the first new one" });
    expect(images[3]).not.toHaveProperty("description");
  });
});

describe("applyLegoMocImageGalleryPatch removes by image id", () => {
  it("drops the named ids from the entry and leaves every other image alone", () => {
    const patched = applyLegoMocImageGalleryPatch(legoFile(), 4, {
      removeImageIds: [40],
    });

    expect(
      entryImages(patched, 4).map((image) => image.image.data?.id),
    ).toEqual([41]);
    expect(
      entryImages(patched, 2).map((image) => image.image.data?.id),
    ).toEqual([42]);
  });

  it("leaves every other entry byte-shape untouched but still refreshes the file timestamp", () => {
    const source = legoFile();
    const patched = applyLegoMocImageGalleryPatch(
      source,
      4,
      { removeImageIds: [41] },
      new Date("2026-06-02T10:00:00.000Z"),
    );

    expect(patched.timestamp).toBe(
      new Date("2026-06-02T10:00:00.000Z").getTime(),
    );
    expect(patched.data.data.find((entry) => entry.id === 2)).toEqual(
      source.data.data.find((entry) => entry.id === 2),
    );
  });

  it("runs removal, append and description merge in one call", () => {
    const patched = applyLegoMocImageGalleryPatch(
      legoFile(),
      4,
      {
        removeImageIds: [40],
        images: [
          { name: "new.png", mime: "image/png", size: 5, url: "/u/new.png" },
        ],
        descriptionsById: [{ imageId: 41, description: "rewritten" }],
        stagedDescriptions: ["the new caption"],
      },
      new Date("2026-06-02T10:00:00.000Z"),
    );

    const images = entryImages(patched, 4);

    expect(images.map((image) => image.image.data?.id)).toEqual([41, 43]);
    expect(images[0]).toMatchObject({ description: "rewritten" });
    expect(images[1]).toMatchObject({ description: "the new caption" });
  });
});

describe("applyLegoMocImageGalleryPatch merges descriptions onto kept images", () => {
  it("writes a posted description over the kept image it names", () => {
    const patched = applyLegoMocImageGalleryPatch(legoFile(), 4, {
      descriptionsById: [{ imageId: 41, description: "the new caption" }],
    });

    expect(entryImages(patched, 4)[1]).toMatchObject({
      description: "the new caption",
    });
  });

  it("clears the description key when the posted description is empty", () => {
    const patched = applyLegoMocImageGalleryPatch(legoFile(), 4, {
      descriptionsById: [{ imageId: 40, description: "" }],
    });

    expect(entryImages(patched, 4)[0]).not.toHaveProperty("description");
  });

  it("ignores a description that names no image in the entry", () => {
    const source = legoFile();
    const patched = applyLegoMocImageGalleryPatch(source, 4, {
      descriptionsById: [{ imageId: 999, description: "nowhere" }],
    });

    expect(entryImages(patched, 4)).toEqual(
      source.data.data[0].attributes.images,
    );
    expect(entryImages(patched, 2)).toEqual(
      source.data.data[1].attributes.images,
    );
  });
});

describe("parseLegoMocImageDescriptions reads the component's field naming", () => {
  it("splits id-keyed and staged-keyed descriptions and sorts the staged ones", () => {
    const formData = new FormData();

    formData.set("imageDescriptions[40]", "the old caption");
    formData.set("imageDescriptions[staged-1]", "second staged");
    formData.set("imageDescriptions[staged-0]", "first staged");
    formData.set("imageDescriptions[41]", "");
    formData.set("imageFiles[ignored]", "not a description");
    formData.set("imageDescriptions[not-a-key]", "unparsed");
    formData.set("title", "untouched");

    expect(parseLegoMocImageDescriptions(formData)).toEqual({
      byImageId: [
        { imageId: 40, description: "the old caption" },
        { imageId: 41, description: "" },
      ],
      stagedDescriptions: ["first staged", "second staged"],
    });
  });

  it("returns empty halves when the form posts no descriptions at all", () => {
    const formData = new FormData();

    formData.set("title", "no descriptions here");

    expect(parseLegoMocImageDescriptions(formData)).toEqual({
      byImageId: [],
      stagedDescriptions: [],
    });
  });
});

describe("both edit panes configure the shared upload section in gallery mode", () => {
  const WEB_EXPERIENCE_PANE =
    "src/routes/web-experience/edit/_components/EditPane.svelte";
  const LEGO_PANE = "src/routes/lego-mocs/edit/_components/EditPane.svelte";

  it("web-experience keeps its gallery configuration and opts out of descriptions", () => {
    const source = repoFile(WEB_EXPERIENCE_PANE);

    expect(source).toContain('uploadInputName="imageFiles"');
    expect(source).toContain("multiple");
    expect(source).toContain('removeFieldName="removeImageIds"');
    expect(source).toContain("galleryImages=");
    expect(source).not.toContain("imageDescriptions");
  });

  it("lego-mocs configures the same gallery and opts into descriptions", () => {
    const source = repoFile(LEGO_PANE);

    expect(source).toContain('uploadInputName="imageFiles"');
    expect(source).toContain("multiple");
    expect(source).toContain('removeFieldName="removeImageIds"');
    expect(source).toContain("imageDescriptions");
    expect(source).toContain("{galleryImages}");
    expect(source).not.toContain("images[");
    expect(source).not.toContain("singleImage");
  });

  it("the lego gallery previews alt text still runs through legoMocImageAlt", () => {
    const source = repoFile(LEGO_PANE);

    expect(source).toContain("legoMocImageAlt({");
    expect(
      legoMocImageAlt({ imageDescription: "a caption", entryTitle: "t" }),
    ).toBe("a caption");
  });
});

describe("ImageUploadSection renders description inputs only when the page opts in", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const stubBrowserMedia = () => {
    vi.stubGlobal(
      "DataTransfer",
      class {
        private held: File[] = [];

        items = {
          add: (file: File) => {
            this.held.push(file);
          },
        };

        get files() {
          return this.held;
        }
      },
    );
    if (!URL.createObjectURL) {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:staged");
    }
    if (!URL.revokeObjectURL) {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }
  };

  const galleryImages = [
    {
      id: 7,
      url: "/uploads/old.png",
      alt: "old",
      description: "the old caption",
    },
    { id: 8, url: "/uploads/plain.png", alt: "plain" },
  ];

  it("emits no description markup when the prop is off", () => {
    const { container } = render(ImageUploadSection, {
      props: {
        sectionTitle: "Images",
        uploadInputId: "imageFiles",
        uploadInputName: "imageFiles",
        uploadDescription: "",
        multiple: true,
        removeFieldName: "removeImageIds",
        galleryImages,
      },
    });

    expect(
      container.querySelectorAll('input[name^="imageDescriptions"]').length,
    ).toBe(0);
    expect(container.textContent).toContain("old.png");
  });

  it("emits an id-keyed description input for each existing card when the prop is on", () => {
    const { container } = render(ImageUploadSection, {
      props: {
        sectionTitle: "Images",
        uploadInputId: "imageFiles",
        uploadInputName: "imageFiles",
        uploadDescription: "",
        multiple: true,
        removeFieldName: "removeImageIds",
        imageDescriptions: true,
        galleryImages,
      },
    });

    const withCaption = container.querySelector(
      'input[name="imageDescriptions[7]"]',
    ) as HTMLInputElement | null;
    const withoutCaption = container.querySelector(
      'input[name="imageDescriptions[8]"]',
    ) as HTMLInputElement | null;

    expect(withCaption).not.toBeNull();
    expect(withCaption?.value).toBe("the old caption");
    expect(withoutCaption).not.toBeNull();
    expect(withoutCaption?.value).toBe("");
  });

  it("emits a staged-index-keyed description input for each staged card", async () => {
    stubBrowserMedia();

    const { container } = render(ImageUploadSection, {
      props: {
        sectionTitle: "Images",
        uploadInputId: "imageFiles",
        uploadInputName: "imageFiles",
        uploadDescription: "",
        multiple: true,
        removeFieldName: "removeImageIds",
        imageDescriptions: true,
        galleryImages,
      },
    });

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const staged = new File(["pixels"], "fresh.png", { type: "image/png" });

    let held: unknown = [staged];

    Object.defineProperty(fileInput, "files", {
      get: () => held,
      set: (next: unknown) => {
        held = next;
      },
      configurable: true,
    });
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();

    const stagedInput = container.querySelector(
      'input[name="imageDescriptions[staged-0]"]',
    );

    expect(stagedInput).not.toBeNull();
  });
});
