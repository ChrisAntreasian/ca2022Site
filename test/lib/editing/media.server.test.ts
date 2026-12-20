import { isHttpError } from "@sveltejs/kit";
import { describe, expect, it, vi } from "vitest";

import {
  deleteMediaByUrl,
  persistUploadedMedia,
} from "../../../src/lib/editing/core/media.server";

describe("media server helpers", () => {
  it("uploads files with the configured prefix and returns a normalized asset", async () => {
    const uploadFile = vi.fn<
      (key: string, bytes: Buffer) => Promise<{ Location?: string }>
    >(async () => ({
      Location: "https://cdn.example.com/uploads/test.png",
    }));
    const file = new File(["hello"], "photo.png", { type: "image/png" });

    const asset = await persistUploadedMedia({
      file,
      prefix: "the-souljuicer",
      uploadFile,
      errorMessage: "Failed to upload Souljuicer media.",
      now: new Date("2024-01-01T00:00:00.000Z"),
    });

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(uploadFile.mock.calls[0][0]).toContain("the-souljuicer/");
    expect(asset.url).toBe("https://cdn.example.com/uploads/test.png");
    expect(asset.name).toBe("photo.png");
  });

  it("deletes media using the URL key when present", async () => {
    const deleteFile = vi.fn(async () => undefined);

    await deleteMediaByUrl(
      "https://cdn.example.com/uploads/old.png",
      deleteFile,
    );

    expect(deleteFile).toHaveBeenCalledWith("uploads/old.png");
  });
});

describe("persistUploadedMedia extension allowlist", () => {
  const errorMessage = "Failed to upload test media.";

  const makeUploadFile = () =>
    vi.fn<(key: string, bytes: Buffer) => Promise<{ Location?: string }>>(
      async () => ({ Location: "https://cdn.example.com/uploads/file" }),
    );

  const expectRefused = async (name: string, type: string) => {
    const uploadFile = makeUploadFile();
    const failure = await persistUploadedMedia({
      file: new File(["hello"], name, { type }),
      prefix: "the-souljuicer",
      uploadFile,
      errorMessage,
    }).catch((error: unknown) => error);

    expect(isHttpError(failure)).toBe(true);
    expect((failure as { status: number }).status).toBe(500);
    expect(uploadFile).not.toHaveBeenCalled();
  };

  it.each([
    ["photo.jpg", "image/jpeg", ".jpg"],
    ["photo.jpeg", "image/jpeg", ".jpeg"],
    ["photo.png", "image/png", ".png"],
    ["photo.gif", "image/gif", ".gif"],
    ["photo.webp", "image/webp", ".webp"],
    ["photo.avif", "image/avif", ".avif"],
  ])(
    "accepts %s and stores the extension-validated mime",
    async (name, mime, ext) => {
      const uploadFile = makeUploadFile();

      const asset = await persistUploadedMedia({
        file: new File(["hello"], name, { type: mime }),
        prefix: "the-souljuicer",
        uploadFile,
        errorMessage,
      });

      expect(uploadFile).toHaveBeenCalledTimes(1);
      expect(uploadFile.mock.calls[0][0].endsWith(ext)).toBe(true);
      expect(asset.mime).toBe(mime);
    },
  );

  it("lowercases an odd-case extension before building the key", async () => {
    const uploadFile = makeUploadFile();

    const asset = await persistUploadedMedia({
      file: new File(["hello"], "PHOTO.PNG", { type: "image/png" }),
      prefix: "the-souljuicer",
      uploadFile,
      errorMessage,
    });

    expect(uploadFile.mock.calls[0][0].endsWith(".png")).toBe(true);
    expect(asset.mime).toBe("image/png");
  });

  it.each([
    ["photo.exe", "application/octet-stream"],
    ["photo.sh", ""],
    ["photo.svg", "image/svg+xml"],
  ])(
    "refuses a disallowed extension (%s) without uploading",
    async (name, type) => {
      await expectRefused(name, type);
    },
  );

  it("refuses a multi-dot suffix that lands outside the allowlist", async () => {
    await expectRefused("photo.tar.gz", "application/gzip");
  });

  it("refuses an empty file name", async () => {
    await expectRefused("", "image/png");
  });

  it('refuses an extension/type mismatch the accept="image/*" input never hits', async () => {
    await expectRefused("photo.png", "image/gif");
  });

  it("accepts an allowlisted extension with no browser-reported type", async () => {
    const uploadFile = makeUploadFile();

    const asset = await persistUploadedMedia({
      file: new File(["hello"], "photo.webp", { type: "" }),
      prefix: "the-souljuicer",
      uploadFile,
      errorMessage,
    });

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(asset.mime).toBe("image/webp");
  });
});
