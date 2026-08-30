import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../firebase", () => ({ getFirebaseDb: () => ({}) }));

const setDoc = vi.fn();
const getDocs = vi.fn();
const updateDoc = vi.fn();
const deleteDoc = vi.fn();
const writeBatch = vi.fn();
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...path) => ({ path: path.join("/") }),
  collection: (_db, ...path) => ({ path: path.join("/") }),
  query: (ref, ...clauses) => ({ ref, clauses }),
  where: (f, op, v) => ({ f, op, v }),
  onSnapshot: vi.fn(),
  serverTimestamp: () => "SERVER_TIMESTAMP",
  getDocs: (...a) => getDocs(...a),
  setDoc: (...a) => setDoc(...a),
  updateDoc: (...a) => updateDoc(...a),
  deleteDoc: (...a) => deleteDoc(...a),
  writeBatch: (...a) => writeBatch(...a),
  arrayUnion: (...v) => ({ arrayUnion: v }),
}));

// getDocs snapshot whose .docs entries expose .data()
const querySnap = (...invites) => ({
  docs: invites.map((inv) => ({ data: () => inv })),
});

import {
  createListInvite,
  acceptListInvite,
  declineListInvite,
  revokeListInvite,
} from "./listInvites.real";

beforeEach(() => {
  setDoc.mockReset();
  getDocs.mockReset();
  getDocs.mockResolvedValue(querySnap());
  updateDoc.mockReset();
  deleteDoc.mockReset();
  writeBatch.mockReset();
});

describe("listInvites.real", () => {
  it("createListInvite writes a pending doc at listId_toEmailKey and returns that id", async () => {
    setDoc.mockResolvedValueOnce();
    const id = await createListInvite(
      "list-1",
      "Nákup",
      "u-from",
      "owner",
      "b@x.com",
    );
    expect(id).toBe("list-1_b@x.com");
    expect(deleteDoc).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      expect.objectContaining({
        listId: "list-1",
        listName: "Nákup",
        fromUid: "u-from",
        fromNickname: "owner",
        toEmailKey: "b@x.com",
        status: "pending",
        respondedAt: null,
      }),
    );
  });

  it("createListInvite queries the owner's invites for this list scoped by fromUid", async () => {
    setDoc.mockResolvedValueOnce();
    await createListInvite("list-1", "Nákup", "u-from", "owner", "b@x.com");
    expect(getDocs).toHaveBeenCalledWith({
      ref: { path: "listInvites" },
      clauses: [
        { f: "listId", op: "==", v: "list-1" },
        { f: "fromUid", op: "==", v: "u-from" },
      ],
    });
  });

  it("createListInvite clears a stale declined invite before recreating it", async () => {
    getDocs.mockResolvedValueOnce(
      querySnap({ toEmailKey: "b@x.com", status: "declined" }),
    );
    setDoc.mockResolvedValueOnce();
    const id = await createListInvite(
      "list-1",
      "Nákup",
      "u-from",
      "owner",
      "b@x.com",
    );
    expect(id).toBe("list-1_b@x.com");
    expect(deleteDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
    );
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      expect.objectContaining({ status: "pending" }),
    );
  });

  it("createListInvite is a no-op when a pending invite already exists", async () => {
    getDocs.mockResolvedValueOnce(
      querySnap({ toEmailKey: "b@x.com", status: "pending" }),
    );
    const id = await createListInvite(
      "list-1",
      "Nákup",
      "u-from",
      "owner",
      "b@x.com",
    );
    expect(id).toBe("list-1_b@x.com");
    expect(deleteDoc).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("createListInvite ignores a prior invite to a different address", async () => {
    getDocs.mockResolvedValueOnce(
      querySnap({ toEmailKey: "someone-else@x.com", status: "declined" }),
    );
    setDoc.mockResolvedValueOnce();
    await createListInvite("list-1", "Nákup", "u-from", "owner", "b@x.com");
    expect(deleteDoc).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      expect.objectContaining({ status: "pending" }),
    );
  });

  it("acceptListInvite batches a list self-join and the invite status flip", async () => {
    const batch = { update: vi.fn(), commit: vi.fn().mockResolvedValue() };
    writeBatch.mockReturnValueOnce(batch);
    await acceptListInvite("list-1_b@x.com", "list-1", "u-joiner");
    expect(batch.update).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/list-1" }),
      expect.objectContaining({
        members: { arrayUnion: ["u-joiner"] },
        "sharedWith.u-joiner": true,
      }),
    );
    expect(batch.update).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      { status: "accepted", respondedAt: "SERVER_TIMESTAMP" },
    );
    expect(batch.commit).toHaveBeenCalled();
  });

  it("acceptListInvite skips the lists write when alreadyMember", async () => {
    updateDoc.mockResolvedValueOnce();
    await acceptListInvite("list-1_b@x.com", "list-1", "u-joiner", true);
    expect(writeBatch).not.toHaveBeenCalled();
    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      { status: "accepted", respondedAt: "SERVER_TIMESTAMP" },
    );
  });

  it("declineListInvite flips status to declined", async () => {
    updateDoc.mockResolvedValueOnce();
    await declineListInvite("list-1_b@x.com");
    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      { status: "declined", respondedAt: "SERVER_TIMESTAMP" },
    );
  });

  it("revokeListInvite deletes the doc", async () => {
    deleteDoc.mockResolvedValueOnce();
    await revokeListInvite("list-1_b@x.com");
    expect(deleteDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
    );
  });
});
