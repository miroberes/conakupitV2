import { describe, expect, it } from "vitest";
import { foldForSearch } from "./textNormalize";

describe("foldForSearch", () => {
  it("lowercases", () => {
    expect(foldForSearch("MLIEKO")).toBe("mlieko");
  });

  it("trims leading and trailing whitespace", () => {
    expect(foldForSearch("  mlieko  ")).toBe("mlieko");
  });

  it("strips diacritics", () => {
    expect(foldForSearch("Mliečne")).toBe("mliecne");
    expect(foldForSearch("Pekáreň")).toBe("pekaren");
  });

  it("does not collapse internal whitespace", () => {
    expect(foldForSearch("mliečne  výrobky")).toBe("mliecne  vyrobky");
  });
});
