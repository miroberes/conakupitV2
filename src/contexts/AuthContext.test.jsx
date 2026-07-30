import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeToAuthState, subscribeToUserProfile } from "../services/auth";
import { AuthProvider, useAuth } from "./AuthContext";

vi.mock("../services/auth", () => ({
  subscribeToAuthState: vi.fn(),
  subscribeToUserProfile: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  resetPassword: vi.fn(),
  upsertUserProfile: vi.fn(),
}));

let latestAuthOnNext;
let latestProfileOnNext;

beforeEach(() => {
  latestAuthOnNext = null;
  latestProfileOnNext = null;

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
  const { isAdmin, canEditCatalog } = useAuth();
  return (
    <div>
      <span data-testid="isAdmin">{String(isAdmin)}</span>
      <span data-testid="canEditCatalog">{String(canEditCatalog)}</span>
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
  it("defaults to non-admin and catalog-enabled once a profile with no role/catalogEnabled loads", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("false");
    expect(screen.getByTestId("canEditCatalog")).toHaveTextContent("true");
  });

  it("treats a not-yet-loaded profile as catalog-enabled", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });

    expect(screen.getByTestId("canEditCatalog")).toHaveTextContent("true");
  });

  it("reports isAdmin true when the profile has role 'admin'", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", role: "admin" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("true");
  });

  it("reports canEditCatalog false when the profile has catalogEnabled: false", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", catalogEnabled: false });

    expect(screen.getByTestId("canEditCatalog")).toHaveTextContent("false");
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
