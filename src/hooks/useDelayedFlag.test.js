import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDelayedFlag } from "./useDelayedFlag";

describe("useDelayedFlag", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const advance = (ms) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  it("is false while the flag is false", () => {
    const { result } = renderHook(() => useDelayedFlag(false, 4000));

    advance(10000);

    expect(result.current).toBe(false);
  });

  it("stays false until the flag has been true for the whole delay", () => {
    const { result } = renderHook(() => useDelayedFlag(true, 4000));

    expect(result.current).toBe(false);
    advance(3999);
    expect(result.current).toBe(false);
    advance(1);
    expect(result.current).toBe(true);
  });

  it("never turns on if the flag clears before the delay (a normal fast sync shows nothing)", () => {
    const { result, rerender } = renderHook(
      ({ flag }) => useDelayedFlag(flag, 4000),
      { initialProps: { flag: true } },
    );

    advance(300);
    rerender({ flag: false });
    advance(10000);

    expect(result.current).toBe(false);
  });

  it("turns off immediately when the flag clears", () => {
    const { result, rerender } = renderHook(
      ({ flag }) => useDelayedFlag(flag, 4000),
      { initialProps: { flag: true } },
    );
    advance(4000);
    expect(result.current).toBe(true);

    rerender({ flag: false });

    expect(result.current).toBe(false);
  });

  it("starts the delay over each time the flag comes back", () => {
    const { result, rerender } = renderHook(
      ({ flag }) => useDelayedFlag(flag, 4000),
      { initialProps: { flag: true } },
    );
    advance(4000);
    rerender({ flag: false });

    rerender({ flag: true });
    expect(result.current).toBe(false);
    advance(3999);
    expect(result.current).toBe(false);
    advance(1);
    expect(result.current).toBe(true);
  });

  it("does not fire a timer after unmount", () => {
    const { unmount } = renderHook(() => useDelayedFlag(true, 4000));

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
