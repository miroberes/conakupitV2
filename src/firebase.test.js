import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/app", () => ({ initializeApp: vi.fn(() => ({})) }));
vi.mock("firebase/auth", () => ({ getAuth: vi.fn(() => ({})) }));
vi.mock("firebase/firestore", () => ({
  initializeFirestore: vi.fn(() => ({})),
  persistentLocalCache: vi.fn(() => ({})),
  persistentMultipleTabManager: vi.fn(() => ({})),
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("firebase.js lazy initialization", () => {
  it("does not initialize Firebase at import time", async () => {
    const { initializeApp } = await import("firebase/app");
    await import("./firebase");
    expect(initializeApp).not.toHaveBeenCalled();
  });

  it("initializes Firebase exactly once even when accessors are called multiple times", async () => {
    const { initializeApp } = await import("firebase/app");
    const { getAuth } = await import("firebase/auth");
    const { initializeFirestore } = await import("firebase/firestore");
    const { getFirebaseAuth, getFirebaseDb } = await import("./firebase");

    getFirebaseAuth();
    getFirebaseDb();
    getFirebaseAuth();

    expect(initializeApp).toHaveBeenCalledTimes(1);
    expect(getAuth).toHaveBeenCalledTimes(1);
    expect(initializeFirestore).toHaveBeenCalledTimes(1);
  });

  it("returns the same auth and db instances on repeated calls", async () => {
    const { getFirebaseAuth, getFirebaseDb } = await import("./firebase");

    const authA = getFirebaseAuth();
    const authB = getFirebaseAuth();
    const dbA = getFirebaseDb();
    const dbB = getFirebaseDb();

    expect(authA).toBe(authB);
    expect(dbA).toBe(dbB);
  });
});
