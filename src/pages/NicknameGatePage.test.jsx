import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import theme from "../theme";
import { useAuth } from "../contexts/AuthContext";
import NicknameGatePage from "./NicknameGatePage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

function renderPage() {
  return render(
    <ThemeProvider theme={theme}>
      <NicknameGatePage />
    </ThemeProvider>,
  );
}

describe("NicknameGatePage", () => {
  it("shows the translated title, body, input, and submit button", () => {
    useAuth.mockReturnValue({ updateNickname: vi.fn() });
    renderPage();

    expect(screen.getByText("Zvoľte si prezývku")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Prezývka")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokračovať" }),
    ).toBeInTheDocument();
  });

  it("submits the typed nickname via updateNickname", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    useAuth.mockReturnValue({ updateNickname });
    renderPage();

    await userEvent.type(screen.getByPlaceholderText("Prezývka"), "Zuzka");
    await userEvent.click(screen.getByRole("button", { name: "Pokračovať" }));

    expect(updateNickname).toHaveBeenCalledWith("Zuzka");
  });

  it("shows the error message when updateNickname rejects", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    useAuth.mockReturnValue({ updateNickname });
    renderPage();

    await userEvent.type(screen.getByPlaceholderText("Prezývka"), "Zuzka");
    await userEvent.click(screen.getByRole("button", { name: "Pokračovať" }));

    expect(
      await screen.findByText("Táto prezývka je už obsadená."),
    ).toBeInTheDocument();
  });

  it("sets the app's body font on the page wrapper, since this page bypasses Layout's GlobalStyle", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(
      join(__dirname, "./NicknameGatePage.jsx"),
      "utf-8",
    );

    const wrapperBlock = source.match(/const Wrapper = styled\.div`[^`]*`/)[0];
    expect(wrapperBlock).toMatch(
      /font-family:\s*\$\{\(props\) => props\.theme\.font\.body\}/,
    );
  });
});
