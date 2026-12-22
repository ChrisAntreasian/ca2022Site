<script lang="ts">
  interface Props {
    label: string;
    active?: boolean;
    onclick: (e: Event) => void;
  }

  let { label, active = false, onclick }: Props = $props();
</script>

<li class:active>
  <button type="button" class="sidebar-button" {onclick}>
    {label}
  </button>
</li>

<style>
  li {
    margin-bottom: 1rem;
    font-family: "josefin-bold";
  }
  button {
    background: transparent;
    border: 0;
    padding: 0;
    font: inherit;
    letter-spacing: inherit;
    color: var(--w-xl);
    text-align: left;
    cursor: pointer;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  button:hover {
    color: var(--w-dk);
  }
  li.active button {
    color: var(--y-md);
  }
  @media (max-width: 767.98px) {
    li {
      padding: 0 1.5rem;
    }
    li:first-of-type {
      padding-top: 1rem;
    }
    li:last-of-type {
      padding-bottom: 2rem;
    }
  }
</style>
