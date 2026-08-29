import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../firebase", () => ({ getFirebaseDb: () => ({}) }));

const setDoc = vi.fn();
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
  setDoc: (...a) => setDoc(...a),
  updateDoc: (...a) => updateDoc(...a),
  deleteDoc: (...a) => deleteDoc(...a),
  writeBatch: (...a) => writeBatch(...a),
  arrayUnion: (...v) => ({ arrayUnion: v }),
}));

import {
  createListInvite,
  acceptListInvite,
  declineListInvite,
  revokeListInvite,
} from "./listInvites.real";

beforeEach(() => {
  setDoc.mockReset();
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
