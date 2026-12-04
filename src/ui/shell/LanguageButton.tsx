"use client";
import { useT } from "../i18n/provider";

export function LanguageButton() {
  const { lang, setLang, t } = useT();
  return (
    <button type="button" className="lang-button" onClick={() => setLang(lang === "es" ? "en" : "es")} aria-label={t("lang.switch")}>
      {t("lang.button")}
    </button>
  );
}