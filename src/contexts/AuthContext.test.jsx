import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  subscribeToAuthState,
  subscribeToUserProfile,
  updateListMateUids,
  login,
  signup,
  upsertUserProfile,
} from "../services/auth";
import { deleteList, removeShare, subscribeToLists } from "../services/lists";
import {
  cancelAccountDeletion,
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
} from "../services/account";
import { AuthProvider, useAuth } from "./AuthContext";

vi.mock("../services/auth", () => ({
  subscribeToAuthState: vi.fn(),
  subscribeToUserProfile: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  resetPassword: vi.fn(),
  upsertUserProfile: vi.fn(),
  updateListMateUids: vi.fn(),
}));
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
  deleteList: vi.fn(),
  removeShare: vi.fn(),
}));
vi.mock("../services/account", () => ({
  fetchOwnershipManifest: vi.fn(),
  deleteOwnCategory: vi.fn(),
  deleteUserProfile: vi.fn(),
  markAccountDeletionRequested: vi.fn(),
  cancelAccountDeletion: vi.fn(),
  markAccountDataDeleted: vi.fn(),
  reauthenticate: vi.fn(),
  deleteAuthUser: vi.fn(),
}));

let latestAuthOnNext;
let latestProfileOnNext;
let latestListsOnNext;

beforeEach(() => {
  latestAuthOnNext = null;
  latestProfileOnNext = null;
  latestListsOnNext = null;

  subscribeToAuthState.mockReset();
  subscribeToAuthState.mockImplementation((onNext) => {
    latestAuthOnNext = onNext;
    return () => {};
  });

  subscribeToUserProfile.mockReset();
  subscribeToUserProfile.mockImplementation((uid, onNext) => {
    latestProfileOnNext = onNext;
    return () => {};
  });

  updateListMateUids.mockReset();
  updateListMateUids.mockResolvedValue();

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });

  deleteList.mockReset();
  removeShare.mockReset();
  fetchOwnershipManifest.mockReset();
  deleteOwnCategory.mockReset();
  deleteUserProfile.mockReset();
  markAccountDeletionRequested.mockReset();
  markAccountDeletionRequested.mockResolvedValue();
  cancelAccountDeletion.mockReset();
  cancelAccountDeletion.mockResolvedValue();
  markAccountDataDeleted.mockReset();
  markAccountDataDeleted.mockResolvedValue();
  reauthenticate.mockReset();
  deleteAuthUser.mockReset();
});

function emitUser(user) {
  act(() => {
    latestAuthOnNext(user);
  });
}

function emitProfile(profile) {
  act(() => {
    latestProfileOnNext(profile);
  });
}

function Probe() {
  const { isAdmin } = useAuth();
  return (
    <div>
      <span data-testid="isAdmin">{String(isAdmin)}</span>
    </div>
  );
}

function renderProbe() {
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe("AuthContext role/catalog permission flags", () => {
  it("defaults to non-admin once a profile with no role loads", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("false");
  });

  it("reports isAdmin true when the profile has role 'admin'", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", role: "admin" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("true");
  });

  it("subscribes to the profile of the current uid once signed in", () => {
    renderProbe();
    emitUser({ uid: "user-42", email: "alice@example.com" });

    expect(subscribeToUserProfile).toHaveBeenCalledWith(
      "user-42",
      expect.any(Function),
    );
  });
});

function LoginErrorProbe() {
  const { authError, showMigrationNotice, login, clearAuthError } = useAuth();
  return (
    <div>
      <span data-testid="authError">{String(authError)}</span>
      <span data-testid="showMigrationNotice">
        {String(showMigrationNotice)}
      </span>
      <button type="button" onClick={() => login("alice@example.com", "wrong")}>
        login
      </button>
      <button type="button" onClick={clearAuthError}>
        clear
      </button>
    </div>
  );
}

