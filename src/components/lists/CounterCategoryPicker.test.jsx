import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CounterCategoryPicker from "./CounterCategoryPicker";

// Controlled like the real callers: the parent owns the value.
function Harness({ names, initial = "", onChange }) {
  const [value, setValue] = useState(initial);
  return (
    <ThemeProvider theme={theme}>
      <CounterCategoryPicker
        names={names}
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
      />
    </ThemeProvider>
  );
}

const select = () => screen.getByRole("combobox", { name: "Kategória" });
const optionLabels = () =>
  Array.from(select().querySelectorAll("option")).map((o) => o.textContent);

describe("CounterCategoryPicker", () => {
  it("offers no-category first, the categories alphabetically, then 'new category'", () => {
    render(<Harness names={["Vitamíny", "Minerály", "Čaje"]} />);

    expect(optionLabels()).toEqual([
      "Nezaradené",
      "Čaje",
      "Minerály",
      "Vitamíny",
      "Nová kategória…",
    ]);
  });

  it("starts on no category", () => {
    render(<Harness names={["Vitamíny"]} />);

    expect(select()).toHaveValue("");
  });

  it("reports an existing category by name", async () => {
    const onChange = vi.fn();
    render(<Harness names={["Vitamíny", "Minerály"]} onChange={onChange} />);

    await userEvent.selectOptions(select(), "Minerály");

    expect(onChange).toHaveBeenLastCalledWith("Minerály");
    expect(select()).toHaveValue("Minerály");
  });

  it("goes back to no category", async () => {
    const onChange = vi.fn();
    render(
      <Harness names={["Vitamíny"]} initial="Vitamíny" onChange={onChange} />,
    );

    await userEvent.selectOptions(select(), "");

    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("shows the current category even when it is not among the suggestions", () => {
    render(<Harness names={["Vitamíny"]} initial="Staré" />);

    expect(select()).toHaveValue("Staré");
    expect(optionLabels()).toContain("Staré");
  });

  describe("new category", () => {
    const nameInput = () => screen.getByPlaceholderText("Kategória");

    it("is hidden until 'new category' is chosen", () => {
      render(<Harness names={["Vitamíny"]} />);

      expect(
        screen.queryByPlaceholderText("Kategória"),
      ).not.toBeInTheDocument();
    });

    it("reveals a text field when chosen, and reports what is typed", async () => {
      const onChange = vi.fn();
      render(<Harness names={["Vitamíny"]} onChange={onChange} />);

      await userEvent.selectOptions(select(), "Nová kategória…");
      await userEvent.type(nameInput(), "Bylinky");

      expect(onChange).toHaveBeenLastCalledWith("Bylinky");
      expect(select()).toHaveValue("__new__");
    });

    it("clears any earlier choice when switching to a new category", async () => {
      const onChange = vi.fn();
      render(
        <Harness names={["Vitamíny"]} initial="Vitamíny" onChange={onChange} />,
      );

      await userEvent.selectOptions(select(), "Nová kategória…");

      expect(onChange).toHaveBeenLastCalledWith("");
      expect(nameInput()).toHaveValue("");
    });

    it("hides the text field again when an existing category is picked", async () => {
      render(<Harness names={["Vitamíny"]} />);
      await userEvent.selectOptions(select(), "Nová kategória…");

      await userEvent.selectOptions(select(), "Vitamíny");

      expect(
        screen.queryByPlaceholderText("Kategória"),
      ).not.toBeInTheDocument();
    });

    it("keeps the text field while typing even if the text equals an existing category", async () => {
      render(<Harness names={["Vitamín"]} />);
      await userEvent.selectOptions(select(), "Nová kategória…");

      // "Vitamín" exists, but the person is on their way to "Vitamíny"
      await userEvent.type(nameInput(), "Vitamín");
      expect(nameInput()).toBeInTheDocument();
      await userEvent.type(nameInput(), "y");

      expect(nameInput()).toHaveValue("Vitamíny");
    });
  });
});
