<script lang="ts">
  import FullScreen from "#lib/Fullscreen/index.svelte";

  import type { LegoMocCreation } from "../[...id]/+page.server";

  interface Props {
    creations: LegoMocCreation[];
    categoryTitle: string;
    actionHref?: string | null;
    actionLabel?: string;
  }

  let {
    creations,
    categoryTitle,
    actionHref = null,
    actionLabel = "Edit post",
  }: Props = $props();
</script>

<section class="lego-mocs">
  <div class="wrap">
    {#if actionHref}
      <div class="actions">
        <a class="post-action-link" href={actionHref}>{actionLabel}</a>
      </div>
    {/if}

    <h1>{categoryTitle}</h1>

    {#if creations.length === 0}
      <p class="empty">No mocs on the page yet. Check back soon.</p>
    {/if}

    {#each creations as creation (creation.id)}
      <article class="creation">
        <h2>{creation.title}</h2>

        {#each creation.images as image (image.key)}
          <figure class="moc-figure">
            <div class="image-shell">
              <img src={image.url} alt={image.alt} />
              <FullScreen
                id={image.key}
                title={creation.title}
                img={image.url}
                altText={image.alt}
                analyticsKey="Lego Mocs"
                btnOffset={0}
              />
            </div>
            <figcaption>
              {#if image.dateLabel}
                <span class="moc-date">{image.dateLabel}</span>
              {/if}
              {#if image.description}
                <span class="moc-description">{image.description}</span>
              {/if}
            </figcaption>
          </figure>
        {/each}
      </article>
    {/each}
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

  h1 {
    font-family: var(--font-jsf);
    margin-bottom: 2rem;
  }

  .empty {
    font-family: "josefin-italic";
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

  .image-shell {
    position: relative;
    display: inline-block;
    max-width: 100%;
  }

  .image-shell img {
    display: block;
    max-width: 100%;
    height: auto;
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
