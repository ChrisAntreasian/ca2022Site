import { expect, test } from "@playwright/test";

// The first browser-level suite in this repo, and the one chain no unit suite reaches: the unlock POST,
// the attributes the server sets on `editor_session`, and whether a real browser actually keeps the cookie
// (AGENTS fact 15). The unit suites read the unlock result back through `test/routes/fakeCookies.ts`, a plain
// object shaped like Kit's cookie interface - a fake jar does not enforce attributes, so none of them can say
// a browser refused to store the cookie. That link is what this file pins.
//
// Selectors, discovered from live responses before being asserted (card T19 step 3, measured 2026-12-05),
// and the reason each is an `href` assertion rather than something softer:
// - the nav affordance is `<a href="/layout/edit">Edit layout</a>` inside `{#if editorEnabled}` in
//   `src/routes/_modules/Header.svelte`; the locked response carries zero occurrences of that href.
// - the per-page affordance on `/terms-of-service` is `<a class="post-action-link"
//   href="/terms-of-service/edit">Edit post</a>`; the locked response's only `post-action-link` occurrences
//   are the two inside the SSR'd `<style>` block, which is why the locator is the anchor element
//   `a.post-action-link`, not the string - a string search would match CSS in both states.
// Markup, not form inputs: fact 14 measured that editor form inputs render empty in server HTML, so an
// input-shaped assertion would not be evidence. And this suite asserts presence/absence only: no `?/save`,
// no `?/release`, no `?/delete`, no history-dialog click-through - writing a draft from a browser suite is a
// content change these tests are not authorized to make.
//
// The accepted key comes from `process.env.EDITOR_EDIT_KEY`, which `playwright.config.ts` resolves (from the
// job env on CI, from `.env.local` here) so the spec and the dev server verify the same value. The value on
// this branch is the throwaway T19 invented - a test value, public by design, never a deployment key.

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

  // The attributes are the chain, and they are read from the browser's own cookie record rather than from
  // the raw header: this run's `response.headers()["set-cookie"]` came back empty (measured 2026-12-05 -
  // Playwright's header map for a redirected navigation response does not carry it here), while
  // `context.cookies()` is what Chromium actually stored and exposes every attribute that matters. `secure`
  // is asserted ABSENT because `isSecureRequestDefault()` (session.server.ts:117-126) returns false under
  // `import.meta.env.DEV`, and that is the attribute that makes the whole local chain possible - a Secure
  // cookie on a plain-http dev origin would be dropped by the browser and every page would render as if the
  // editor did not exist. Nothing is asserted about the cookie's value: httpOnly means page script cannot
  // read it, and a suite has no business exposing it.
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
  await expect(page.locator('a[href="/layout/edit"]')).toBeVisible();
  await expect(page.locator("a.post-action-link")).toHaveAttribute(
    "href",
    "/terms-of-service/edit",
  );
});
