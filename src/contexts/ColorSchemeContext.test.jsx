import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ColorSchemeProvider, useColorScheme } from "./ColorSchemeContext";

let mediaListeners = [];
let systemMatches = false;

function mockMatchMedia() {
  mediaListeners = [];
  window.matchMedia = (query) => ({
    get matches() {
      return systemMatches;
    },
    media: query,
    addEventListener: (event, handler) => mediaListeners.push(handler),
    removeEventListener: (event, handler) => {
      mediaListeners = mediaListeners.filter((h) => h !== handler);
    },
  });
}

function fireSystemChange(matches) {
  systemMatches = matches;
  act(() => {
    mediaListeners.forEach((handler) => handler({ matches }));
  });
}

function Probe() {
  const { scheme, preference, setPreference } = useColorScheme();
  return (
    <div>
      <span data-testid="scheme">{scheme}</span>
      <span data-testid="preference">{preference}</span>
      <button type="button" onClick={() => setPreference("light")}>
        force light
      </button>
      <button type="button" onClick={() => setPreference("dark")}>
        force dark
      </button>
      <button type="button" onClick={() => setPreference("system")}>
        follow system
      </button>
    </div>
  );
}

function renderProbe() {
  return render(
    <ColorSchemeProvider>
      <Probe />
    </ColorSchemeProvider>,
  );
}

afterEach(() => {
  localStorage.clear();
  systemMatches = false;
});

describe("ColorSchemeContext", () => {
  it("follows the system preference by default", () => {
    mockMatchMedia();
    systemMatches = true;
    renderProbe();

    expect(screen.getByTestId("scheme")).toHaveTextContent("dark");
    expect(screen.getByTestId("preference")).toHaveTextContent("system");
  });

  it("reacts live to a system preference change while on 'system'", () => {
    mockMatchMedia();
    renderProbe();
    expect(screen.getByTestId("scheme")).toHaveTextContent("light");

    fireSystemChange(true);

    expect(screen.getByTestId("scheme")).toHaveTextContent("dark");
  });

  it("an explicit override wins over the system preference and persists", async () => {
    mockMatchMedia();
    systemMatches = true;
    renderProbe();

    await userEvent.click(screen.getByText("force light"));

    expect(screen.getByTestId("scheme")).toHaveTextContent("light");
    expect(screen.getByTestId("preference")).toHaveTextContent("light");
    expect(localStorage.getItem("colorScheme")).toBe("light");

    // system flipping shouldn't move it off the explicit override
    fireSystemChange(false);
    expect(screen.getByTestId("scheme")).toHaveTextContent("light");
  });

  it("returning to 'system' clears the stored override", async () => {
    mockMatchMedia();
    renderProbe();

    await userEvent.click(screen.getByText("force dark"));
    expect(localStorage.getItem("colorScheme")).toBe("dark");

    await userEvent.click(screen.getByText("follow system"));
    expect(localStorage.getItem("colorScheme")).toBeNull();
    expect(screen.getByTestId("preference")).toHaveTextContent("system");
  });

  it("reads a previously stored override on mount", () => {
    mockMatchMedia();
    localStorage.setItem("colorScheme", "dark");
    renderProbe();

    expect(screen.getByTestId("preference")).toHaveTextContent("dark");
    expect(screen.getByTestId("scheme")).toHaveTextContent("dark");
  });
});
