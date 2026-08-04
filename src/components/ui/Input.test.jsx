import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { describe, expect, it } from "vitest";

describe("Input font size", () => {
  // jsdom doesn't correctly resolve `font: inherit;` followed by a later
  // `font-size: <rem>` override (it resolves to the inherited value
  // regardless of the rem override), so getComputedStyle/toHaveStyle can't
  // verify this — assert on the source text instead, same as
  // Layout.test.jsx does for its own confirmed jsdom CSS limitation.
  it("declares a 16px font-size so mobile Safari doesn't auto-zoom the page on focus", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./Input.jsx"), "utf-8");

    expect(source).toMatch(/font-size:\s*1rem/);
  });
});
