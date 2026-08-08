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
});
