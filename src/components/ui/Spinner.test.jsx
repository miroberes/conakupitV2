import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import "../../i18n";
import theme from "../../theme";
import Spinner from "./Spinner";

describe("Spinner", () => {
  it("renders the translated loading status label", () => {
    render(
      <ThemeProvider theme={theme}>
        <Spinner />
      </ThemeProvider>,
    );
    expect(
      screen.getByRole("status", { name: "Loading..." }),
    ).toBeInTheDocument();
  });
});