describe("AuthContext login error handling", () => {
  it("sets showMigrationNotice (not authError) when login rejects with auth/invalid-credential", async () => {
    login.mockRejectedValueOnce({
      code: "auth/invalid-credential",
      message: "bad creds",
    });
    render(
      <AuthProvider>
        <LoginErrorProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent("true");
    expect(screen.getByTestId("authError")).toHaveTextContent("null");
  });

  it.each(["auth/wrong-password", "auth/user-not-found"])(
    "also sets showMigrationNotice for %s",
    async (code) => {
      login.mockRejectedValueOnce({ code, message: "bad creds" });
      render(
        <AuthProvider>
          <LoginErrorProbe />
        </AuthProvider>,
      );

      await act(async () => {
        screen.getByText("login").click();
        await Promise.resolve();
      });

      expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
        "true",
      );
    },
  );

  it("sets authError (not showMigrationNotice) for any other error code", async () => {
    login.mockRejectedValueOnce({
      code: "auth/network-request-failed",
      message: "offline",
    });
    render(
      <AuthProvider>
        <LoginErrorProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("authError")).toHaveTextContent("offline");
    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "false",
    );
  });

  it("clearAuthError resets both authError and showMigrationNotice", async () => {
    login.mockRejectedValueOnce({
      code: "auth/invalid-credential",
      message: "bad creds",
    });
    render(
      <AuthProvider>
        <LoginErrorProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });
    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent("true");

    act(() => {
      screen.getByText("clear").click();
    });

    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "false",
    );
    expect(screen.getByTestId("authError")).toHaveTextContent("null");
  });

  it("signup clears a previously-shown migration notice", async () => {
    login.mockRejectedValueOnce({
      code: "auth/invalid-credential",
      message: "bad creds",
    });
    signup.mockResolvedValueOnce({ uid: "user-1", email: "alice@example.com" });
    upsertUserProfile.mockResolvedValueOnce();

    function Probe() {
      const {
        showMigrationNotice,
        login: doLogin,
        signup: doSignup,
      } = useAuth();
      return (
        <div>
          <span data-testid="showMigrationNotice">
            {String(showMigrationNotice)}
          </span>
          <button
            type="button"
            onClick={() => doLogin("alice@example.com", "wrong")}
          >
            login
          </button>
          <button
            type="button"
            onClick={() => doSignup("alice@example.com", "newpass")}
          >
            signup
          </button>
        </div>
      );
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });
    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent("true");

    await act(async () => {
      screen.getByText("signup").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "false",
    );
  });
});

function ListMateProbe() {
  const { listMateUids } = useAuth();
  return <span data-testid="listMateUids">{listMateUids.join(",")}</span>;
}

describe("AuthContext listMateUids", () => {
  it("derives listMateUids from the user's list memberships and persists them", () => {
    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    act(() => {
      latestListsOnNext({
        "list-1": { members: ["user-1", "user-2", "user-3"] },
      });
    });

    expect(screen.getByTestId("listMateUids")).toHaveTextContent(
      "user-2,user-3",
    );
    expect(updateListMateUids).toHaveBeenCalledWith("user-1", [
      "user-2",
      "user-3",
    ]);
  });

  it("logs, rather than throws, when updateListMateUids rejects", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const failure = new Error("network down");
    updateListMateUids.mockRejectedValueOnce(failure);

    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    await act(async () => {
      latestListsOnNext({
        "list-1": { members: ["user-1", "user-2", "user-3"] },
      });
      await Promise.resolve();
    });

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Failed to persist list memberships:",
      failure,
    );

    consoleErrorSpy.mockRestore();
  });

  it("does not call updateListMateUids again when the derived set is unchanged", () => {
    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    act(() => {
      latestListsOnNext({ "list-1": { members: ["user-1", "user-2"] } });
    });
    updateListMateUids.mockClear();

    act(() => {
      latestListsOnNext({ "list-1": { members: ["user-1", "user-2"] } });
    });

    expect(updateListMateUids).not.toHaveBeenCalled();
  });

  it("clears listMateUids on logout", () => {
    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    act(() => {
      latestListsOnNext({ "list-1": { members: ["user-1", "user-2"] } });
    });
    expect(screen.getByTestId("listMateUids")).toHaveTextContent("user-2");

    emitUser(null);

    expect(screen.getByTestId("listMateUids")).toHaveTextContent("");
  });
});

