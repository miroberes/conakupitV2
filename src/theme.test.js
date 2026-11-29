import { describe, expect, it } from "vitest";
import { buildTheme } from "./theme";

describe("theme", () => {
  const light = buildTheme("light").colors;
  const dark = buildTheme("dark").colors;

  it("defines exactly the same color tokens in light and dark, so a token can never be missing in one scheme", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  it("gives every color token a non-empty value", () => {
    [light, dark].forEach((colors) =>
      Object.entries(colors).forEach(([name, value]) => {
        expect(value, name).toEqual(expect.any(String));
        expect(value.length, name).toBeGreaterThan(0);
      }),
    );
  });

  it("has a translucent clay tint in both schemes (used for not-yet-taken counter rows)", () => {
    expect(light.clayTint).toMatch(/^rgba\(.+,\s*0?\.\d+\)$/);
    expect(dark.clayTint).toMatch(/^rgba\(.+,\s*0?\.\d+\)$/);
  });
});
