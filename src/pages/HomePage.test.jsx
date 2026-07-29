import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import theme from "../theme";
import { useAuth } from "../contexts/AuthContext";
import HomePage from "./HomePage";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: vi.fn(),
}));

function renderHomePage() {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <HomePage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("HomePage", () => {
  it("shows the translated login prompt when logged out", () => {
    useAuth.mockReturnValue({ user: null });

    renderHomePage();

    expect(screen.getByText("Pre prístup k zoznamom")).toBeInTheDocument();
    expect(screen.getByText("Prihlásenie")).toBeInTheDocument();
  });

  it("shows the translated shopping-list link and untranslated brand name when logged in", () => {
    useAuth.mockReturnValue({ user: { uid: "u1" } });

    renderHomePage();

    expect(screen.getByText("Nákupný zoznam")).toBeInTheDocument();
    expect(screen.getByText("Čo nakúpiť")).toBeInTheDocument();
  });
});
