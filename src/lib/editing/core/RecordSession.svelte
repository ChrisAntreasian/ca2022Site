<script lang="ts" generics="T">
  import type { Snippet } from "svelte";

  interface Props<T> {
    incoming: T;
    value: T;
    children?: Snippet;
  }

  let { incoming, value = $bindable(), children }: Props<T> = $props();

  $effect(() => {
    value = incoming;
  });
</script>

{@render children?.()}
