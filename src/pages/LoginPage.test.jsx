import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import theme from "../theme";
import { useAuth } from "../contexts/AuthContext";
import LoginPage from "./LoginPage";

const baseAuth = {
  user: null,
  loading: false,
  authError: null,
  showMigrationNotice: false,
  passwordResetSent: false,
  login: vi.fn(),
  signup: vi.fn(),
  resetPassword: vi.fn(),
  clearAuthError: vi.fn(),
};

vi.mock("../contexts/AuthContext", () => ({
  useAuth: vi.fn(),
}));

function renderLoginPage() {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <LoginPage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("LoginPage", () => {
  it("shows the translated login submit button and switch-mode link by default", () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();

    expect(screen.getByText("Prihlásenie")).toBeInTheDocument();
    expect(screen.getByText("Zaregistrovať sa")).toBeInTheDocument();
    expect(screen.getByText("Zabudnuté heslo?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("heslo")).toBeInTheDocument();
  });

  it("shows the login switch-mode caption when in signup mode", async () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();
    await userEvent.click(screen.getByText("Zaregistrovať sa"));

    expect(
      screen.getByText("Registrácia", { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText("Prihlásiť sa")).toBeInTheDocument();
  });

  it("shows the translated password-reset modal instructions", async () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();
    await userEvent.click(screen.getByText("Zabudnuté heslo?"));

    expect(screen.getByText("Obnovenie hesla")).toBeInTheDocument();
    expect(
      screen.getByText(/Skontrolujte alebo vypíšte prihlasovaciu/),
    ).toBeInTheDocument();
    expect(screen.getByText("Vytvoriť nové heslo")).toBeInTheDocument();
    expect(screen.getByText("Späť na prihlásenie")).toBeInTheDocument();
  });

  it("shows the translated reset-sent confirmation with the interpolated email", async () => {
    useAuth.mockReturnValue({
      ...baseAuth,
      passwordResetSent: true,
    });

    renderLoginPage();
    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "alice@example.com",
    );
    await userEvent.click(screen.getByText("Zabudnuté heslo?"));

    expect(
      screen.getByText(/Na e-mail.*bude zaslaný odkaz/),
    ).toBeInTheDocument();
    expect(screen.getByText(/alice@example\.com/)).toBeInTheDocument();
  });

  it("shows the translated error prefix when authError is set", () => {
    useAuth.mockReturnValue({ ...baseAuth, authError: "invalid credentials" });

    renderLoginPage();

    expect(screen.getByText(/Chyba: invalid credentials/)).toBeInTheDocument();
  });

  it("shows the migration hint, prefixed with the generic invalid-credentials message, above the forgot-password button when showMigrationNotice is set", () => {
    useAuth.mockReturnValue({ ...baseAuth, showMigrationNotice: true });

    renderLoginPage();

    expect(
      screen.getByText("Nesprávny e-mail alebo heslo."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Chyba:/)).not.toBeInTheDocument();
  });

  it("does not show the migration hint or the generic invalid-credentials message when showMigrationNotice is false", () => {
    useAuth.mockReturnValue({ ...baseAuth, showMigrationNotice: false });

    renderLoginPage();

    expect(
      screen.queryByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nesprávny e-mail alebo heslo."),
    ).not.toBeInTheDocument();
  });

  it("clears auth error state when switching between login and signup mode", async () => {
    useAuth.mockReturnValue({ ...baseAuth, authError: "some error" });

    renderLoginPage();
    await userEvent.click(screen.getByText("Zaregistrovať sa"));

    expect(baseAuth.clearAuthError).toHaveBeenCalled();
  });

  it("shows a nickname field only in signup mode, and submits signup with the typed nickname", async () => {
    const signup = vi.fn();
    useAuth.mockReturnValue({ ...baseAuth, signup });

    renderLoginPage();
    expect(screen.queryByPlaceholderText("Prezývka")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Zaregistrovať sa"));
    expect(screen.getByPlaceholderText("Prezývka")).toBeInTheDocument();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "nova@example.com",
    );
    await userEvent.type(screen.getByPlaceholderText("heslo"), "Heslo1234");
    await userEvent.type(screen.getByPlaceholderText("Prezývka"), "Novacka");
    await userEvent.click(screen.getByText("Registrácia"));

    expect(signup).toHaveBeenCalledWith(
      "nova@example.com",
      "Heslo1234",
      "Novacka",
    );
  });
});
