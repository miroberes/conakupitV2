import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import AddRowTrigger from "./AddRowTrigger";

describe("AddRowTrigger", () => {
  it("renders its label and calls onClick when clicked", async () => {
    const onClick = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <AddRowTrigger onClick={onClick}>Pridať položku</AddRowTrigger>
      </ThemeProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Pridať položku" });
    expect(trigger).toBeInTheDocument();

    await userEvent.click(trigger);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
