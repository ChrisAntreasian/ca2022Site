import { expect, test } from "@playwright/test";

// The browser-level chain no unit suite reaches: the unlock POST, the attributes the server
// sets on `editor_session`, and whether a real browser actually keeps the cookie. Presence/
// absence only - no save, release or delete is posted; writing a draft from a browser suite
// is a content change these tests are not authorized to make.

const WRONG_EDIT_KEY = "definitely-not-the-edit-key";
const EDITOR_SESSION_COOKIE = "editor_session";

test("locked: a visitor with no session cookie renders no editor affordance", async ({
  page,
}) => {
  const response = await page.goto("/terms-of-service");

  // The page must actually render: a zero-count assertion below holds vacuously against an error
  // page (a 500 has no Edit links either), so pin the status and the heading first. This is what
  // CI caught - the public terms route read the draft tier, which a checkout does not hold.
  expect(response?.status(), "/terms-of-service must render, not 500").toBe(
    200,
  );
  await expect(page.locator("section.terms-page h2")).toBeVisible();

  // The nav Edit-layout link and the page's own Edit-post link are both absent in the locked response.
  await expect(page.locator('a[href="/layout/edit"]')).toHaveCount(0);
  await expect(page.locator("a.post-action-link")).toHaveCount(0);
});

test("rejected: a wrong edit key mints no session", async ({ page }) => {
  await page.goto("/_editor/unlock");
  await page.locator("#editKey").fill(WRONG_EDIT_KEY);

  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/_editor/unlock") && r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Unlock edit mode" }).click(),
  ]);

  // The generic 401 word-for-word with `+page.server.ts:36` and with the unit pins in
  // `test/routes/editor-unlock-route.test.ts`: one message for a wrong key and a missing one.
  expect(response.status()).toBe(401);
  // Narrowed to the `<p role="alert">` the page renders: TextInput also renders the same message in a
  // `#editKey-error` span carrying role="alert", so a bare getByRole('alert') is a strict-mode violation.
  await expect(page.locator('p[role="alert"]')).toHaveText(
    "That edit key was not accepted.",
  );
  // A wrong key does not stay in the jar: no session cookie was minted.
  const names = (await page.context().cookies()).map((c) => c.name);
  expect(names).not.toContain(EDITOR_SESSION_COOKIE);
});

test("unlocked: the key the server accepts mints the session, and the Edit link appears", async ({
  page,
}) => {
  expect(
    process.env.EDITOR_EDIT_KEY,
    "playwright.config.ts should have resolved EDITOR_EDIT_KEY (job env on CI, .env.local locally)",
  ).toBeTruthy();

  await page.goto("/_editor/unlock");
  await page.locator("#editKey").fill(process.env.EDITOR_EDIT_KEY!);

  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/_editor/unlock") && r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Unlock edit mode" }).click(),
  ]);

  // The form carries no redirectTo, so the action falls back to /poems and the 303 is where it lands.
  expect(response.status()).toBe(303);
  await expect(page).toHaveURL(/\/poems$/);

  // Read from the browser's own cookie record: Playwright's header map for a redirected
  // navigation does not carry `set-cookie`. `secure` is asserted ABSENT because
  // isSecureRequestDefault() returns false under DEV - a Secure cookie on plain http would
  // break the whole local chain.
  const session = (await page.context().cookies()).find(
    (c) => c.name === EDITOR_SESSION_COOKIE,
  );
  expect(
    session,
    "the browser did not keep editor_session - the chain broke at the cookie store",
  ).toBeDefined();
  expect(session!.path).toBe("/");
  expect(session!.httpOnly).toBe(true);
  expect(session!.sameSite).toBe("Lax");
  expect(
    session!.secure,
    "Secure on a plain-http dev origin would make the browser drop the cookie",
  ).toBe(false);

  await page.goto("/terms-of-service");
  const navToggle = page.locator(
    'button[aria-label="Toggle primary navigation"]',
  );
  for (let attempt = 0; attempt < 10; attempt++) {
    await navToggle.click();
    if ((await navToggle.getAttribute("aria-expanded")) === "true") {
      break;
    }
    await page.waitForTimeout(100);
  }
  await expect(
    page.locator('#header-nav-menu a[href="/layout/edit"]'),
  ).toBeVisible();
  await expect(page.locator("a.post-action-link")).toHaveAttribute(
    "href",
    "/terms-of-service/edit",
  );
});
