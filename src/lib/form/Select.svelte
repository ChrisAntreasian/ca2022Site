<script lang="ts">
  interface SelectOption {
    value: string;
    label: string;
  }

  interface Props {
    id: string;
    name?: string;
    label: string;
    value?: string;
    options: ReadonlyArray<SelectOption>;
    placeholder?: string;
    required?: boolean;
    description?: string;
    error?: string;
    onchange?: (value: string) => void;
  }

  let {
    id,
    name,
    label,
    value = $bindable(),
    options,
    placeholder,
    required = false,
    description,
    error,
    onchange,
  }: Props = $props();

  let open = $state(false);
  let activeIndex = $state(0);
  let rootEl = $state<HTMLElement | null>(null);
  let buttonEl = $state<HTMLButtonElement | null>(null);
  let listEl = $state<HTMLUListElement | null>(null);

  const selectedIndex = $derived(
    options.findIndex((option) => option.value === value),
  );

  const displayLabel = $derived(
    selectedIndex === -1
      ? (placeholder ?? "")
      : (options[selectedIndex]?.label ?? ""),
  );

  const describedBy = $derived(
    [error ? `${id}-error` : "", required ? `${id}-required` : ""]
      .filter(Boolean)
      .join(" ") || undefined,
  );

  $effect(() => {
    if (open) listEl?.focus();
  });

  const openList = () => {
    activeIndex = selectedIndex === -1 ? 0 : selectedIndex;
    open = true;
  };

  const closeList = () => {
    open = false;
  };

  const toggle = () => {
    if (open) {
      closeList();
      buttonEl?.focus();
    } else {
      openList();
    }
  };

  const choose = (index: number) => {
    const option = options[index];

    if (!option) return;

    value = option.value;
    open = false;
    buttonEl?.focus();
    onchange?.(option.value);
  };

  const moveActive = (next: number) => {
    activeIndex = Math.min(Math.max(next, 0), options.length - 1);
    const target = listEl?.children[activeIndex];

    if (target instanceof HTMLElement) {
      target.scrollIntoView?.({ block: "nearest" });
    }
  };

  const onKeydown = (event: KeyboardEvent) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openList();
      }

      return;
    }

    switch (event.key) {
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeList();
        buttonEl?.focus();
        break;
      case "ArrowDown":
        event.preventDefault();
        moveActive(activeIndex + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveActive(activeIndex - 1);
        break;
      case "Home":
        event.preventDefault();
        moveActive(0);
        break;
      case "End":
        event.preventDefault();
        moveActive(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(activeIndex);
        break;
    }
  };

  const onFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;

    if (!rootEl?.contains(next)) {
      open = false;

      if (!next || next === document.body) buttonEl?.focus();
    }
  };

  const onGlobalClick = (event: MouseEvent) => {
    if (open && !rootEl?.contains(event.target as Node | null)) {
      open = false;
    }
  };
</script>

<svelte:window onclick={onGlobalClick} />

<div class="select" bind:this={rootEl} onfocusout={onFocusOut}>
  <label class="form-field" for={id}>
    <span class="form-field__label">
      {label}
      {#if required}<span class="select__required" aria-hidden="true">
          *
        </span>{/if}
    </span>
    {#if description}
      <span class="form-field__description">{description}</span>
    {/if}
    {#if required}
      <span id="{id}-required" class="select__required-text">Required</span>
    {/if}
    <button
      type="button"
      bind:this={buttonEl}
      {id}
      class="form-control select__button"
      class:form-control--error={!!error}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-describedby={describedBy}
      onclick={toggle}
      onkeydown={onKeydown}
    >
      <span class="select__value">{displayLabel}</span>
      <span class="select__chevron" aria-hidden="true">&#9662;</span>
    </button>
    {#if error}
      <span id="{id}-error" class="form-field__error" role="alert">
        {error}
      </span>
    {/if}
  </label>

  {#if open}
    <ul
      bind:this={listEl}
      id="{id}-listbox"
      class="select__list"
      role="listbox"
      aria-label={label}
      tabindex="-1"
      aria-activedescendant={activeIndex >= 0
        ? `${id}-option-${activeIndex}`
        : undefined}
      onclick={(event) => {
        const item = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-option-index]",
        );

        if (item?.dataset.optionIndex !== undefined) {
          choose(Number(item.dataset.optionIndex));
        }
      }}
      onkeydown={onKeydown}
    >
      {#each options as option, index (option.value)}
        <li
          id="{id}-option-{index}"
          role="option"
          class="select__option"
          class:select__option--selected={option.value === value}
          class:select__option--active={index === activeIndex}
          aria-selected={option.value === value}
          data-option-index={index}
          onmouseenter={() => (activeIndex = index)}
          onmousedown={(event) => event.preventDefault()}
        >
          <span class="select__check" aria-hidden="true">
            {option.value === value ? "✓" : ""}
          </span>
          <span class="select__option-label">{option.label}</span>
        </li>
      {/each}
    </ul>
  {/if}

  {#if name}
    <input type="hidden" {name} bind:value />
  {/if}
</div>

<style>
  @import "./field.css";

  .select {
    position: relative;
  }

  .select__required {
    color: var(--error, #c00);
  }

  .select__required-text {
    position: absolute;
    width: 1px;
    height: 1px;
    min-height: 1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .select__button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    text-align: left;
    cursor: pointer;
  }

  .select__value {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .select__chevron {
    flex: none;
    font-size: 0.8em;
  }

  .select__list {
    position: absolute;
    top: calc(100% + 0.25rem);
    left: 0;
    right: 0;
    z-index: 30;
    margin: 0;
    padding: 0.5rem 0;
    list-style: none;
    background: var(--w);
    border: 0.125rem solid var(--p-dk);
    border-radius: 0.25rem;
    max-height: 15rem;
    overflow-y: auto;
    box-sizing: border-box;
  }

  .select__option {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2rem;
    line-height: 2rem;
    padding: 0 0.75rem;
    cursor: pointer;
    color: var(--off-bk);
  }

  .select__check {
    flex: none;
    width: 1rem;
    text-align: center;
  }

  .select__option-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .select__option--active {
    background: var(--bg-dk);
    color: var(--w);
  }

  .select__option--selected {
    background: var(--y-md);
    color: var(--b-dk);
  }

  .select__option:hover {
    background: var(--bg-dk);
    color: var(--w);
  }
</style>
