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
import { subscribeToLists } from "../services/lists";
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
    login.mockRejectedValueOnce({ code: "auth/invalid-credential", message: "bad creds" });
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
    login.mockRejectedValueOnce({ code: "auth/invalid-credential", message: "bad creds" });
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
    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "true",
    );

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
