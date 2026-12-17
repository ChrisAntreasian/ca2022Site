<script lang="ts">
  import FullScreen from "#lib/Fullscreen/index.svelte";

  interface Props {
    id: number;
    title: string;
    img: string;
    alt: string;
    analyticsKey: string;
    btnOffset?: number;
    boxClassName?: string;
  }

  let {
    id,
    title,
    img,
    alt,
    analyticsKey,
    btnOffset = 0,
    boxClassName = "",
  }: Props = $props();
</script>

<div class="fullscreen-image {boxClassName}">
  <img src={img} {alt} />
  <FullScreen {id} {title} {img} altText={alt} {analyticsKey} {btnOffset} />
</div>

<style>
  .fullscreen-image {
    position: relative;
    display: inline-block;
    max-width: 100%;
  }

  .fullscreen-image img {
    display: block;
    max-width: 100%;
    height: auto;
  }
</style>
