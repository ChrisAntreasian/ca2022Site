<script lang="ts">
  interface Props {
    title: string;
    logo?: string;
    actionHref?: string | null;
    actionLabel?: string;
  }

  let {
    title,
    logo = undefined,
    actionHref = null,
    actionLabel = "Edit post",
  }: Props = $props();
</script>

{#if actionHref}
  <div class="article-actions">
    <a class="post-action-link" href={actionHref}>{actionLabel}</a>
  </div>
{/if}

{#if logo}
  <img src={logo} alt={title} />
{:else}
  <h3>{title}</h3>
{/if}

<style>
  .article-actions {
    position: absolute;
    top: 0;
    right: 0;
    display: flex;
    justify-content: flex-end;
  }
  .post-action-link {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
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
  img {
    height: 4rem;
  }

  @media (max-width: 767.98px) {
    .article-actions {
      position: static;
      margin: 0 0 1rem;
    }
    h3 {
      display: none;
    }
    img {
      padding-top: 1rem;
      height: 3rem;
    }
  }
</style>
