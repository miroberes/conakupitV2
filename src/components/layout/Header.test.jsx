import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import theme from "../../theme";
import { ColorSchemeProvider } from "../../contexts/ColorSchemeContext";
import Header from "./Header";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

function renderHeader(props = {}) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ColorSchemeProvider>
          <Header
            isAuthenticated={false}
            toggleSideMenu={() => {}}
            {...props}
          />
        </ColorSchemeProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

afterEach(async () => {
  await i18n.changeLanguage("sk");
});

describe("Header app name", () => {
  it("shows the Slovak app name linking to home", () => {
    renderHeader();

    const appName = screen.getByText("Čo nakúpiť");
    expect(appName).toBeInTheDocument();
    expect(appName.closest("a")).toHaveAttribute("href", "/");
  });

  it("shows the English app name after switching language", async () => {
    await i18n.changeLanguage("en");
    renderHeader();

    expect(screen.getByText("What to buy")).toBeInTheDocument();
  });
});
