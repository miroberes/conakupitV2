import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { describe, expect, it } from "vitest";

describe("Layout global styles", () => {
  it("clips horizontal overflow on html and body as a viewport-width backstop", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./Layout.jsx"), "utf-8");

    expect(source).toMatch(/html,\s*body\s*{[^}]*overflow-x:\s*hidden/);
  });

  it("renders GlobalStyle component in Layout's return", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./Layout.jsx"), "utf-8");

    expect(source).toMatch(/<GlobalStyle\s*\/>/);
  });
});
