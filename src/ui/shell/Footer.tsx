"use client";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import { dateTime } from "../lib/format";

export function Footer({ summary }: { summary: Summary }) {
  const { t, lang } = useT();
  return (
    <footer className="footer">
      <p>{t("footer.calc", { when: dateTime(summary.generatedAt, lang), terrain: summary.terrain, rain: summary.rain.source[lang] })}</p>
      <p>{t("footer.warning")}</p>
      <p>{t("footer.licenses")}</p>
    </footer>
  );
}