import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import "../i18n";
import theme from "../theme";
import MaintenancePage from "./MaintenancePage";

function renderMaintenancePage() {
  return render(
    <ThemeProvider theme={theme}>
      <MaintenancePage />
    </ThemeProvider>,
  );
}

describe("MaintenancePage", () => {
  it("shows the translated maintenance title and body", () => {
    renderMaintenancePage();

    expect(screen.getByText("Prebieha údržba")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Práve prebieha údržba aplikácie. Skúste to prosím neskôr.",
      ),
    ).toBeInTheDocument();
  });

  it("sets the app's body font on the page wrapper, since this page bypasses Layout's GlobalStyle", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(
      join(__dirname, "./MaintenancePage.jsx"),
      "utf-8",
    );

    const wrapperBlock = source.match(/const Wrapper = styled\.div`[^`]*`/)[0];
    expect(wrapperBlock).toMatch(
      /font-family:\s*\$\{\(props\) => props\.theme\.font\.body\}/,
    );
  });
});
