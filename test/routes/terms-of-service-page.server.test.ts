import { beforeEach, describe, expect, it, vi } from "vitest";
import pkg from "../../package.json";
import { fakeCookies } from "./fakeCookies";
import { loadResult } from "./loadResult";

describe("terms-of-service page server load", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("loads terms content and editor flag", async () => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      isEditorUnlockedForRequest: vi.fn(() => true),
    }));

    vi.doMock(
      "#lib/editing/resources/terms-of-service/terms-of-service.server",
      () => ({
        // The public route reads the public tier via readPublicTermsOfServiceFile:
        // the mock factory must carry every export the page module imports.
        readPublicTermsOfServiceFile: vi.fn(async () => ({
          name: "terms-of-service",
          timestamp: 1,
          data: {
            title: "Terms",
            bodyMarkdown: "Body",
          },
        })),
      }),
    );

    const { load } =
      await import("../../src/routes/terms-of-service/+page.server");
    const result = loadResult(await load({ cookies: fakeCookies() } as never));

    expect(result.editorEnabled).toBe(true);
    expect(result.terms.title).toBe("Terms");
    expect(result.terms.bodyMarkdown).toBe("Body");
  });

  // Ticket 016: the terms page footer renders the running app's version, and the
  // load result must carry exactly what package.json declares - the single source.
  it("carries the app version equal to package.json's", async () => {
    vi.doMock("#lib/editing/core/session.server", () => ({
      isEditorUnlockedForRequest: vi.fn(() => false),
    }));

    vi.doMock(
      "#lib/editing/resources/terms-of-service/terms-of-service.server",
      () => ({
        readPublicTermsOfServiceFile: vi.fn(async () => ({
          name: "terms-of-service",
          timestamp: 1,
          data: {
            title: "Terms",
            bodyMarkdown: "Body",
          },
        })),
      }),
    );

    const { load } =
      await import("../../src/routes/terms-of-service/+page.server");
    const result = loadResult(await load({ cookies: fakeCookies() } as never));

    expect(result.appVersion).toBe(pkg.version);
  });
});
