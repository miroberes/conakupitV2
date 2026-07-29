import { describe, expect, it } from "vitest";
import sk from "./sk.json";
import en from "./en.json";

describe("locale resource files", () => {
  it("have the exact same set of keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(sk).sort());
  });
});
