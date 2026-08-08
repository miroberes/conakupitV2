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

  it("sorts suggestions matching the typed text first, case-insensitively, without hiding the rest", () => {
    renderField({ value: "pek" });
    const chips = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(chips).toEqual(["Pekáreň", "Mliečne"]);
  });

  it("matches categories by prefix rather than substring", () => {
    renderField({
      categories: [
        "Akcie týždňa",
        "Autoveci",
        "Playwright System Test",
        "Saty",
        "testovaciakat",
      ],
      value: "a",
    });

    const chips = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(chips.slice(0, 2)).toEqual(["Akcie týždňa", "Autoveci"]);
  });

  it("keeps showing every category, alphabetically, when nothing matches", () => {
    renderField({ value: "zzz" });
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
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
    expect(chips).toEqual(["Akcie týždňa", "Domácnosť", "Mliečne", "Zelenina"]);
  });

  it("sorts all matching chips alphabetically before all non-matching chips", () => {
    renderField({
      categories: ["Zelenina", "Pečivo", "Mliečne", "Pekáreň"],
      value: "pe",
    });

    const chips = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(chips).toEqual(["Pečivo", "Pekáreň", "Mliečne", "Zelenina"]);
  });

  it("shows a divider between matching and non-matching chips when both groups are present", () => {
    renderField({ value: "pek" });
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  it("does not show a divider when the input is empty", () => {
    renderField();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });

  it("does not show a divider when nothing matches", () => {
    renderField({ value: "zzz" });
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });

  it("does not show a divider when every category matches", () => {
    renderField({ value: "e" });
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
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

  it("calls onSelect when a suggestion chip is clicked", async () => {
    const onSelect = vi.fn();
    renderField({ onSelect });
    await userEvent.click(screen.getByText("Mliečne"));
    expect(onSelect).toHaveBeenCalledWith("Mliečne");
  });
});
