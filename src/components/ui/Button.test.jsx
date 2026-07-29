import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import Button from "./Button";

function renderWithTheme(ui) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);
}

describe("Button", () => {
  it("renders nothing when visible is false", () => {
    renderWithTheme(
      <Button visible={false} btnType="plain">
        Click
      </Button>,
    );

    expect(screen.queryByText("Click")).not.toBeInTheDocument();
  });

  it("disables the underlying button when disabled is true", () => {
    renderWithTheme(
      <Button visible disabled btnType="plain">
        Click
      </Button>,
    );

    expect(screen.getByText("Click")).toBeDisabled();
  });

  it("gives plain and warning variants different background colors", () => {
    renderWithTheme(
      <>
        <Button visible btnType="plain">
          Plain
        </Button>
        <Button visible btnType="warning">
          Warning
        </Button>
      </>,
    );

    const plainColor = getComputedStyle(
      screen.getByText("Plain"),
    ).backgroundColor;
    const warningColor = getComputedStyle(
      screen.getByText("Warning"),
    ).backgroundColor;

    expect(plainColor).not.toBe(warningColor);
    expect(plainColor).toBe("rgb(51, 71, 122)"); // theme.colors.ink #33477a
    expect(warningColor).toBe("rgba(179, 38, 30, 0.08)"); // theme.colors.dangerTint
  });
});
