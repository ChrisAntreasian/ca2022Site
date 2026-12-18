<script lang="ts">
  import FullscreenImage from "#lib/Fullscreen/FullscreenImage.svelte";

  // The same shape `the-cloud-magician/prelims/+page.server.ts` serves; declared here so this
  // component never imports across a route's `[...param]` bracket boundary, which svelte-check's
  // language tools do not resolve the way tsc does.
  interface CloudMagicianPrelim {
    id: number;
    key: number;
    url: string;
    alt: string;
    description: string;
  }

  interface Props {
    prelims: CloudMagicianPrelim[];
    categoryTitle: string;
    actionHref?: string | null;
    actionLabel?: string;
  }

  let {
    prelims,
    categoryTitle,
    actionHref = null,
    actionLabel = "Edit post",
  }: Props = $props();
</script>

<section class="cloud-magician-prelims">
  <div class="wrap">
    {#if actionHref}
      <div class="actions">
        <a class="post-action-link" href={actionHref}>{actionLabel}</a>
      </div>
    {/if}

    <h1>{categoryTitle}</h1>

    {#if prelims.length === 0}
      <p class="empty">No prelims on the page yet. Check back soon.</p>
    {/if}

    {#each prelims as prelim (prelim.id)}
      <figure class="prelim-figure">
        <FullscreenImage
          id={prelim.key}
          title={categoryTitle}
          img={prelim.url}
          alt={prelim.alt}
          analyticsKey="Cloud Magician Prelims"
        />
        {#if prelim.description}
          <figcaption>{prelim.description}</figcaption>
        {/if}
      </figure>
    {/each}

    <nav class="back-nav" aria-label="Back to The Cloud Magician">
      <a href="/the-cloud-magician">Back to The Cloud Magician</a>
    </nav>
  </div>
</section>

<style>
  .cloud-magician-prelims {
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

  .prelim-figure {
    margin: 0 0 2rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  figcaption {
    font-family: "josefin-italic";
    font-size: 1rem;
  }

  .back-nav {
    margin-top: 2rem;
    display: flex;
    justify-content: center;
  }

  .back-nav a {
    font-family: var(--font-jsf);
    font-size: 1.15rem;
    color: var(--bg-dk);
    text-decoration: none;
  }

  .back-nav a:hover {
    color: var(--bg-lt);
  }
</style>
