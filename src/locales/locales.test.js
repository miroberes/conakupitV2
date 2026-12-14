import { describe, expect, it } from "vitest";
import sk from "./sk.json";
import en from "./en.json";

// i18next picks a plural form per language (Slovak needs "few" for 2-4,
// English does not), so the two files may legitimately differ in WHICH plural
// variants of a key they define. Everything else must match exactly.
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

const baseKeys = (resource) =>
  [
    ...new Set(Object.keys(resource).map((k) => k.replace(PLURAL_SUFFIX, ""))),
  ].sort();

describe("locale resource files", () => {
  it("define the same keys (plural variants may differ per language)", () => {
    expect(baseKeys(en)).toEqual(baseKeys(sk));
  });

  it("give every plural key an _other form, i18next's fallback for any count", () => {
    [en, sk].forEach((resource) => {
      const pluralBases = new Set(
        Object.keys(resource)
          .filter((k) => PLURAL_SUFFIX.test(k))
          .map((k) => k.replace(PLURAL_SUFFIX, "")),
      );
      pluralBases.forEach((base) => {
        expect(resource, base).toHaveProperty(`${base}_other`);
      });
    });
  });

  it("never mix a plain key and its plural forms in one file", () => {
    [en, sk].forEach((resource) => {
      Object.keys(resource)
        .filter((k) => PLURAL_SUFFIX.test(k))
        .forEach((k) => {
          expect(resource, k).not.toHaveProperty(k.replace(PLURAL_SUFFIX, ""));
        });
    });
  });

  it("use the same plural-ness for a key in both languages", () => {
    const pluralBases = (resource) =>
      Object.keys(resource)
        .filter((k) => PLURAL_SUFFIX.test(k))
        .map((k) => k.replace(PLURAL_SUFFIX, ""))
        .filter((v, i, all) => all.indexOf(v) === i)
        .sort();
    expect(pluralBases(en)).toEqual(pluralBases(sk));
  });
});
