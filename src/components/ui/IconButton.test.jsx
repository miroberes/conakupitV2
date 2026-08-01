import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import IconButton from "./IconButton";
import { DeleteIcon } from "./icons";

function renderButton(props = {}) {
  const clicked = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <IconButton
        icon={DeleteIcon}
        altName="zmazať položku katalógu"
        clicked={clicked}
        {...props}
      />
    </ThemeProvider>,
  );
  return clicked;
}

describe("IconButton", () => {
  it("sets aria-label and title from altName, for screen readers and hover alike", () => {
    renderButton();
    const button = screen.getByRole("button", {
      name: "zmazať položku katalógu",
    });
    expect(button).toHaveAttribute("title", "zmazať položku katalógu");
  });

  it("calls clicked when pressed", async () => {
    const clicked = renderButton();
    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
