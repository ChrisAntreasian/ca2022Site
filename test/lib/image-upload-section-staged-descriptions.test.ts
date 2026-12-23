import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/svelte";
import ImageUploadSection from "../../src/lib/form/ImageUploadSection.svelte";

if (!URL.createObjectURL) {
  let stubSeq = 0;
  URL.createObjectURL = () => `blob:stub/${(stubSeq += 1)}`;
  URL.revokeObjectURL = () => {};
}

const fileProps = {
  sectionTitle: "Images",
  uploadInputId: "imageFiles",
  uploadInputName: "imageFiles",
  uploadDescription: "Upload one or more images.",
  multiple: true,
  imageDescriptions: true,
  galleryImages: [],
};

const stageFiles = async (
  container: HTMLElement,
  names: ReadonlyArray<string>,
) => {
  const input = container.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;

  Object.defineProperty(input, "files", {
    value: names.map((name) => new File(["x"], name, { type: "image/png" })),
    writable: true,
    configurable: true,
  });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await Promise.resolve();
};

const descriptionInput = (container: HTMLElement, index: number) =>
  container.querySelector(
    `input[name="imageDescriptions[staged-${index}]"]`,
  ) as HTMLInputElement;

describe("ImageUploadSection staged descriptions survive later uploads", () => {
  afterEach(cleanup);

  it("keeps a typed staged description when another image is staged", async () => {
    const { container } = render(ImageUploadSection, { props: fileProps });

    await stageFiles(container, ["one.png"]);
    const first = descriptionInput(container, 0);
    first.value = "the first build";

    await stageFiles(container, ["two.png"]);

    expect(descriptionInput(container, 0)).toBe(first);
    expect(first.value).toBe("the first build");
    expect(descriptionInput(container, 1)).toBeTruthy();
  });

  it("keeps the remaining staged description when the first card is removed", async () => {
    const { container } = render(ImageUploadSection, { props: fileProps });

    await stageFiles(container, ["one.png", "two.png"]);
    descriptionInput(container, 1).value = "the second build";

    const removeButtons = container.querySelectorAll(".remove-link");
    (removeButtons[0] as HTMLButtonElement).click();
    await Promise.resolve();

    expect(descriptionInput(container, 0).value).toBe("the second build");
  });

  it("keeps the staged file input in sync with the staged cards", async () => {
    const { container } = render(ImageUploadSection, { props: fileProps });

    await stageFiles(container, ["one.png", "two.png"]);
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    expect(input.files?.length).toBe(2);

    (
      container.querySelectorAll(".remove-link")[0] as HTMLButtonElement
    ).click();
    await Promise.resolve();

    expect(input.files?.length).toBe(1);
    expect(input.files?.[0]?.name).toBe("two.png");
  });
});
