<script lang="ts">
  import Select from "#lib/form/Select.svelte";

  interface Props {
    name?: string;
    error?: string;
    required?: boolean;
    onchange?: (value: string) => void;
  }

  let { name, error, required, onchange }: Props = $props();

  let value = $state("");

  const options = [
    { value: "text", label: "Text" },
    { value: "text-image", label: "Text with image" },
    { value: "text-list", label: "Text with list" },
  ];
</script>

<Select
  id="demo"
  {name}
  label="Demo select"
  bind:value
  {options}
  placeholder="Choose an option"
  {error}
  {required}
  {onchange}
/>

<p data-testid="current-value">{value}</p>
