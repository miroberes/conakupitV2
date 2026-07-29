import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import sk from "./locales/sk.json";
import en from "./locales/en.json";

const STORAGE_KEY = "language";
const storedLanguage = localStorage.getItem(STORAGE_KEY);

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

export default i18next;
