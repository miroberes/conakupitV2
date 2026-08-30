import { describe, it, expect } from "vitest";
import { toUserMessage } from "./errorMessage";

const t = (k) => k;

describe("toUserMessage", () => {
  it("passes through our own Error(t(...)) untouched (no code)", () => {
    expect(toUserMessage(new Error("share.cannotShareWithSelf"), t)).toBe(
      "share.cannotShareWithSelf",
    );
  });

  it("maps permission-denied to a friendly key", () => {
    expect(toUserMessage({ code: "permission-denied" }, t)).toBe(
      "common.permissionDenied",
    );
  });

  it("maps transient Firebase codes to try-again", () => {
    expect(toUserMessage({ code: "unavailable" }, t)).toBe(
      "common.tryAgainSoon",
    );
  });

  it("falls back to generic for unknown codes and nullish input", () => {
    expect(toUserMessage({ code: "internal" }, t)).toBe("common.genericError");
    expect(toUserMessage(null, t)).toBe("common.genericError");
  });
});
