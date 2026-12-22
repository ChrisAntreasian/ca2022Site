import { fail, redirect } from "@sveltejs/kit";

import type { RequestEvent } from "@sveltejs/kit";

import { isReleasable } from "#lib/content.server";

import type { ContentKey } from "#lib/content.server";
import {
  draftConflictMessage,
  refuseDraftGuard,
} from "#lib/editing/core/draftGuard.server";
import { requireEditorAccess } from "#lib/editing/core/session.server";

export const RELEASE_UNAVAILABLE_MESSAGE =
  "Releases are not available yet: live content is still bundled. Set CONTENT_LIVE_SOURCE=s3 once the data has been seeded.";

export const createReleaseAction =
  (
    key: ContentKey,
    readDraft: () => Promise<{ timestamp: number }>,
    release: () => Promise<number>,
  ) =>
  async ({ cookies, request, url }: RequestEvent) => {
    requireEditorAccess(cookies);

    if (!isReleasable(key)) {
      return fail(400, {
        action: "release",
        message: RELEASE_UNAVAILABLE_MESSAGE,
      });
    }

    const formData = await request.formData();
    const current = await readDraft();
    const conflict = refuseDraftGuard({
      formData,
      current: current.timestamp,
      message: draftConflictMessage("release"),
      action: "release",
    });

    if (conflict) return conflict;

    const timestamp = await release();

    throw redirect(303, `${url.pathname}?released=${timestamp}`);
  };
