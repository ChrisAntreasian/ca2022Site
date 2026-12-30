import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import SelectHarness from "./SelectHarness.svelte";

const button = () => screen.getByRole("button", { name: /Demo select/ });

const openList = async () => {
  await fireEvent.click(button());

  return screen.getByRole("listbox", { name: "Demo select" });
};

const optionAt = (list: HTMLElement, index: number) =>
  list.querySelectorAll('[role="option"]')[index] as HTMLElement;

describe("Select.svelte", () => {
  it("renders the label and a closed button showing the placeholder when no option matches", () => {
    const { container } = render(SelectHarness);

    expect(screen.getByText("Demo select")).toBeInTheDocument();
    expect(button().textContent).toContain("Choose an option");
    expect(container.querySelector('[role="listbox"]')).not.toBeInTheDocument();
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens a listbox with every option when the button is clicked", async () => {
    render(SelectHarness);
    const list = await openList();

    const options = list.querySelectorAll('[role="option"]');

    expect(options).toHaveLength(3);
    expect(options[0]?.textContent).toContain("Text");
    expect(options[2]?.textContent).toContain("Text with list");
    expect(button().getAttribute("aria-expanded")).toBe("true");
  });

  it("clicking an option updates the bindable value, closes the list and returns focus to the button", async () => {
    const { container } = render(SelectHarness);
    const list = await openList();

    await fireEvent.click(optionAt(list, 2));

    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(screen.getByTestId("current-value").textContent).toBe("text-list");
    expect(button().textContent).toContain("Text with list");
    expect(document.activeElement).toBe(button());
  });

  it("marks the selected option with aria-selected and a check indicator", async () => {
    render(SelectHarness);
    const list = await openList();

    await fireEvent.click(optionAt(list, 1));
    const reopened = await openList();
    const selected = reopened.querySelectorAll('[role="option"]')[1];

    expect(selected?.getAttribute("aria-selected")).toBe("true");
    expect(selected?.querySelector(".select__check")?.textContent).toBe("✓");
    expect(selected?.className).toContain("select__option--selected");
  });

  it("fires onchange with the chosen value", async () => {
    const onchange = vi.fn();
    render(SelectHarness, { onchange });
    const list = await openList();

    await fireEvent.click(optionAt(list, 0));

    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith("text");
  });

  it("carries the value into a hidden form input when a name is given", async () => {
    const { container } = render(SelectHarness, { name: "style" });
    const hidden = container.querySelector(
      'input[type="hidden"]',
    ) as HTMLInputElement;

    expect(hidden?.name).toBe("style");
    expect(hidden?.value).toBe("");

    const list = await openList();

    await fireEvent.click(optionAt(list, 1));

    expect(hidden?.value).toBe("text-image");
  });

  it("renders no hidden input when no name is given", () => {
    const { container } = render(SelectHarness);

    expect(
      container.querySelector('input[type="hidden"]'),
    ).not.toBeInTheDocument();
  });

  it("Escape closes the list and returns focus to the button", async () => {
    const { container } = render(SelectHarness);
    const list = await openList();

    await fireEvent.keyDown(list, { key: "Escape" });

    expect(container.querySelector('[role="listbox"]')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(button());
  });

  it("ArrowDown, End and Enter move the active option and select it", async () => {
    const { container } = render(SelectHarness);
    const list = await openList();

    await fireEvent.keyDown(list, { key: "ArrowDown" });

    expect(list.getAttribute("aria-activedescendant")).toBe("demo-option-1");

    await fireEvent.keyDown(list, { key: "End" });

    expect(list.getAttribute("aria-activedescendant")).toBe("demo-option-2");

    await fireEvent.keyDown(list, { key: "Enter" });

    expect(container.querySelector('[role="listbox"]')).not.toBeInTheDocument();
    expect(screen.getByTestId("current-value").textContent).toBe("text-list");
    expect(document.activeElement).toBe(button());
  });

  it("ArrowUp clamps at the first option and Home returns to it", async () => {
    render(SelectHarness);
    const list = await openList();

    await fireEvent.keyDown(list, { key: "ArrowUp" });

    expect(list.getAttribute("aria-activedescendant")).toBe("demo-option-0");

    await fireEvent.keyDown(list, { key: "ArrowDown" });
    await fireEvent.keyDown(list, { key: "Home" });

    expect(list.getAttribute("aria-activedescendant")).toBe("demo-option-0");
  });

  it("Space selects the active option", async () => {
    render(SelectHarness);
    const list = await openList();

    await fireEvent.keyDown(list, { key: "ArrowDown" });
    await fireEvent.keyDown(list, { key: " " });

    expect(screen.getByTestId("current-value").textContent).toBe("text-image");
  });

  it("ArrowDown on the closed button opens the list", async () => {
    const { container } = render(SelectHarness);

    await fireEvent.keyDown(button(), { key: "ArrowDown" });

    expect(container.querySelector('[role="listbox"]')).toBeInTheDocument();
  });

  it("clicking outside the component closes the list", async () => {
    const { container } = render(SelectHarness);
    await openList();

    await fireEvent.click(document.body);

    expect(container.querySelector('[role="listbox"]')).not.toBeInTheDocument();
  });

  it("returns focus to the button when the list closes because focus fell nowhere", async () => {
    const { container } = render(SelectHarness);
    const list = await openList();

    await fireEvent.focusOut(list, { relatedTarget: null });

    expect(container.querySelector('[role="listbox"]')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(button());
  });

  it("leaves focus alone when it moves to another element as the list closes", async () => {
    const { container } = render(SelectHarness);
    const list = await openList();
    const other = document.createElement("input");

    await fireEvent.focusOut(list, { relatedTarget: other });

    expect(container.querySelector('[role="listbox"]')).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(button());
  });

  it("describes the required state on the button with hidden text", () => {
    render(SelectHarness, { required: true });

    expect(button().getAttribute("aria-describedby")).toContain(
      "demo-required",
    );
    expect(screen.getByText("Required")).toBeInTheDocument();
  });

  it("shows the error state on the button and as an alert", () => {
    render(SelectHarness, { error: "Pick one." });

    expect(button().className).toContain("form-control--error");
    expect(screen.getByRole("alert").textContent).toBe("Pick one.");
    expect(button().getAttribute("aria-describedby")).toBe("demo-error");
  });

  it("opens on the selected option when a value already matches", async () => {
    render(SelectHarness);
    const list = await openList();

    await fireEvent.click(optionAt(list, 1));
    const reopened = await openList();

    expect(reopened.getAttribute("aria-activedescendant")).toBe(
      "demo-option-1",
    );
  });
});
