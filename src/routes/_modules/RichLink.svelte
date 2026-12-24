<script lang="ts">
  import { captureClickThis } from "#lib/analytics";
  import { cleanUrlSlug } from "#lib/history";
  import { safeImageString } from "#lib/image";
  import type { StrapiImageData } from "#lib/typing/art";
  import type { LandingPoems, LandingSublink } from "#lib/typing/page";

  /**
   * One landing sidebar section, driven entirely by data - no title matching.
   *
   * Layouts (`style` values the component supports):
   * - `text` - title + description + link, stacked (the simple layout, and the
   *   default for a section whose `style` is unset and that carries no extra
   *   data);
   * - `text-image` - title + description beside a floating image;
   * - `text-list` - title + description beside a sublink list.
   *
   * Layout resolution: an explicit `style` wins when it names one of the three
   * layouts above; with no `style` (or an unknown one) the layout is inferred
   * from the data - a list (embedded `sublinks`, or the legacy `poems`
   * relation) renders `text-list`, an `image` renders `text-image`, and a
   * section with neither gets the simple `text` layout - so existing landing
   * data renders exactly as the old title-matched branches did, with no data
   * migration.
   *
   * A section whose `link` is null/empty renders its title as text with no
   * anchor.
   */
  interface Props {
    title: string;
    description: string;
    link?: string | null;
    image?: StrapiImageData;
    sublinks?: readonly LandingSublink[];
    poems?: LandingPoems;
    style?: string;
    /** Heading above the sublink list; the poems fallback defaults to
     * "My Favorites" when this is not set. */
    listHeading?: string;
  }

  let {
    title,
    description,
    link,
    image,
    sublinks,
    poems,
    style,
    listHeading,
  }: Props = $props();

  const LAYOUTS = ["text", "text-image", "text-list"] as const;
  type Layout = (typeof LAYOUTS)[number];

  const navClick = captureClickThis("home section");

  interface ListItem {
    title: string;
    href: string;
  }

  /** The legacy My Poetry favorites: the section's Strapi `poems` relation,
   * empty when the relation is absent or the `{}` placeholder Strapi sends. */
  const poemsFromRelation = (): {
    id: number;
    attributes: { title: string };
  }[] => {
    const p = poems;
    if (p && "data" in p && Array.isArray(p.data)) return p.data;
    return [];
  };

  const listItems = $derived<ListItem[]>(
    sublinks?.length
      ? sublinks.map((s) => ({ title: s.title, href: s.link }))
      : poemsFromRelation().map((p) => ({
          title: p.attributes.title,
          href: `poems/${p.id}/${cleanUrlSlug(p.attributes.title)}`,
        })),
  );

  const heading = $derived(
    listHeading ?? (sublinks?.length ? undefined : "My Favorites"),
  );

  /** Real landing data carries `image: { data: null }` for sections with no
   * image, so presence means the inner entry, not the envelope. */
  const hasImage = (): boolean => Boolean(image?.data);

  const layout = $derived.by<Layout>(() => {
    if (style && (LAYOUTS as readonly string[]).includes(style)) {
      return style as Layout;
    }
    if (listItems.length) return "text-list";
    if (hasImage()) return "text-image";
    return "text";
  });

  const onTitleClick = () => navClick(title);
</script>

<div class="rich-link layout-{layout}">
  {#if layout === "text-list" || layout === "text-image"}
    <div class={layout === "text-list" ? "details" : undefined}>
      <h2>
        {#if link}
          <a onclick={onTitleClick} href={link}>{title}</a>
        {:else}
          {title}
        {/if}
      </h2>
      <p>{description}</p>
    </div>
  {:else}
    <h2>
      {#if link}
        <a onclick={onTitleClick} href={link}>{title}</a>
      {:else}
        {title}
      {/if}
    </h2>
    <p>{description}</p>
  {/if}
  {#if layout === "text-image" && image && image.data}
    <img src={safeImageString("small")(image)} alt={title} />
  {/if}
  {#if layout === "text-list" && listItems.length}
    <div>
      {#if heading}
        <h4>{heading}</h4>
      {/if}
      <ul>
        {#each listItems as item (item.href)}
          <li>
            <a
              onclick={() =>
                navClick(
                  sublinks?.some((s) => s.link === item.href)
                    ? `sublink ${item.title}`
                    : `poem ${item.title}`,
                )}
              href={item.href}
            >
              {item.title}
            </a>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  h2 a {
    font-size: 2rem;
    font-family: var(--font-th);
  }
  h4 {
    margin-left: 1rem;
  }
  .details {
    flex-basis: 60%;
  }
  li {
    margin-bottom: 0.75rem;
  }
  .layout-text-image div {
    flex-basis: 88%;
  }
  .layout-text-list ul {
    flex-basis: 40%;
    margin-top: 0.5rem;
    padding-left: 1rem;
  }
  .layout-text {
    flex-direction: column;
  }
  img {
    position: absolute;
    top: 0;
    right: 0;
    height: 17.5rem;
    margin-top: 0.5rem;
    transform: translateX(50%);
    max-width: 15rem;
    z-index: 1;
  }
  @media (max-width: 767.98px) {
    .layout-text-image div {
      flex-basis: 90%;
    }
    .rich-link {
      margin-bottom: 1.5rem;
    }
  }
  @media (max-width: 650px) {
    .layout-text-image div {
      flex-basis: 82%;
    }
  }
</style>
