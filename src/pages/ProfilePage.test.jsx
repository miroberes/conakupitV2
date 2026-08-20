import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import theme from "../theme";
import ProfilePage from "./ProfilePage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const baseAuth = {
  user: { uid: "u1", email: "bob@example.com" },
  profile: { email: "bob@example.com", nickname: "bob" },
  logout: vi.fn(),
  updateNickname: vi.fn(),
  deletionManifest: null,
  loadingDeletionManifest: false,
  loadDeletionManifest: vi.fn(),
  deletingAccount: false,
  deleteAccountError: null,
  deleteAccount: vi.fn(),
  cancelDeletion: vi.fn(),
};

function renderPage(overrides = {}) {
  useAuth.mockReturnValue({ ...baseAuth, ...overrides });
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ProfilePage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ProfilePage", () => {
  it("shows the account email", () => {
    renderPage();
    expect(screen.getByText("E-mail: bob@example.com")).toBeInTheDocument();
  });

  it("gives the logout button a subtle shadow", () => {
    renderPage();
    const logoutButton = screen.getByText("Odhlásiť");
    expect(logoutButton.parentElement).toHaveStyle({
      boxShadow: theme.shadowSm,
    });
  });

  it("loads the deletion manifest and shows a preview when Delete account is clicked", async () => {
    const loadDeletionManifest = vi.fn();
    renderPage({
      loadDeletionManifest,
      deletionManifest: {
        ownedLists: [{ id: "l1", listName: "Nákup" }],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    await userEvent.type(
      screen.getByPlaceholderText("Zadajte heslo pre potvrdenie"),
      "secret",
    );
    await userEvent.click(screen.getByText("Vymazať účet"));

    expect(loadDeletionManifest).toHaveBeenCalled();
    expect(screen.getByText(/Nákup/)).toBeInTheDocument();
  });

  it("requires a password before the delete button is enabled, then calls deleteAccount with it", async () => {
    const deleteAccount = vi.fn();
    renderPage({
      deleteAccount,
      deletionManifest: {
        ownedLists: [],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    const deleteButton = screen.getByText("Vymazať účet");
    expect(deleteButton).toBeDisabled();

    await userEvent.type(
      screen.getByPlaceholderText("Zadajte heslo pre potvrdenie"),
      "secret",
    );
    expect(deleteButton).not.toBeDisabled();

    await userEvent.click(deleteButton);

    const confirmButton = screen.getByText("Natrvalo vymazať môj účet");
    expect(confirmButton).not.toBeDisabled();

    await userEvent.click(confirmButton);
    expect(deleteAccount).toHaveBeenCalledWith("secret");
  });

  it("shows the resume-deletion view when accountDeletionRequestedAt is set and allDataDeleted is not", () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
    });
    expect(screen.getByText("Pokračovať vo vymazávaní")).toBeInTheDocument();
  });

  it("loads and renders the deletion manifest in the resume view", () => {
    const loadDeletionManifest = vi.fn();
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
      loadDeletionManifest,
      deletionManifest: {
        ownedLists: [{ id: "l1", listName: "Nákup" }],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    expect(loadDeletionManifest).toHaveBeenCalled();
    expect(screen.getByText(/Nákup/)).toBeInTheDocument();
  });

  it("shows a Retry label instead of Resume in the resume view once a deletion error is present", () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
      deleteAccountError: "network down",
      deletionManifest: {
        ownedLists: [],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    expect(screen.getByText("Skúsiť znova")).toBeInTheDocument();
    expect(
      screen.queryByText("Pokračovať vo vymazávaní"),
    ).not.toBeInTheDocument();
  });

  it("offers a cancel-deletion action in the resume view, which calls cancelDeletion", async () => {
    const cancelDeletion = vi.fn();
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
      cancelDeletion,
      deletionManifest: {
        ownedLists: [],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    await userEvent.click(screen.getByText("Zrušiť vymazávanie účtu"));
    expect(cancelDeletion).toHaveBeenCalled();
  });

  it("does not offer a cancel-deletion action once allDataDeleted is set", () => {
    renderPage({
      profile: {
        accountDeletionRequestedAt: 123,
        allDataDeleted: true,
        dataDeletedAt: 123,
      },
    });

    expect(
      screen.queryByText("Zrušiť vymazávanie účtu"),
    ).not.toBeInTheDocument();
  });

  it("shows the allDataDeleted view with the deletion date, distinct from the generic resume view", () => {
    renderPage({
      profile: {
        accountDeletionRequestedAt: 123,
        allDataDeleted: true,
        dataDeletedAt: new Date(2026, 7, 8).getTime(),
      },
    });
    expect(screen.getByText("Vaše dáta boli vymazané")).toBeInTheDocument();
    expect(screen.getByText("Dokončiť vymazanie účtu")).toBeInTheDocument();
  });

  it("renders a real date, not 'Invalid Date', when dataDeletedAt is a Firestore Timestamp", () => {
    const deletedAtMs = new Date(2026, 7, 8).getTime();
    renderPage({
      profile: {
        accountDeletionRequestedAt: 123,
        allDataDeleted: true,
        dataDeletedAt: { toMillis: () => deletedAtMs },
      },
    });

    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
    expect(
      screen.getByText(new Date(deletedAtMs).toLocaleString(), {
        exact: false,
      }),
    ).toBeInTheDocument();
  });

  it("shows the deleteAccountError when present", () => {
    renderPage({ deleteAccountError: "niečo zlyhalo" });
    expect(screen.getByText("niečo zlyhalo")).toBeInTheDocument();
  });
});

describe("ProfilePage nickname card", () => {
  it("shows the current nickname and a disabled save button until the value changes", () => {
    renderPage();

    expect(screen.getByText("Aktuálna prezývka: bob")).toBeInTheDocument();
    expect(screen.getByText("Uložiť prezývku")).toBeDisabled();
  });

  it('keeps the save button disabled at rest for an account mid-deletion with no nickname yet (regression: "" !== undefined used to render it enabled)', () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
    });

    expect(screen.getByText("Uložiť prezývku")).toBeDisabled();
  });

  it("enables save once the nickname changes, and calls updateNickname with the new value", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    renderPage({ updateNickname });

    const input = screen.getByPlaceholderText("Prezývka");
    await userEvent.clear(input);
    await userEvent.type(input, "bobik");
    expect(screen.getByText("Uložiť prezývku")).toBeEnabled();

    await userEvent.click(screen.getByText("Uložiť prezývku"));

    expect(updateNickname).toHaveBeenCalledWith("bobik");
  });

  it("shows the error message when updateNickname rejects", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    renderPage({ updateNickname });

    const input = screen.getByPlaceholderText("Prezývka");
    await userEvent.clear(input);
    await userEvent.type(input, "alice");
    await userEvent.click(screen.getByText("Uložiť prezývku"));

    expect(
      await screen.findByText("Táto prezývka je už obsadená."),
    ).toBeInTheDocument();
  });
});
