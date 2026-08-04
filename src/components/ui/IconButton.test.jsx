import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import IconButton from "./IconButton";
import { DeleteIcon } from "./icons";

function renderButton(props = {}) {
  const clicked = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <IconButton
        icon={DeleteIcon}
        altName="zmazať položku katalógu"
        clicked={clicked}
        {...props}
      />
    </ThemeProvider>,
  );
  return { clicked, container };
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
    const { clicked } = renderButton();
    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("rotates the icon 90deg when open is true, matching this codebase's chevron-rotation convention", () => {
    const { container } = renderButton({ open: true });
    expect(container.querySelector("svg")).toHaveStyle({
      transform: "rotate(90deg)",
    });
  });

  it("leaves the icon unrotated when open is false or omitted", () => {
    const { container: withFalse } = renderButton({ open: false });
    expect(withFalse.querySelector("svg")).toHaveStyle({
      transform: "rotate(0deg)",
    });

    const { container: withOmitted } = renderButton();
    expect(withOmitted.querySelector("svg")).toHaveStyle({
      transform: "rotate(0deg)",
    });
  });
});
