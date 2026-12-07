import type { Item } from "#lib/Article/types";
import { isEditorUnlockedForRequest } from "#lib/editing/core/session.server";
import { readPublicPoemsFile } from "#lib/editing/resources/poems/poems.server";

import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies, params }) => {
  // The payload comes from the content store at the tier `publicReadScope` selects, not from a static
  // `#data` import; with live content on disk that resolves to the same file the old import read.
  const { data: file } = await readPublicPoemsFile();
  const pid =
    parseInt(params.pid) ||
    file.data[Math.floor(Math.random() * file.data.length)].id;

  const items = [...file.data]
    // Copy before sorting: the store hands back its own decoded array, and sorting it in place would
    // reorder the payload for every later read. The old static import had the same hazard.
    .sort((a, b) => a.attributes.position - b.attributes.position)
    .reduce(
      (acc: ReadonlyArray<Item>, i) => [
        ...acc,
        {
          id: i.id,
          title: i.attributes.title,
          body: i.attributes.body,
        },
      ],
      [],
    );

  const item = items.filter((i: Item) => i.id === pid)[0];

  return { items, item, editorEnabled: isEditorUnlockedForRequest(cookies) };
};
