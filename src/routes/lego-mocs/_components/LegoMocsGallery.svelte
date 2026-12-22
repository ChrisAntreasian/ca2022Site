<script lang="ts">
  import FullScreen from "#lib/Fullscreen/index.svelte";
  import { captureBehavior, captureDetails } from "#lib/analytics";

  import type { LegoMocCreation } from "../[...id]/+page.server";

  interface Props {
    creation: LegoMocCreation;
    selectedKey?: number | null;
    onSelectImage?: (key: number) => void;
    actionHref?: string | null;
    actionLabel?: string;
  }

  let {
    creation,
    selectedKey = null,
    onSelectImage,
    actionHref = null,
    actionLabel = "Edit post",
  }: Props = $props();

  const activeImage = $derived(
    creation.images.find((image) => image.key === selectedKey) ??
      creation.images[0] ??
      null,
  );

  const position = $derived(
    activeImage
      ? creation.images.findIndex((image) => image.key === activeImage.key)
      : -1,
  );

  const paginationDetails = $derived({
    length: creation.images.length,
    position,
  });

  const paginateItem = (key?: string) => (step: number) => {
    const next = creation.images[position + step];
    if (!next) return;
    onSelectImage?.(next.key);
    if (key) {
      captureBehavior(
        `${key} click paginate`,
        captureDetails(
          { id: next.key, name: creation.title },
          { direction: step > 0 ? "next" : "last" },
        ),
      );
    }
  };
</script>

<section class="lego-mocs">
  <div class="wrap">
    {#if actionHref}
      <div class="actions">
        <a class="post-action-link" href={actionHref}>{actionLabel}</a>
      </div>
    {/if}

    <article class="creation">
      <h2>{creation.title}</h2>

      {#if activeImage}
        <figure class="moc-figure">
          <div class="moc-media">
            <img src={activeImage.url} alt={activeImage.alt} />
            <FullScreen
              id={activeImage.key}
              title={creation.title}
              img={activeImage.url}
              altText={activeImage.alt}
              analyticsKey="Lego Mocs"
              btnOffset={0}
              {paginateItem}
              {paginationDetails}
            />
          </div>
          <figcaption>
            {#if activeImage.dateLabel}
              <span class="moc-date">{activeImage.dateLabel}</span>
            {/if}
            {#if activeImage.description}
              <span class="moc-description">{activeImage.description}</span>
            {/if}
          </figcaption>
        </figure>
      {:else}
        <p class="empty-images">This moc has no images yet.</p>
      {/if}
    </article>
  </div>
</section>

<style>
  .lego-mocs {
    width: 100%;
    display: flex;
    justify-content: center;
    padding: calc(var(--space-md) + 1rem) 1rem 3rem;
  }

  .wrap {
    width: 100%;
    max-width: var(--wrapper-width, 60rem);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 1rem;
  }

  .post-action-link {
    display: inline-flex;
    align-items: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--bg-dk);
    text-decoration: none;
    font-family: var(--font-jsf);
    font-size: 1.15rem;
    line-height: 1.5rem;
  }

  .post-action-link:hover {
    color: var(--bg-lt);
  }

  .creation {
    margin-bottom: 3rem;
  }

  .creation h2 {
    font-family: var(--font-jsf);
    margin-bottom: 1rem;
  }

  .moc-figure {
    margin: 0 0 2rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .moc-media {
    position: relative;
    display: inline-block;
    max-width: 100%;
  }

  .moc-media img {
    display: block;
    max-width: 100%;
    height: auto;
  }

  .empty-images {
    font-family: "josefin-italic";
  }

  figcaption {
    display: flex;
    gap: 0.75rem;
    flex-wrap: wrap;
    font-family: "josefin-italic";
    font-size: 1rem;
  }

  .moc-date {
    font-family: "josefin-bold";
  }
</style>
