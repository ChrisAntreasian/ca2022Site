import { APP_VERSION } from "#lib/app-version";
import { isEditorUnlockedForRequest } from "#lib/editing/core/session.server";
import { toTermsOfServiceEditorValue } from "#lib/editing/resources/terms-of-service/terms-of-service";
import { readPublicTermsOfServiceFile } from "#lib/editing/resources/terms-of-service/terms-of-service.server";

import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies }) => {
  const file = await readPublicTermsOfServiceFile();
  const value = toTermsOfServiceEditorValue(file);

  return {
    editorEnabled: isEditorUnlockedForRequest(cookies),
    appVersion: APP_VERSION,
    terms: {
      title: value.title,
      bodyMarkdown: value.bodyMarkdown,
    },
  };
};
