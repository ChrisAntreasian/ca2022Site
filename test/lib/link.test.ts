import { describe, it, expect } from "vitest";

import { safeLinkHref } from "#lib/link";

describe("safeLinkHref", () => {
  it("passes http(s), mailto and tel links through", () => {
    expect(safeLinkHref("https://example.com")).toBe("https://example.com");
    expect(safeLinkHref("http://example.com/a?b=1")).toBe(
      "http://example.com/a?b=1",
    );
    expect(safeLinkHref("mailto:hi@example.com")).toBe("mailto:hi@example.com");
    expect(safeLinkHref("tel:+15551234567")).toBe("tel:+15551234567");
    expect(safeLinkHref("HTTPS://EXAMPLE.COM")).toBe("HTTPS://EXAMPLE.COM");
  });

  it("passes relative, root-relative, protocol-relative and fragment links", () => {
    expect(safeLinkHref("poems/2/a-poem")).toBe("poems/2/a-poem");
    expect(safeLinkHref("/web-experience")).toBe("/web-experience");
    expect(safeLinkHref("//cdn.example.com/x")).toBe("//cdn.example.com/x");
    expect(safeLinkHref("#top")).toBe("#top");
  });

  it("blocks script and data schemes", () => {
    expect(safeLinkHref("javascript:alert(1)")).toBeUndefined();
    expect(safeLinkHref("JaVaScRiPt:alert(1)")).toBeUndefined();
    expect(safeLinkHref("data:text/html,<script>alert(1)</script>")).toBe(
      undefined,
    );
    expect(safeLinkHref("vbscript:msgbox(1)")).toBeUndefined();
  });

  it("blocks schemes hidden behind whitespace and control characters", () => {
    expect(safeLinkHref("  javascript:alert(1)")).toBeUndefined();
    expect(safeLinkHref("java\nscript:alert(1)")).toBeUndefined();
    expect(safeLinkHref("java\tscript:alert(1)")).toBeUndefined();
    expect(
      safeLinkHref(
        ["java", String.fromCharCode(1), "script:alert(1)"].join(""),
      ),
    ).toBeUndefined();
  });

  it("treats null, undefined and blank as no link", () => {
    expect(safeLinkHref(null)).toBeUndefined();
    expect(safeLinkHref(undefined)).toBeUndefined();
    expect(safeLinkHref("   ")).toBeUndefined();
    expect(safeLinkHref("")).toBeUndefined();
  });
});
