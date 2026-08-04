import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import Layout from "./Layout";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, login: vi.fn() }),
}));

vi.mock("../../contexts/ColorSchemeContext", () => ({
  useColorScheme: () => ({ scheme: "light" }),
}));

describe("Layout global styles", () => {
  it("clips horizontal overflow on html and body as a viewport-width backstop, per source", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./Layout.jsx"), "utf-8");

    expect(source).toMatch(/html,\s*body\s*{[^}]*overflow-x:\s*hidden/);
  });

  it("mounts GlobalStyle so the rule actually ships", () => {
    render(
      <MemoryRouter>
        <Layout>
          <div>page content</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(document.head.querySelector("style[data-styled]")).not.toBeNull();
  });
});
