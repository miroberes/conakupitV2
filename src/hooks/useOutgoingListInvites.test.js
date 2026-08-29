import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useOutgoingListInvites } from "./useOutgoingListInvites";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u-1" } }),
}));

const subscribeToOutgoingListInvites = vi.fn();
vi.mock("../services/listInvites", () => ({
  subscribeToOutgoingListInvites: (...a) =>
    subscribeToOutgoingListInvites(...a),
}));

describe("useOutgoingListInvites", () => {
  it("returns [] and does not subscribe when listId is falsy", () => {
    const { result } = renderHook(() => useOutgoingListInvites(null));
    expect(result.current).toEqual([]);
    expect(subscribeToOutgoingListInvites).not.toHaveBeenCalled();
  });

  it("subscribes for the given list + current uid and surfaces the invites", async () => {
    subscribeToOutgoingListInvites.mockImplementation(
      (_listId, _uid, onNext) => {
        onNext([
          {
            id: "list-1_b@x.com",
            toEmailKey: "b@x.com",
            status: "pending",
          },
        ]);
        return () => {};
      },
    );
    const { result } = renderHook(() => useOutgoingListInvites("list-1"));
    await waitFor(() =>
      expect(result.current).toEqual([
        { id: "list-1_b@x.com", toEmailKey: "b@x.com", status: "pending" },
      ]),
    );
    expect(subscribeToOutgoingListInvites).toHaveBeenCalledWith(
      "list-1",
      "u-1",
      expect.any(Function),
      expect.any(Function),
    );
  });
});
