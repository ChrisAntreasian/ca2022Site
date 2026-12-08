<script lang="ts">
  import { scale, fade } from "svelte/transition";

  import { noScroll } from "#lib/body";
  import fullscreenIcon from "./fullscreen.svg";
  import { fromRem, toRem } from "#lib/spacing";
  import { captureDetails, captureBehavior } from "#lib/analytics";
  import Arrow from "#lib/arrow/Arrow.svelte";
  import { onMount } from "svelte";

  interface FullscreenProps {
    id: number;
    title: string;
    img: string;
    altText: string;
    analyticsKey: string;
    btnOffset?: number;
    targetImage?: string | null;
    paginateItem?: (s?: string) => (n: number) => void;
    paginationDetails?: {
      length: number;
      position: number;
    } | null;
    onClose?: () => void;
    onOpen?: (id: number) => void;
  }

  let {
    id,
    title,
    img,
    altText,
    analyticsKey,
    btnOffset = 50,
    targetImage = null,
    paginateItem = () => () => null,
    paginationDetails = null,
    onClose = () => null,
    onOpen = () => null,
  }: FullscreenProps = $props();

  let displayBg = $state(false);
  let displayImg = $state(false);
  let windowWidth = $state(0);

  const transitionConfig = { duration: 400 };
  const mkCaptureDetails = captureDetails((() => ({ id: id, name: title }))());

  const wrapperWidth = fromRem(75);

  let maxOverlayWidth = $derived(
    (windowWidth <= wrapperWidth ? windowWidth : wrapperWidth) - fromRem(4),
  );

  onMount(() => {
    onOpen(id);
  });

  const open = () => {
    displayBg = displayImg = true;
    onOpen(id);
    captureBehavior(`${analyticsKey} click open fullscreen`, mkCaptureDetails);
  };
  const close = () => {
    displayBg = displayImg = false;
    onClose();
    captureBehavior(`${analyticsKey} click close fullscreen`, mkCaptureDetails);
  };

  let needsNext: boolean | null = $state(false);
  let needsLast: boolean | null = $state(false);

  const paginateFullscreen = (() =>
    paginateItem
      ? paginateItem(`${analyticsKey} paginate fullscreen`)
      : null)();

  const setNeedsLast = () => {
    if (!paginateFullscreen || !paginationDetails) return false;
    return paginationDetails.position + 1 < paginationDetails.length;
  };

  const setNeedsFirst = () => {
    if (!paginateFullscreen || !paginationDetails) return false;
    return paginationDetails.position !== 0;
  };

  $effect(() => {
    if (paginateFullscreen && paginationDetails) {
      needsLast = setNeedsLast();
      needsNext = setNeedsFirst();
    }
  });
</script>

<svelte:window bind:innerWidth={windowWidth} />
<svelte:body use:noScroll={displayBg} />

{#if targetImage}
  <button onclick={open} onkeypress={open} class="img open">
    <img src={targetImage} alt="click for fullscreen" />
  </button>
{:else}
  <button
    onclick={open}
    onkeypress={open}
    class="btn btn-bg open"
    style={`--btn-offset: ${btnOffset}%`}
  >
    <img src={fullscreenIcon} alt="click for fullscreen" />
  </button>
{/if}

{#if displayBg}
  <div
    class="bg-overlay"
    role="button"
    tabindex="0"
    onclick={close}
    onkeypress={close}
    transition:fade|global={transitionConfig}
    aria-label="Close fullscreen"
  ></div>
{/if}

{#if displayImg}
  <div class="wrap" transition:scale|global={transitionConfig}>
    <div
      class="close-control modal-control-wrap"
      style={`--width: ${toRem(maxOverlayWidth) - 2}rem`}
    >
      <button onclick={close} onkeypress={close} class="btn btn-bg close">
        x
      </button>
    </div>
    <img src={`${img}`} alt={altText} class="fs" />
    {#if needsLast || needsNext}
      <div class="page-control">
        <button
          class:disabled={!needsNext}
          class="pagination-link last btn-bg"
          onclick={() => paginateFullscreen && paginateFullscreen(-1)}
          onkeypress={() => paginateFullscreen && paginateFullscreen(-1)}
        >
          <Arrow color="white" size="medium" direction="left" />
        </button>
        <button
          class:disabled={!needsLast}
          class="pagination-link next btn-bg"
          onclick={() => paginateFullscreen && paginateFullscreen(1)}
          onkeypress={() => paginateFullscreen && paginateFullscreen(1)}
        >
          <Arrow color="white" size="medium" direction="right" />
        </button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .img,
  .btn {
    cursor: pointer;
  }
  .btn-bg {
    height: 3rem;
    background: var(--off-bk);
    border-radius: var(--space-md);
    color: white;
    opacity: 0.85;
  }
  .btn {
    height: 2rem;
    width: 2rem;
    background: var(--off-bk);
    border-radius: var(--space-md);
    color: white;
    opacity: 0.85;
  }
  .btn:hover {
    opacity: 1;
  }
  .img img {
    height: auto;
    width: 20rem;
    margin-left: -25%;
    object-fit: fill;
  }

  img.fs {
    /* Fill the available area along the longest edge: a wide image is bounded by the viewport
       width, a tall one by the viewport height. The vertical headroom keeps the pagination row
       (1.5rem gap + 3rem buttons) clear of the image's bottom edge. Replaces the old JS
       measurement, which capped landscape images at the 75rem content column and ignored
       viewports wider than that. */
    max-width: calc(100vw - 4rem);
    max-height: calc(100vh - 8rem);
  }
  .btn.open {
    position: absolute;
    bottom: 0.5rem;
    right: 0.5rem;
    left: var(--btn-offset);
    margin-left: -3rem;
    z-index: 1;
  }
  .btn.close {
    height: 3.5rem;
    width: 3.5rem;
    font-size: 2.75rem;
    line-height: 3.5rem;
    text-align: center;
    top: 0;
    left: 0;
    margin-left: var(--position);
  }
  .wrap {
    height: 100%;
    position: fixed;
    top: 0;
    left: 50%;
    transform: translate(-50%);
    z-index: 200;
    /* The image centers in the viewport and the pagination row flows directly below it,
       spaced by .page-control's margin instead of pinned to the window's bottom edge. */
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .modal-control-wrap {
    position: fixed;
    width: var(--width);
    left: 50%;
    transform: translate(-50%);
    display: flex;
  }

  .close-control {
    justify-content: flex-end;
    top: 0;
  }
  .page-control {
    display: flex;
    justify-content: center;
    margin-top: 1.5rem;
  }
  .pagination-link.disabled {
    pointer-events: none;
    cursor: default;
    opacity: 0;
  }
  .pagination-link.last {
    margin-right: 3rem;
  }
  .pagination-link.next {
    margin-left: 3rem;
  }
  @media (max-width: 767.98px) {
    .btn,
    .bg-overlay,
    .wrap {
      display: none;
    }
    .img {
      cursor: default;
      pointer-events: none;
    }
    .img img {
      width: 100%;
      height: auto;
      margin-left: 0;
    }
  }
</style>
