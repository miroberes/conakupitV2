import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { ColorSchemeProvider } from "../../contexts/ColorSchemeContext";
import ThemeSwitcher from "./ThemeSwitcher";

function renderSwitcher() {
  return render(
    <ThemeProvider theme={theme}>
      <ColorSchemeProvider>
        <ul>
          <ThemeSwitcher />
        </ul>
      </ColorSchemeProvider>
    </ThemeProvider>,
  );
}

function openMenu() {
  return userEvent.click(screen.getByRole("button", { name: "Motív" }));
}

afterEach(() => {
  localStorage.clear();
});

describe("ThemeSwitcher", () => {
  it("shows all three options when opened, with system marked as active by default", async () => {
    renderSwitcher();
    await openMenu();

    expect(screen.getByText(/Svetlý/)).toBeInTheDocument();
    expect(screen.getByText(/Tmavý/)).toBeInTheDocument();
    expect(screen.getByText(/Systém ✓/)).toBeInTheDocument();
  });

  it("switches to dark and persists the choice", async () => {
    renderSwitcher();
    await openMenu();
    await userEvent.click(screen.getByText(/Tmavý/));

    expect(localStorage.getItem("colorScheme")).toBe("dark");

    await openMenu();
    expect(screen.getByText(/Tmavý ✓/)).toBeInTheDocument();
  });

  it("switches back to following the system after an override", async () => {
    renderSwitcher();
    await openMenu();
    await userEvent.click(screen.getByText(/^☀️ Svetlý/));
    expect(localStorage.getItem("colorScheme")).toBe("light");

    await openMenu();
    await userEvent.click(screen.getByText(/Systém/));

    expect(localStorage.getItem("colorScheme")).toBeNull();
  });
});
