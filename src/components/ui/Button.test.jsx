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
    expect(plainColor).toBe("rgb(42, 42, 114)"); // theme.mainBlue #2a2a72
    expect(warningColor).toBe("rgb(255, 164, 0)"); // theme.mainYellow #ffa400
  });
});
