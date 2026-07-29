import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement matchMedia — components that read the OS
// light/dark preference (ColorSchemeContext) need this to exist.
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  });
}
