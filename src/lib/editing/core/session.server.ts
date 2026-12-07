import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { EDITOR_EDIT_KEY, EDITOR_SESSION_SECRET } from "$app/env/private";

import { e403, e500 } from "#lib/error";
import { isEditorEnabled } from "./auth.server";

const SESSION_COOKIE = "editor_session";
/** An unlocked editor is a working window, not a permanent state. */
const SESSION_TTL_SECONDS = 12 * 60 * 60;

export const isEditorConfigured = () =>
  (EDITOR_EDIT_KEY ?? "").trim().length > 0;

export const isEditorUsable = () => isEditorEnabled() && isEditorConfigured();

let ephemeralSecret: string | null = null;

const signingSecret = () => {
  const configured = (EDITOR_SESSION_SECRET ?? "").trim();
  if (configured) {
    return configured;
  }
  if (!ephemeralSecret) {
    console.error(
      "EDITOR_SESSION_SECRET is not set; editor sessions will be signed with an ephemeral key and invalidated by each cold start.",
    );
    ephemeralSecret = `ephemeral-editor-secret:${randomBytes(32).toString("hex")}`;
  }
  return ephemeralSecret;
};

const signature = (payload: string) =>
  createHmac("sha256", signingSecret()).update(payload).digest("hex");

/** Sessions are signed, not encrypted - they carry an expiry and nothing else, so no content is exposed. */
type SessionPayload = { unlockedAt: number; expiresAt: number };

const encodeSession = (payload: SessionPayload) => {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signature(body)}`;
};

const decodeSession = (value: string): SessionPayload | null => {
  const [body, signaturePart] = value.split(".");
  if (!body || !signaturePart) {
    return null;
  }

  // Constant-time against a length-mismatched forgery.
  const expected = Buffer.from(signature(body));
  const provided = Buffer.from(signaturePart);
  if (
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  ) {
    return null;
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (
    typeof payload?.unlockedAt !== "number" ||
    typeof payload.expiresAt !== "number" ||
    payload.expiresAt <= Date.now()
  ) {
    return null;
  }

  return payload;
};

export const createEditorSession = () =>
  encodeSession({
    unlockedAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
  });

/** The `secure` attribute for the session cookie, derived from the request's own URL. A plain-http
 * localhost is the documented exception - a dev run and `vite preview` both serve there, and a
 * `Secure` cookie would be dropped by the browser right after unlock. Never derived from
 * `import.meta.url`: that is the module's URL, `file://` in a built app, and says nothing about
 * how the visitor reached the server. */
const isSecureRequest = (url: URL) => {
  if (import.meta.env.DEV) {
    return false;
  }
  const isLocalHttp =
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  return !isLocalHttp;
};

/** Session cookie options, per request. `sameSite: "lax"` is deliberate: the unlock form posts
 * same-site, and lax keeps it working on a top-level navigation while refusing cross-site POSTs. */
export const editorSessionCookieOptions = (url: URL) => ({
  httpOnly: true,
  secure: isSecureRequest(url),
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
});

/** Session cookie delete options. Must carry the same attributes as the set options, or the browser keeps a
 * copy it cannot overwrite - hence the same per-request `secure` derivation, not a stored default. */
export const editorSessionDeleteOptions = (url: URL) => ({
  httpOnly: true,
  secure: isSecureRequest(url),
  sameSite: "lax" as const,
  path: "/",
  maxAge: undefined,
});

const readSession = (cookies: {
  get: (name: string) => string | undefined;
}) => {
  const raw = cookies.get(SESSION_COOKIE);
  return raw ? decodeSession(raw) : null;
};

/** True only for a signed, unexpired session. Does not throw - callers use it to decide what to render. */
export const isEditorUnlocked = (cookies: {
  get: (name: string) => string | undefined;
}) => readSession(cookies) !== null;

/** Which gate closed the editor, for DEV diagnostics only - see `traceEditorGateClosed`. */
type EditorGate = "flag-off" | "missing-edit-key" | "no-session";

const traceEditorGateClosed = (gate: EditorGate) => {
  if (!import.meta.env.DEV) {
    return;
  }

  const advice = {
    "flag-off":
      'ENABLE_CONTENT_EDITOR is not "true", so the editor does not exist in this environment.',
    "missing-edit-key":
      "The flag is on but no EDITOR_EDIT_KEY is configured. Vite reads .env files only at startup, so a " +
      "dev server that was already running will not have picked up a new value - restart `npm run dev`.",
    "no-session":
      "The editor is enabled and configured, but this request carries no unlocked editor_session cookie. " +
      "Visit /_editor/unlock and post the edit key to mint one.",
  }[gate];

  console.info(`[editor] Edit link hidden: ${gate}. ${advice}`);
};

export const isEditorUnlockedForRequest = (cookies: {
  get: (name: string) => string | undefined;
}) => {
  if (!isEditorEnabled()) {
    traceEditorGateClosed("flag-off");
    return false;
  }
  if (!isEditorConfigured()) {
    traceEditorGateClosed("missing-edit-key");
    return false;
  }
  if (!isEditorUnlocked(cookies)) {
    traceEditorGateClosed("no-session");
    return false;
  }

  return true;
};

export const requireEditorAccess = (cookies: {
  get: (name: string) => string | undefined;
}) => {
  if (!isEditorEnabled()) {
    throw e403("Permission denied.");
  }
  if (!isEditorConfigured()) {
    throw e500(
      "Editor is enabled but EDITOR_EDIT_KEY is not configured, so it cannot be unlocked.",
    );
  }
  if (!isEditorUnlocked(cookies)) {
    throw e403("The editor needs the edit key before it can be used.");
  }
};

export const verifyEditorEditKey = (candidate: string | null | undefined) => {
  const configured = (EDITOR_EDIT_KEY ?? "").trim();
  if (!configured) {
    return false;
  }

  const provided = Buffer.from(candidate ?? "");
  const expected = Buffer.from(configured);
  // Length is not secret-bearing here, but comparing unequal lengths with timingSafeEqual throws.
  if (provided.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(provided, expected);
};

export const editorSessionCookieName = SESSION_COOKIE;
