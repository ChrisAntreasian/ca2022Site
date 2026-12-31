<script lang="ts">
  import { captureClickThis } from "#lib/analytics";
  import { cleanUrlSlug } from "#lib/history";
  import { safeImageString } from "#lib/image";
  import { safeLinkHref } from "#lib/link";
  import type { StrapiImageData } from "#lib/typing/art";
  import type { LandingPoems, LandingSublink } from "#lib/typing/page";

  interface Props {
    title: string;
    description: string;
    link?: string | null;
    image?: StrapiImageData;
    sublinks?: readonly LandingSublink[];
    poems?: LandingPoems;
    style?: string;
    listHeading?: string;
    imageContentMargin?: number;
    imageVerticalOffset?: number;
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
    imageContentMargin = 0,
    imageVerticalOffset = 0.5,
  }: Props = $props();

  const LAYOUTS = ["text", "text-image", "text-list"] as const;
  type Layout = (typeof LAYOUTS)[number];

  const navClick = captureClickThis("home section");

  interface ListItem {
    title: string;
    href: string;
    safeHref: string | undefined;
  }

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
      ? sublinks.map((s) => ({
          title: s.title,
          href: s.link,
          safeHref: safeLinkHref(s.link),
        }))
      : poemsFromRelation().map((p) => {
          const href = `/poems/${p.id}/${cleanUrlSlug(p.attributes.title)}`;
          return {
            title: p.attributes.title,
            href,
            safeHref: safeLinkHref(href),
          };
        }),
  );

  const heading = $derived(
    listHeading ?? (sublinks?.length ? undefined : "My Favorites"),
  );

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
  const titleHref = $derived(safeLinkHref(link));
</script>

{#snippet sectionHeading()}
  <h2>
    {#if titleHref}
      <a onclick={onTitleClick} href={titleHref}>{title}</a>
    {:else}
      {title}
    {/if}
  </h2>
  <p>{description}</p>
{/snippet}

<div
  class="rich-link layout-{layout}"
  style={`--image-content-margin: ${imageContentMargin}rem; --image-vertical-offset: ${imageVerticalOffset}rem`}
>
  {#if layout === "text-list" || layout === "text-image"}
    <div class={layout === "text-list" ? "details" : undefined}>
      {@render sectionHeading()}
    </div>
  {:else}
    {@render sectionHeading()}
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
            {#if item.safeHref}
              <a
                onclick={() =>
                  navClick(
                    sublinks?.some((s) => s.link === item.href)
                      ? `sublink ${item.title}`
                      : `poem ${item.title}`,
                  )}
                href={item.safeHref}
              >
                {item.title}
              </a>
            {:else}
              {item.title}
            {/if}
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
    margin-right: var(--image-content-margin);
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
    margin-top: var(--image-vertical-offset);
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
