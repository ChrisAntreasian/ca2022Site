<script lang="ts">
  import FullScreen from "#lib/Fullscreen/index.svelte";
  import PostHeader from "#lib/Article/PostHeader.svelte";
  import { captureBehavior, captureDetails } from "#lib/analytics";

  import type { LegoMocCreation } from "../[...id]/+page.server";

  interface Props {
    creation: LegoMocCreation;
    actionHref?: string | null;
    actionLabel?: string;
  }

  let {
    creation,
    actionHref = null,
    actionLabel = "Edit post",
  }: Props = $props();

  let selectedKey: number | null = $state(null);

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
    selectedKey = next.key;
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
    <article class="creation">
      <PostHeader title={creation.title} {actionHref} {actionLabel} />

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
              btnOffset={100}
              {paginateItem}
              {paginationDetails}
            />
          </div>
          <figcaption>
            {#if activeImage.dateLabel}
              <div class="moc-date">{activeImage.dateLabel}</div>
            {/if}
            {#if activeImage.description}
              <div class="moc-description">{activeImage.description}</div>
            {/if}
          </figcaption>
        </figure>

        <h4>Screenshots</h4>
        <ul class="shots">
          {#each creation.images as image (image.key)}
            <li class:selected={activeImage?.key === image.key}>
              <button
                type="button"
                class="shot"
                onclick={() => (selectedKey = image.key)}
              >
                <img src={image.url} alt={image.alt} />
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty-images">This moc has no images yet.</p>
      {/if}
    </article>
  </div>
</section>

<style>
  .lego-mocs {
    width: 66.66%;
    display: flex;
    justify-content: center;
    padding: 1.3333rem 2rem 2rem;
  }

  .wrap {
    width: 100%;
    position: relative;
  }

  .moc-figure {
    margin: 1rem 0 2rem;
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
    margin-top: 1rem;
  }

  figcaption {
    font-family: "josefin-italic";
    font-size: 1rem;
  }

  .moc-date {
    font-family: "josefin-bold";
  }

  h4 {
    margin-top: 1rem;
  }

  .shots {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 1rem;
    margin-top: 0.5rem;
  }

  .shots li {
    display: flex;
    width: calc((100% - 2rem) / 3);
    aspect-ratio: 1 / 0.75;
    border: var(--space-md) solid var(--bg-dk);
    border-radius: 0.333rem;
    box-sizing: border-box;
    overflow: hidden;
    transition: border 250ms ease-out;
  }

  .shots li:hover {
    border-color: var(--bg-lt);
  }

  .shot {
    display: flex;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .shot img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  @media (max-width: 767.98px) {
    .lego-mocs {
      width: 100%;
      padding: 1.3333rem 1rem 2rem;
    }

    .wrap {
      max-width: 30rem;
    }

    .shots {
      flex-direction: column;
      align-items: center;
    }

    .shots li {
      width: 100%;
      aspect-ratio: initial;
      border: none;
      justify-content: center;
    }
  }
</style>
