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

function getToggle() {
  return screen.getByRole("switch", { name: "Motív" });
}

afterEach(() => {
  localStorage.clear();
});

describe("ThemeSwitcher", () => {
  it("renders as an unchecked toggle by default (system preference is light)", () => {
    renderSwitcher();

    expect(getToggle()).toHaveAttribute("aria-checked", "false");
    expect(getToggle()).toHaveTextContent("☀️");
  });

  it("switches to dark and persists the choice", async () => {
    renderSwitcher();

    await userEvent.click(getToggle());

    expect(localStorage.getItem("colorScheme")).toBe("dark");
    expect(getToggle()).toHaveAttribute("aria-checked", "true");
    expect(getToggle()).toHaveTextContent("🌙");
  });

  it("toggles back to light on a second click", async () => {
    renderSwitcher();

    await userEvent.click(getToggle());
    await userEvent.click(getToggle());

    expect(localStorage.getItem("colorScheme")).toBe("light");
    expect(getToggle()).toHaveAttribute("aria-checked", "false");
  });
});
