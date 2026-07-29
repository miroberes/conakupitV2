import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import theme from "../../theme";
import LanguageSwitcher from "./LanguageSwitcher";

function renderSwitcher() {
  return render(
    <ThemeProvider theme={theme}>
      <ul>
        <LanguageSwitcher />
      </ul>
    </ThemeProvider>,
  );
}

afterEach(() => {
  i18n.changeLanguage("sk");
  document.documentElement.lang = "sk";
  localStorage.clear();
});

describe("LanguageSwitcher", () => {
  it("shows both language options when opened", async () => {
    renderSwitcher();
    await userEvent.click(screen.getByText(/SK/));

    expect(screen.getByText("Slovenčina")).toBeInTheDocument();
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("switches to English and persists the choice", async () => {
    renderSwitcher();
    await userEvent.click(screen.getByText(/SK/));
    await userEvent.click(screen.getByText("English"));

    expect(i18n.language).toBe("en");
    expect(localStorage.getItem("language")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("LanguageSwitcher stored-language read-back", () => {
  it("initializes in English when localStorage already has it stored", async () => {
    localStorage.setItem("language", "en");
    vi.resetModules();
    const { default: freshI18n } = await import("../../i18n");

    expect(freshI18n.language).toBe("en");
  });
});
