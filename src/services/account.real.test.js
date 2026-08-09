import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, path) => ({ __type: "collection", path })),
  doc: vi.fn((db, ...segments) => ({
    __type: "doc",
    path: segments.join("/"),
  })),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  deleteField: vi.fn(() => "DELETE_FIELD"),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  query: vi.fn((col, ...clauses) => ({ col, clauses })),
  where: vi.fn((field, op, value) => ({ field, op, value })),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));
vi.mock("firebase/auth", () => ({
  EmailAuthProvider: {
    credential: vi.fn((email, password) => ({ email, password })),
  },
  reauthenticateWithCredential: vi.fn(),
  deleteUser: vi.fn(),
}));
vi.mock("../firebase", () => ({
  getFirebaseDb: vi.fn(() => ({})),
  getFirebaseAuth: vi.fn(() => ({
    currentUser: { uid: "u1", email: "bob@example.com" },
  })),
}));
vi.mock("./catalog.real", () => ({ deleteCategory: vi.fn() }));

import {
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
} from "firebase/auth";
import { getFirebaseAuth } from "../firebase";
import { deleteCategory } from "./catalog.real";
import {
  cancelAccountDeletion,
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
  releaseNickname,
} from "./account.real";

function snapshot(docs) {
  return { forEach: (cb) => docs.forEach(cb) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fetchOwnershipManifest", () => {
  it("splits owned vs member-only lists and returns own non-system categories", async () => {
    getDocs.mockImplementation(async (q) => {
      if (q.col.path === "lists") {
        return snapshot([
          {
            data: () => ({
              listName: "Nákup",
              ownerId: "u1",
              members: ["u1", "u2"],
            }),
            id: "list-1",
          },
          {
            data: () => ({
              listName: "Drogéria",
              ownerId: "u2",
              members: ["u1", "u2"],
            }),
            id: "list-2",
          },
        ]);
      }
      if (q.col.path === "catalogCategories") {
        return snapshot([{ data: () => ({ name: "Pekáreň" }), id: "cat-1" }]);
      }
      throw new Error(`unexpected query on ${q.col.path}`);
    });

    const manifest = await fetchOwnershipManifest("u1");

    expect(manifest.ownedLists).toEqual([{ id: "list-1", listName: "Nákup" }]);
    expect(manifest.memberOnlyLists).toEqual([
      { id: "list-2", listName: "Drogéria" },
    ]);
    expect(manifest.ownCategories).toEqual([{ id: "cat-1", name: "Pekáreň" }]);
    expect(where).toHaveBeenCalledWith("members", "array-contains", "u1");
    expect(where).toHaveBeenCalledWith("createdBy", "==", "u1");
    expect(where).toHaveBeenCalledWith("isSystem", "==", false);
  });
});

describe("deleteOwnCategory", () => {
  it("queries the category's catalog items and delegates to catalog.real's deleteCategory", async () => {
    getDocs.mockResolvedValue(snapshot([{ id: "item-1" }, { id: "item-2" }]));

    await deleteOwnCategory("cat-1");

    expect(where).toHaveBeenCalledWith("categoryId", "==", "cat-1");
    expect(deleteCategory).toHaveBeenCalledWith("cat-1", ["item-1", "item-2"]);
  });
});

describe("deleteUserProfile", () => {
  it("deletes the users/{uid} doc", async () => {
    await deleteUserProfile("u1");
    expect(doc).toHaveBeenCalledWith({}, "users", "u1");
    expect(deleteDoc).toHaveBeenCalled();
  });
});

describe("markAccountDeletionRequested", () => {
  it("upserts accountDeletionRequestedAt via setDoc merge, not updateDoc", async () => {
    await markAccountDeletionRequested("u1");
    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      { accountDeletionRequestedAt: "SERVER_TIMESTAMP" },
      { merge: true },
    );
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe("cancelAccountDeletion", () => {
  it("clears accountDeletionRequestedAt via updateDoc + deleteField", async () => {
    await cancelAccountDeletion("u1");
    expect(doc).toHaveBeenCalledWith({}, "users", "u1");
    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), {
      accountDeletionRequestedAt: "DELETE_FIELD",
    });
    expect(deleteField).toHaveBeenCalled();
  });
});

describe("markAccountDataDeleted", () => {
  it("writes the deletion-failure marker with no email", async () => {
    await markAccountDataDeleted("u1");
    expect(setDoc).toHaveBeenCalledWith(expect.anything(), {
      accountDeletionRequestedAt: "SERVER_TIMESTAMP",
      allDataDeleted: true,
      dataDeletedAt: "SERVER_TIMESTAMP",
    });
  });
});

describe("reauthenticate", () => {
  it("builds a credential and reauthenticates the current user", async () => {
    await reauthenticate("bob@example.com", "secret");
    expect(EmailAuthProvider.credential).toHaveBeenCalledWith(
      "bob@example.com",
      "secret",
    );
    expect(reauthenticateWithCredential).toHaveBeenCalledWith(
      { uid: "u1", email: "bob@example.com" },
      { email: "bob@example.com", password: "secret" },
    );
  });
});

describe("deleteAuthUser", () => {
  it("deletes the current Firebase Auth user", async () => {
    await deleteAuthUser();
    expect(deleteUser).toHaveBeenCalledWith(getFirebaseAuth().currentUser);
  });
});

describe("releaseNickname", () => {
  it("deletes the nicknames/{normalizedKey} doc", async () => {
    await releaseNickname("Miro");
    expect(doc).toHaveBeenCalledWith({}, "nicknames", "miro");
    expect(deleteDoc).toHaveBeenCalled();
  });
});
