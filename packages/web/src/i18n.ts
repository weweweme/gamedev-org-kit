import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import { en } from "./locales/en";
import { ko } from "./locales/ko";

/**
 * UI language. Data text (role names, summaries) follows the same language through
 * pickText, falling back to Korean when an English text is missing.
 */
export type Lang = "ko" | "en";
export const languages: Lang[] = ["ko", "en"];

const STORAGE_KEY = "gamedev-org-kit:lang";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "ko" || saved === "en") return saved;
  } catch {
    // Storage can be unavailable; fall back to the browser language.
  }
  return navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en";
}

void i18n.use(initReactI18next).init({
  resources: { ko: { translation: ko }, en: { translation: en } },
  lng: initialLang(),
  fallbackLng: "ko",
  interpolation: { escapeValue: false },
});

i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
  try {
    localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // Remembering the choice is a convenience only.
  }
});
document.documentElement.lang = i18n.language;

export function setLang(lang: Lang) {
  void i18n.changeLanguage(lang);
}

/** Translation function plus the current language for pickText. */
export function useT() {
  const { t, i18n: instance } = useTranslation();
  const lang: Lang = instance.language === "en" ? "en" : "ko";
  return { t, lang };
}

export default i18n;
