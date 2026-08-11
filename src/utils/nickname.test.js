import { describe, expect, it } from "vitest";
import { isValidNickname, normalizeNicknameKey } from "./nickname";

describe("isValidNickname", () => {
  it("accepts a plain ASCII nickname", () => {
    expect(isValidNickname("Miro")).toBe(true);
  });

  it("accepts letters, numbers, spaces, and Slovak diacritics", () => {
    expect(isValidNickname("Zuzka 22")).toBe(true);
    expect(isValidNickname("míro")).toBe(true);
  });

  it("rejects nicknames shorter than 2 characters", () => {
    expect(isValidNickname("a")).toBe(false);
  });

  it("rejects nicknames longer than 20 characters", () => {
    expect(isValidNickname("a".repeat(21))).toBe(false);
  });

  it("accepts exactly 2 and exactly 20 characters", () => {
    expect(isValidNickname("ab")).toBe(true);
    expect(isValidNickname("a".repeat(20))).toBe(true);
  });

  it("rejects leading or trailing whitespace", () => {
    expect(isValidNickname(" Miro")).toBe(false);
    expect(isValidNickname("Miro ")).toBe(false);
  });

  it("rejects punctuation and symbols", () => {
    expect(isValidNickname("Miro!")).toBe(false);
    expect(isValidNickname("miro@x")).toBe(false);
  });

  it("rejects non-string input", () => {
    expect(isValidNickname(undefined)).toBe(false);
    expect(isValidNickname(null)).toBe(false);
  });
});

describe("normalizeNicknameKey", () => {
  it("lowercases", () => {
    expect(normalizeNicknameKey("Miro")).toBe("miro");
  });

  it("folds Slovak diacritics so 'Miro' and 'míro' collide", () => {
    expect(normalizeNicknameKey("míro")).toBe(normalizeNicknameKey("Miro"));
    expect(normalizeNicknameKey("míro")).toBe("miro");
  });

  it("collapses internal whitespace runs to a single space", () => {
    expect(normalizeNicknameKey("Zuzka  22")).toBe("zuzka 22");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeNicknameKey(" Miro ")).toBe("miro");
  });
});
