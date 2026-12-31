<script lang="ts">
  import type { StrapiPageDetails } from "#lib/typing/page";
  import RichLink from "./RichLink.svelte";

  interface Props {
    links: StrapiPageDetails;
  }

  let { links }: Props = $props();
</script>

<nav class="subnav-list">
  {#each links as ni (ni.id)}
    <RichLink
      title={ni.attributes.title}
      description={ni.attributes.description}
      link={ni.attributes.link}
      image={ni.attributes.image}
      sublinks={ni.attributes.sublinks}
      poems={ni.attributes.poems}
      style={ni.attributes.style}
      imageContentMargin={ni.attributes.image_content_margin}
      imageVerticalOffset={ni.attributes.image_vertical_offset}
    />
  {/each}
</nav>

<style>
  nav {
    padding: 1rem 2rem 2rem;
  }
  @media (max-width: 767.98px) {
    .subnav-list {
      padding: 1rem 0.75rem;
    }
  }
</style>
