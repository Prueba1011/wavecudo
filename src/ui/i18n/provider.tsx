"use client";
// The language of the visitor: ?lang=es|en (remembered), then the ES/EN button (remembered on the device), then the browser's language.
// The server picks the first language from the cookie and the browser's header, so the page renders in the right language at once.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Lang } from "@/model/types";
import { fill } from "../lib/format";
import { LANG_COOKIE, LANG_STORAGE_KEY } from "./constants";
import { dictionary, type Key } from "./dictionary";

const STORAGE_KEY = LANG_STORAGE_KEY;

interface LangContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: Key, params?: Record<string, string | number>) => string;
}

const LangContext = createContext<LangContextValue | null>(null);

function persist(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // storage may be blocked
  }
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = lang;
}

export function LangProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("lang");
    if (asked === "es" || asked === "en") {
      setLangState(asked);
      persist(asked);
    } else {
      document.documentElement.lang = initial;
    }
  }, [initial]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    persist(next);
  }, []);

  const value = useMemo<LangContextValue>(
    () => ({
      lang,
      setLang,
      // a key that is missing shows as itself, so a missing text is easy to see instead of breaking the page
      t: (key, params) => fill(dictionary[lang][key] ?? key, params),
    }),
    [lang, setLang],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useT(): LangContextValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useT must be used inside LangProvider");
  return ctx;
}