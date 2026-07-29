import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

const STORAGE_KEY = "colorScheme";
const ColorSchemeContext = createContext(null);

function readStoredPreference() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // storage unavailable — fall through to following the system preference
  }
  return "system";
}

function systemPrefersDark() {
  return !!window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
}

export function ColorSchemeProvider({ children }) {
  const [preference, setPreferenceState] = useState(readStoredPreference);
  const [systemScheme, setSystemScheme] = useState(() =>
    systemPrefersDark() ? "dark" : "light",
  );

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (event) =>
      setSystemScheme(event.matches ? "dark" : "light");
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  const setPreference = (next) => {
    setPreferenceState(next);
    try {
      if (next === "system") {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // storage unavailable — preference still applies for this session
    }
  };

  const scheme = preference === "system" ? systemScheme : preference;

  const value = useMemo(
    () => ({ scheme, preference, setPreference }),
    [scheme, preference],
  );

  return (
    <ColorSchemeContext.Provider value={value}>
      {children}
    </ColorSchemeContext.Provider>
  );
}

export function useColorScheme() {
  const ctx = useContext(ColorSchemeContext);
  if (!ctx) {
    throw new Error("useColorScheme must be used within a ColorSchemeProvider");
  }
  return ctx;
}
