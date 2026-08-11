import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useNicknameClaim } from "./useNicknameClaim";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useNicknameClaim", () => {
  it("starts with the given initial nickname and no error", () => {
    useAuth.mockReturnValue({ updateNickname: vi.fn() });
    const { result } = renderHook(() =>
      useNicknameClaim({ initialNickname: "alice" }),
    );
    expect(result.current.nickname).toBe("alice");
    expect(result.current.error).toBeNull();
  });

  it("defaults to an empty nickname when no initial value is given", () => {
    useAuth.mockReturnValue({ updateNickname: vi.fn() });
    const { result } = renderHook(() => useNicknameClaim());
    expect(result.current.nickname).toBe("");
  });

  it("calls updateNickname with the current value and onSuccess on success", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    const onSuccess = vi.fn();
    useAuth.mockReturnValue({ updateNickname });
    const { result } = renderHook(() => useNicknameClaim({ onSuccess }));

    act(() => result.current.setNickname("Zuzka"));
    await act(async () => {
      await result.current.submit();
    });

    expect(updateNickname).toHaveBeenCalledWith("Zuzka");
    expect(onSuccess).toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });

  it("surfaces the rejection's message as error and does not call onSuccess", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    const onSuccess = vi.fn();
    useAuth.mockReturnValue({ updateNickname });
    const { result } = renderHook(() => useNicknameClaim({ onSuccess }));

    act(() => result.current.setNickname("Zuzka"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.error).toBe("Táto prezývka je už obsadená.");
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("tracks submitting true during the call and false after it settles", async () => {
    let resolvePromise;
    const updateNickname = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvePromise = resolve;
        }),
    );
    useAuth.mockReturnValue({ updateNickname });
    const { result } = renderHook(() => useNicknameClaim());

    let submitPromise;
    act(() => {
      submitPromise = result.current.submit();
    });
    expect(result.current.submitting).toBe(true);

    await act(async () => {
      resolvePromise();
      await submitPromise;
    });
    expect(result.current.submitting).toBe(false);
  });
});
