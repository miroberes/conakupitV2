import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import "../../i18n";
import theme from "../../theme";
import Footer from "./Footer";

describe("Footer", () => {
  it("renders the version prefixed with 'ver.'", () => {
    render(
      <ThemeProvider theme={theme}>
        <Footer />
      </ThemeProvider>,
    );
    expect(screen.getByText(/^ver\. /)).toBeInTheDocument();
  });
});
