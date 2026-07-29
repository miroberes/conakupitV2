import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import NavigationItems from "./NavigationItems";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

function renderNavigationItems(isAuthenticated) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <NavigationItems isAuthenticated={isAuthenticated} close={() => {}} />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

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
