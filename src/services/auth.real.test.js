import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((db, ...segments) => ({
    __type: "doc",
    path: segments.join("/"),
  })),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
  setDoc: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: vi.fn(),
  onAuthStateChanged: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("../firebase", () => ({
  getFirebaseAuth: vi.fn(() => ({})),
  getFirebaseDb: vi.fn(() => ({})),
}));

import { doc, getDoc, setDoc, writeBatch } from "firebase/firestore";
import {
  checkNicknameAvailable,
  claimNickname,
  fetchNicknames,
  upsertUserProfile,
} from "./auth.real";

let batchOps;

beforeEach(() => {
  vi.clearAllMocks();
  batchOps = { sets: [], deletes: [] };
  writeBatch.mockImplementation(() => ({
    set: (ref, data, opts) =>
      batchOps.sets.push({ path: ref.path, data, opts }),
    delete: (ref) => batchOps.deletes.push(ref.path),
    commit: vi.fn(async () => {}),
  }));
});

describe("checkNicknameAvailable", () => {
  it("returns true when no reservation doc exists for the normalized key", async () => {
    getDoc.mockResolvedValue({ exists: () => false });

    const available = await checkNicknameAvailable("Miro");

    expect(doc).toHaveBeenCalledWith({}, "nicknames", "miro");
    expect(available).toBe(true);
  });

  it("returns false when a reservation doc already exists", async () => {
    getDoc.mockResolvedValue({ exists: () => true });

    expect(await checkNicknameAvailable("Miro")).toBe(false);
  });
});

describe("claimNickname", () => {
  it("creates the new reservation and merges the nickname onto the user doc, with no prior nickname", async () => {
    await claimNickname("uid-1", "Miro", {});

    expect(batchOps.sets).toEqual([
      { path: "nicknames/miro", data: { uid: "uid-1" }, opts: undefined },
      {
        path: "users/uid-1",
        data: { nickname: "Miro" },
        opts: { merge: true },
      },
    ]);
    expect(batchOps.deletes).toEqual([]);
  });

  it("includes email in the same batched write when provided (signup path)", async () => {
    await claimNickname("uid-1", "Miro", { email: "miro@example.com" });

    expect(batchOps.sets).toContainEqual({
      path: "users/uid-1",
      data: { nickname: "Miro", email: "miro@example.com" },
      opts: { merge: true },
    });
  });

  it("deletes the old reservation when the normalized key actually changes", async () => {
    await claimNickname("uid-1", "Zuzka", { previousNickname: "Miro" });

    expect(batchOps.deletes).toEqual(["nicknames/miro"]);
    expect(batchOps.sets).toContainEqual({
      path: "nicknames/zuzka",
      data: { uid: "uid-1" },
      opts: undefined,
    });
  });

  it("skips both nicknames-collection writes when only casing/diacritics change (same normalized key)", async () => {
    await claimNickname("uid-1", "míro", { previousNickname: "Miro" });

    expect(batchOps.deletes).toEqual([]);
    expect(batchOps.sets).toEqual([
      {
        path: "users/uid-1",
        data: { nickname: "míro" },
        opts: { merge: true },
      },
    ]);
  });

  it("throws a nickname/taken error when the batch commit is denied for permission-denied", async () => {
    writeBatch.mockImplementation(() => ({
      set: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => {
        const err = new Error("Missing or insufficient permissions");
        err.code = "permission-denied";
        throw err;
      }),
    }));

    await expect(claimNickname("uid-1", "Miro", {})).rejects.toMatchObject({
      code: "nickname/taken",
    });
  });

  it("rethrows non-permission errors unchanged", async () => {
    writeBatch.mockImplementation(() => ({
      set: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => {
        throw new Error("network down");
      }),
    }));

    await expect(claimNickname("uid-1", "Miro", {})).rejects.toThrow(
      "network down",
    );
  });
});

describe("upsertUserProfile", () => {
  it("reads the doc before merge-writing the email, so a client with no local cache entry for this doc doesn't compute the merge against an unknown base and drop existing fields like nickname", async () => {
    const calls = [];
    getDoc.mockImplementation(async (ref) => {
      calls.push(`getDoc:${ref.path}`);
      return { exists: () => true, data: () => ({ nickname: "Miro" }) };
    });
    setDoc.mockImplementation(async (ref, data, opts) => {
      calls.push(
        `setDoc:${ref.path}:${JSON.stringify(data)}:${JSON.stringify(opts)}`,
      );
    });

    await upsertUserProfile("uid-1", "miro@example.com");

    expect(calls).toEqual([
      "getDoc:users/uid-1",
      'setDoc:users/uid-1:{"email":"miro@example.com"}:{"merge":true}',
    ]);
  });
});

describe("fetchNicknames", () => {
  it("resolves a uid -> nickname map from parallel getDoc calls", async () => {
    getDoc.mockImplementation(async (ref) => {
      if (ref.path === "users/uid-1") {
        return { exists: () => true, data: () => ({ nickname: "Miro" }) };
      }
      return { exists: () => false };
    });

    const result = await fetchNicknames(["uid-1", "uid-2"]);

    expect(result).toEqual({ "uid-1": "Miro", "uid-2": undefined });
  });
});
