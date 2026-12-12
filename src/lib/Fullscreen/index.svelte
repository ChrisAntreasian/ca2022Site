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
  let fsImg: HTMLImageElement | undefined = $state(undefined);
  let pageControl: HTMLDivElement | undefined = $state(undefined);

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

  // Publish the rendered image's half-width so the pagination buttons can hug the
  // image edges (see .page-control). One observer, CSS does the placement — no
  // layout reads per frame. The image is always viewport-centered, so its edges
  // are 50vw ± --img-half.
  $effect(() => {
    if (!displayImg || !fsImg || !pageControl) return;
    const ro = new ResizeObserver(([entry]) => {
      pageControl?.style.setProperty(
        "--img-half",
        `${entry.contentRect.width / 2}px`,
      );
    });
    ro.observe(fsImg);
    return () => ro.disconnect();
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
    <img src={`${img}`} alt={altText} class="fs" bind:this={fsImg} />
  </div>
  {#if needsLast || needsNext}
    <div
      class="page-control"
      bind:this={pageControl}
      transition:fade|global={transitionConfig}
    >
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
       width, a tall one by the viewport height. The vertical headroom keeps the image clear of
       the close control and the viewport edges; pagination is fixed to the viewport (see
       .page-control), so it needs no space below the image. Replaces the old JS measurement,
       which capped landscape images at the 75rem content column and ignored viewports wider
       than that. */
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
    /* The image centers in the viewport; pagination lives outside .wrap and is fixed to the
       viewport (.page-control) so it never moves with the image. .wrap keeps a transform for
       the open/close scale, which is why the buttons can't be fixed-position inside it. */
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
  /* Vertically pinned to the viewport center; horizontally each button hugs its side of
     the rendered image (edges at 50vw ± --img-half, measured by the ResizeObserver) with
     a 1.5rem gap, clamped to 1rem from the viewport edge so it never leaves the screen.
     Buttons therefore move only when the image itself resizes, and then move *with* it.
     The bar itself is click-through so the empty band still reaches the overlay
     (click-to-close); only the buttons are interactive. */
  .page-control {
    position: fixed;
    top: 50%;
    left: 0;
    right: 0;
    height: 0; /* children hang off this line, centered on it */
    z-index: 201;
    pointer-events: none;
  }
  .page-control .pagination-link {
    pointer-events: auto;
    position: absolute;
    top: -1.5rem; /* center the 3rem button on the 50% line */
    width: 3rem;
    height: 3rem;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .page-control .last {
    left: max(1rem, calc(50vw - var(--img-half, 15rem) - 4.5rem));
  }
  .page-control .next {
    right: max(1rem, calc(50vw - var(--img-half, 15rem) - 4.5rem));
  }
  .pagination-link.disabled {
    pointer-events: none;
    cursor: default;
    opacity: 0;
  }
  @media (max-width: 767.98px) {
    .btn,
    .bg-overlay,
    .wrap,
    .page-control {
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
