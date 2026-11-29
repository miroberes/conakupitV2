const colors = {
  light: {
    bg: "#fafaf9",
    surface: "#ffffff",
    surfaceSunken: "#f3f2f0",
    border: "#e7e4df",
    text: "#1c1b1a",
    textMuted: "#6b6863",
    ink: "#33477a",
    inkHover: "#435c99",
    inkTint: "rgba(51, 71, 122, 0.07)",
    fresh: "#3f7a52",
    freshTint: "rgba(63, 122, 82, 0.1)",
    danger: "#b3261e",
    dangerTint: "rgba(179, 38, 30, 0.08)",
    clay: "#b5651d",
    clayTint: "rgba(181, 101, 29, 0.14)",
  },
  dark: {
    bg: "#17181a",
    surface: "#1f2022",
    surfaceSunken: "#17181a",
    border: "#2c2e31",
    text: "#f2f1ee",
    textMuted: "#9a9892",
    ink: "#8fa6da",
    inkHover: "#a3b7e2",
    inkTint: "rgba(143, 166, 218, 0.12)",
    fresh: "#74b584",
    freshTint: "rgba(116, 181, 132, 0.14)",
    danger: "#e5877e",
    dangerTint: "rgba(229, 135, 126, 0.12)",
    clay: "#e0955a",
    clayTint: "rgba(224, 149, 90, 0.14)",
  },
};

const space = {
  xs: "4px",
  sm: "8px",
  md: "12px",
  lg: "16px",
  xl: "20px",
  xxl: "24px",
  xxxl: "32px",
};

const radius = {
  sm: "6px",
  md: "10px",
  lg: "16px",
  pill: "999px",
};

const font = {
  display: "'Manrope', system-ui, sans-serif",
  body: "'Inter', system-ui, sans-serif",
};

const shadow = {
  light: "0 12px 32px rgba(28, 27, 26, 0.14)",
  dark: "0 12px 32px rgba(0, 0, 0, 0.45)",
};

const shadowSm = {
  light: "0 1px 4px rgba(28, 27, 26, 0.18)",
  dark: "0 1px 4px rgba(0, 0, 0, 0.5)",
};

const maxWidth = "720px";

function buildTheme(scheme) {
  return {
    scheme,
    colors: colors[scheme],
    space,
    radius,
    font,
    shadow: shadow[scheme],
    shadowSm: shadowSm[scheme],
    maxWidth,
  };
}

const theme = buildTheme("light");

export default theme;
export { buildTheme };
