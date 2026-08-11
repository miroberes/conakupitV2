import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchNicknames } from "../services/auth";
import { useUserNicknames } from "./useUserNicknames";

vi.mock("../services/auth", () => ({ fetchNicknames: vi.fn() }));

beforeEach(() => {
  fetchNicknames.mockReset();
});

describe("useUserNicknames", () => {
  it("returns an empty map and does not call fetchNicknames for an empty uid list", () => {
    const { result } = renderHook(() => useUserNicknames([]));
    expect(result.current).toEqual({});
    expect(fetchNicknames).not.toHaveBeenCalled();
  });

  it("fetches and returns nicknames for the given uids", async () => {
    fetchNicknames.mockResolvedValue({ "uid-1": "alice", "uid-2": "bob" });
    const { result } = renderHook(() => useUserNicknames(["uid-1", "uid-2"]));

    await waitFor(() =>
      expect(result.current).toEqual({ "uid-1": "alice", "uid-2": "bob" }),
    );
  });

  it("dedupes uids before fetching", async () => {
    fetchNicknames.mockResolvedValue({ "uid-1": "alice" });
    renderHook(() => useUserNicknames(["uid-1", "uid-1"]));

    await waitFor(() => expect(fetchNicknames).toHaveBeenCalledWith(["uid-1"]));
  });

  it("refetches when the uid list's contents change, and not when a new-but-equal array is passed", async () => {
    fetchNicknames.mockResolvedValue({ "uid-1": "alice" });
    const { rerender } = renderHook(({ uids }) => useUserNicknames(uids), {
      initialProps: { uids: ["uid-1"] },
    });
    await waitFor(() => expect(fetchNicknames).toHaveBeenCalledTimes(1));

    rerender({ uids: ["uid-1"] });
    expect(fetchNicknames).toHaveBeenCalledTimes(1);

    fetchNicknames.mockResolvedValue({ "uid-2": "bob" });
    rerender({ uids: ["uid-2"] });
    await waitFor(() => expect(fetchNicknames).toHaveBeenCalledTimes(2));
    expect(fetchNicknames).toHaveBeenLastCalledWith(["uid-2"]);
  });

  it("handles fetchNicknames rejection gracefully and retains prior state", async () => {
    fetchNicknames.mockRejectedValue(new Error("network down"));
    const { result } = renderHook(() => useUserNicknames(["uid-1"]));

    // Let the rejection settle without throwing an unhandled rejection.
    await waitFor(() => expect(fetchNicknames).toHaveBeenCalled());

    // Result stays {} (initial state) rather than crashing or changing.
    expect(result.current).toEqual({});
  });
});
