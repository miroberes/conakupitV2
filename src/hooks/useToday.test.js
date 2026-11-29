import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToday } from "./useToday";

describe("useToday", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns today's local date key", () => {
    vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));

    const { result } = renderHook(() => useToday());

    expect(result.current).toBe("2026-11-29");
  });

  it("rolls over by itself at local midnight, and keeps rolling on following days", () => {
    vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-11-29");

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(result.current).toBe("2026-11-30");

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(result.current).toBe("2026-12-01");
  });

  it("re-checks the date when the tab becomes visible again (a sleeping device misses the timer)", () => {
    vi.setSystemTime(new Date(2026, 10, 29, 22, 0, 0));
    const { result } = renderHook(() => useToday());

    // the clock moves on without the timer firing, e.g. while asleep
    vi.setSystemTime(new Date(2026, 10, 30, 8, 0, 0));
    expect(result.current).toBe("2026-11-29");

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe("2026-11-30");
  });

  it("re-checks the date when the window regains focus", () => {
    vi.setSystemTime(new Date(2026, 10, 29, 22, 0, 0));
    const { result } = renderHook(() => useToday());

    vi.setSystemTime(new Date(2026, 10, 30, 8, 0, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(result.current).toBe("2026-11-30");
  });

  it("stops its timer and listeners on unmount", () => {
    vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
    const removeDoc = vi.spyOn(document, "removeEventListener");
    const removeWin = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderHook(() => useToday());

    unmount();

    expect(vi.getTimerCount()).toBe(0);
    expect(removeDoc).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
    expect(removeWin).toHaveBeenCalledWith("focus", expect.any(Function));
  });
});
