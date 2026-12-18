import { beforeEach, describe, expect, it, vi } from "vitest";
import { error } from "@sveltejs/kit";

import type { CloudMagicianPrelimsFile } from "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims";

const SERVER_PATH =
  "#lib/editing/resources/cloud-magician-prelims/cloud-magician-prelims.server";

let draftError: unknown;

const mockModules = () => {
  vi.doMock("#lib/s3", () => ({
    deleteS3File: vi.fn(),
    getS3Client: vi.fn(),
    uploadS3File: vi.fn(),
    getOptionalS3Bucket: vi.fn(),
    s3BodyToString: vi.fn(),
  }));
  vi.doMock("#lib/content.server", () => ({
    contentDataStore: () => ({
      readFile: async () => {
        throw draftError;
      },
    }),
    publicReadScope: (key: string) => `live:${key}`,
    requireReleasable: vi.fn(),
  }));
};

const readDraftFile = async () => {
  const mod = (await import(SERVER_PATH)) as {
    readCloudMagicianPrelimsDraftFile: () => Promise<CloudMagicianPrelimsFile>;
  };

  return mod.readCloudMagicianPrelimsDraftFile();
};

const httpError = (status: number, message: string) => {
  try {
    error(status, message);
  } catch (err) {
    return err;
  }

  throw new Error("unreachable");
};

describe("cloud magician prelims draft reader when the draft record is missing", () => {
  beforeEach(() => {
    vi.resetModules();
    mockModules();
  });

  it("opens the editor on the empty skeleton when the local store reports ENOENT", async () => {
    draftError = Object.assign(new Error("no draft"), { code: "ENOENT" });

    const file = await readDraftFile();

    expect(file.name).toBe("cloud-magician-prelims");
    expect(file.data.data).toEqual([]);
  });

  it("opens the editor on the empty skeleton when the bucket reports NoSuchKey for a key never seeded", async () => {
    draftError = Object.assign(new Error("The specified key does not exist."), {
      name: "NoSuchKey",
      code: "NoSuchKey",
      $metadata: { httpStatusCode: 404 },
    });

    const file = await readDraftFile();

    expect(file.name).toBe("cloud-magician-prelims");
    expect(file.data.data).toEqual([]);
  });

  it("opens the editor on the empty skeleton when the store answers a 404 HttpError", async () => {
    draftError = httpError(404, "draft record not found");

    const file = await readDraftFile();

    expect(file.data.data).toEqual([]);
  });

  it("surfaces any other store failure instead of answering a skeleton", async () => {
    draftError = Object.assign(new Error("denied"), {
      name: "AccessDenied",
      code: "AccessDenied",
      $metadata: { httpStatusCode: 403 },
    });

    await expect(readDraftFile()).rejects.toThrow("denied");
  });
});