function DeleteAccountProbe() {
  const {
    user,
    profile,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
    cancelDeletion,
  } = useAuth();
  if (!user) return null;
  return (
    <div>
      <span data-testid="deleting">{String(deletingAccount)}</span>
      <span data-testid="error">{deleteAccountError ?? ""}</span>
      <span data-testid="allDataDeleted">
        {String(!!profile?.allDataDeleted)}
      </span>
      <button type="button" onClick={() => deleteAccount("pw")}>
        delete
      </button>
      <button type="button" onClick={cancelDeletion}>
        cancel
      </button>
    </div>
  );
}

describe("AuthContext deleteAccount", () => {
  it("deletes owned lists, leaves member-only lists, deletes own categories, deletes the profile, reauthenticates, and deletes the auth user", async () => {
    fetchOwnershipManifest.mockResolvedValue({
      ownedLists: [{ id: "list-1", listName: "Nákup" }],
      memberOnlyLists: [{ id: "list-2", listName: "Drogéria" }],
      ownCategories: [{ id: "cat-1", name: "Pekáreň" }],
    });
    deleteList.mockResolvedValue();
    removeShare.mockResolvedValue();
    deleteOwnCategory.mockResolvedValue();
    deleteUserProfile.mockResolvedValue();
    reauthenticate.mockResolvedValue();
    deleteAuthUser.mockResolvedValue();

    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ email: "bob@example.com" });
    });

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(markAccountDeletionRequested).toHaveBeenCalledWith("u1");
    expect(deleteList).toHaveBeenCalledWith("list-1");
    expect(removeShare).toHaveBeenCalledWith("list-2", "u1");
    expect(deleteOwnCategory).toHaveBeenCalledWith("cat-1");
    expect(deleteUserProfile).toHaveBeenCalledWith("u1");
    expect(reauthenticate).toHaveBeenCalledWith("bob@example.com", "pw");
    expect(deleteAuthUser).toHaveBeenCalled();
    expect(screen.getByTestId("error").textContent).toBe("");
    expect(screen.getByTestId("deleting").textContent).toBe("false");
  });

  it("stops before deleting the profile and surfaces an error when part of the cascade fails, without calling deleteUserProfile or deleteAuthUser", async () => {
    fetchOwnershipManifest.mockResolvedValue({
      ownedLists: [{ id: "list-1", listName: "Nákup" }],
      memberOnlyLists: [],
      ownCategories: [],
    });
    deleteList.mockRejectedValue(new Error("network error"));
    reauthenticate.mockResolvedValue();

    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ email: "bob@example.com" });
    });

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(deleteUserProfile).not.toHaveBeenCalled();
    expect(deleteAuthUser).not.toHaveBeenCalled();
    expect(screen.getByTestId("error").textContent).not.toBe("");
  });

  it("reauthenticates before touching any data, and never invokes the cascade when reauthenticate rejects", async () => {
    const authErr = new Error("bad password");
    authErr.code = "auth/wrong-password";
    reauthenticate.mockRejectedValue(authErr);

    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ email: "bob@example.com" });
    });

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(reauthenticate).toHaveBeenCalledWith("bob@example.com", "pw");
    expect(markAccountDeletionRequested).not.toHaveBeenCalled();
    expect(fetchOwnershipManifest).not.toHaveBeenCalled();
    expect(deleteList).not.toHaveBeenCalled();
    expect(removeShare).not.toHaveBeenCalled();
    expect(deleteOwnCategory).not.toHaveBeenCalled();
    expect(deleteUserProfile).not.toHaveBeenCalled();
    expect(deleteAuthUser).not.toHaveBeenCalled();
    expect(screen.getByTestId("error").textContent).toBe("bad password");
  });

  it("when the profile is already flagged allDataDeleted, skips straight to reauthenticate + deleteAuthUser", async () => {
    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ allDataDeleted: true, dataDeletedAt: 123 });
    });
    reauthenticate.mockResolvedValue();
    deleteAuthUser.mockResolvedValue();

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(fetchOwnershipManifest).not.toHaveBeenCalled();
    expect(reauthenticate).toHaveBeenCalledWith("bob@example.com", "pw");
    expect(deleteAuthUser).toHaveBeenCalled();
  });

  it("re-marks allDataDeleted when the final deleteAuthUser call fails with an auth/* error", async () => {
    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ allDataDeleted: true, dataDeletedAt: 123 });
    });
    reauthenticate.mockResolvedValue();
    const authError = new Error("stale token");
    authError.code = "auth/requires-recent-login";
    deleteAuthUser.mockRejectedValue(authError);

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(markAccountDataDeleted).toHaveBeenCalledWith("u1");
    expect(screen.getByTestId("error").textContent).not.toBe("");
  });

  it("cancelDeletion calls cancelAccountDeletion for the current user and surfaces its failure", async () => {
    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({
        email: "bob@example.com",
        accountDeletionRequestedAt: 123,
      });
    });

    await act(async () => {
      screen.getByText("cancel").click();
    });

    expect(cancelAccountDeletion).toHaveBeenCalledWith("u1");
    expect(screen.getByTestId("error").textContent).toBe("");
    expect(screen.getByTestId("deleting").textContent).toBe("false");
  });

  it("cancelDeletion surfaces an error when cancelAccountDeletion rejects", async () => {
    cancelAccountDeletion.mockRejectedValue(new Error("offline"));
    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({
        email: "bob@example.com",
        accountDeletionRequestedAt: 123,
      });
    });

    await act(async () => {
      screen.getByText("cancel").click();
    });

    expect(screen.getByTestId("error").textContent).toBe("offline");
  });
});

