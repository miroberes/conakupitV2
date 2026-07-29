import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import theme from "../../theme";
import { ColorSchemeProvider } from "../../contexts/ColorSchemeContext";
import NavigationItems from "./NavigationItems";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

function renderNavigationItems(isAuthenticated) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ColorSchemeProvider>
          <NavigationItems
            isAuthenticated={isAuthenticated}
            close={() => {}}
          />
        </ColorSchemeProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

afterEach(async () => {
  await i18n.changeLanguage("sk");
});

describe("NavigationItems captions", () => {
  it("shows the Slovak Domov caption when logged out", () => {
    renderNavigationItems(false);
    expect(screen.getByText("Domov")).toBeInTheDocument();
  });

  it("shows the Slovak Prihlásiť caption when logged out", () => {
    renderNavigationItems(false);
    expect(screen.getByText("Prihlásiť")).toBeInTheDocument();
  });
});

describe("NavigationItems captions in English", () => {
  it("shows the English Home/Log in captions after switching language", async () => {
    await i18n.changeLanguage("en");
    renderNavigationItems(false);

    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("Log in")).toBeInTheDocument();
  });
});
