import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import CategoryNameField from "./CategoryNameField";

function renderField(props = {}) {
  const onChange = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <CategoryNameField
        value=""
        onChange={onChange}
        categories={["Mliečne", "Pekáreň"]}
        placeholder="Kategória"
        {...props}
      />
    </ThemeProvider>,
  );
  return { onChange };
}

describe("CategoryNameField", () => {
  it("renders the input with the given placeholder and value", () => {
    renderField({ value: "Ml" });
    expect(screen.getByPlaceholderText("Kategória")).toHaveValue("Ml");
  });

  it("shows all categories as suggestions when the input is empty", () => {
    renderField();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("filters suggestions to those matching the typed text, case-insensitively", () => {
    renderField({ value: "pek" });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("shows no suggestions when nothing matches", () => {
    renderField({ value: "zzz" });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
    expect(screen.queryByText("Pekáreň")).not.toBeInTheDocument();
  });

  it("calls onChange with the typed text", async () => {
    const { onChange } = renderField();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "M");
    expect(onChange).toHaveBeenCalledWith("M");
  });

  it("sorts suggestions alphabetically regardless of the given order", () => {
    renderField({
      categories: ["Zelenina", "Akcie týždňa", "Mliečne", "Domácnosť"],
    });

    const chips = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(chips).toEqual([
      "Akcie týždňa",
      "Domácnosť",
      "Mliečne",
      "Zelenina",
    ]);
  });

  it("excludes the given excludeCategory from the suggestions", () => {
    renderField({ excludeCategory: "Mliečne" });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("calls onChange with a suggestion's name when clicked", async () => {
    const { onChange } = renderField();
    await userEvent.click(screen.getByText("Mliečne"));
    expect(onChange).toHaveBeenCalledWith("Mliečne");
  });
});
