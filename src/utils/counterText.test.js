import { describe, expect, it } from "vitest";
import { buildCounterListText, compareNames } from "./counterText";

describe("compareNames", () => {
  it("sorts alphabetically, ignoring case differences between otherwise equal letters", () => {
    expect(["Zinok", "Horčík", "Biotín"].sort(compareNames)).toEqual([
      "Biotín",
      "Horčík",
      "Zinok",
    ]);
  });

  it("sorts numbers numerically, so B2 comes before B12", () => {
    expect(["B12", "B2", "B6"].sort(compareNames)).toEqual(["B2", "B6", "B12"]);
  });

  it("sorts Slovak diacritics as separate letters after their base letter", () => {
    expect(["Dub", "Čaj", "Cukor"].sort(compareNames)).toEqual([
      "Cukor",
      "Čaj",
      "Dub",
    ]);
  });
});

describe("buildCounterListText", () => {
  it("lists just the names, one per line, alphabetically", () => {
    const items = {
      a: { listItemText: "Zinok" },
      b: { listItemText: "Vitamín D" },
      c: { listItemText: "Horčík" },
    };

    expect(buildCounterListText(items)).toBe("Horčík\nVitamín D\nZinok");
  });

  it("never includes doses or counts, whatever the items hold", () => {
    const items = {
      a: {
        listItemText: "Vitamín D",
        history: { "2026-11-29": 3 },
        count: 7,
      },
    };

    const text = buildCounterListText(items);

    expect(text).toBe("Vitamín D");
    expect(text).not.toMatch(/\d/);
  });

  it("uses the same order as the on-screen list (same comparator)", () => {
    const names = ["B12", "B2", "Čaj", "Cukor", "Dub"];
    const items = Object.fromEntries(
      names.map((n, i) => [`id${i}`, { listItemText: n }]),
    );

    expect(buildCounterListText(items).split("\n")).toEqual(
      [...names].sort(compareNames),
    );
  });

  it("returns an empty string for no items", () => {
    expect(buildCounterListText({})).toBe("");
    expect(buildCounterListText(null)).toBe("");
    expect(buildCounterListText(undefined)).toBe("");
  });

  it("keeps names exactly as written (no trimming or escaping surprises)", () => {
    const items = { a: { listItemText: 'Omega-3 "fish" & more' } };

    expect(buildCounterListText(items)).toBe('Omega-3 "fish" & more');
  });
});
