import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import sk from "./locales/sk.json";
import en from "./locales/en.json";

const STORAGE_KEY = "language";
let storedLanguage = null;
try {
  storedLanguage = localStorage.getItem(STORAGE_KEY);
} catch {
  // storage unavailable (privacy mode, blocked site data, etc.) — fall through to the Slovak default
}

i18next.use(initReactI18next).init({
  lng: storedLanguage === "en" ? "en" : "sk",
  fallbackLng: "sk",
  resources: {
    sk: { translation: sk },
    en: { translation: en },
  },
  interpolation: {
    escapeValue: false,
  },
});

document.documentElement.lang = i18next.language;
i18next.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});

export default i18next;