function DeletionStateProbe() {
  const {
    user,
    deletionManifest,
    deleteAccountError,
    deletingAccount,
    deleteAccount,
  } = useAuth();
  if (!user) return null;
  return (
    <div>
      <span data-testid="manifest">
        {deletionManifest ? "present" : "null"}
      </span>
      <span data-testid="error">{deleteAccountError ?? ""}</span>
      <span data-testid="deleting">{String(deletingAccount)}</span>
      <button type="button" onClick={() => deleteAccount("pw")}>
        delete
      </button>
    </div>
  );
}

describe("AuthContext deletion state reset on user change", () => {
  it("clears deletionManifest and deleteAccountError left over from a previous user when a different user logs in", async () => {
    fetchOwnershipManifest.mockResolvedValue({
      ownedLists: [{ id: "list-1", listName: "Nákup" }],
      memberOnlyLists: [],
      ownCategories: [],
    });
    deleteList.mockRejectedValue(new Error("network error"));
    reauthenticate.mockResolvedValue();

    render(
      <AuthProvider>
        <DeletionStateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "alice@example.com" });
    act(() => {
      latestProfileOnNext({ email: "alice@example.com" });
    });

    await act(async () => {
      screen.getByText("delete").click();
    });
    expect(screen.getByTestId("manifest").textContent).toBe("present");
    expect(screen.getByTestId("error").textContent).not.toBe("");

    emitUser(null);
    emitUser({ uid: "u2", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ email: "bob@example.com" });
    });

    expect(screen.getByTestId("manifest").textContent).toBe("null");
    expect(screen.getByTestId("error").textContent).toBe("");
    expect(screen.getByTestId("deleting").textContent).toBe("false");
  });
});
