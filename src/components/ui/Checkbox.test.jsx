import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import Checkbox from "./Checkbox";

function renderCheckbox(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <Checkbox
        checked={false}
        onChange={() => {}}
        label="mark as done"
        {...props}
      />
    </ThemeProvider>,
  );
}

describe("Checkbox", () => {
  it("exposes the unchecked state via aria-checked", () => {
    renderCheckbox({ checked: false });
    expect(
      screen.getByRole("checkbox", { name: "mark as done" }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("exposes the checked state via aria-checked", () => {
    renderCheckbox({ checked: true });
    expect(
      screen.getByRole("checkbox", { name: "mark as done" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("calls onChange when clicked", async () => {
    const onChange = vi.fn();
    renderCheckbox({ onChange });

    await userEvent.click(
      screen.getByRole("checkbox", { name: "mark as done" }),
    );

    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
