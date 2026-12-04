// Common parts of the tool answers: language choice, plain text comparison and the sentence that carries the model's accuracy.
import type { Bilingual, Lang, Summary } from "../model/types";

export function pick(text: Bilingual, lang: Lang): string {
  return text[lang];
}

/** Text to compare: no accents, lower case, single spaces ("Veintiseis" equals "Veintiséis"). */
export function simple(text: unknown): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

/** The reliability sentence every forecast-style answer carries. The numbers come from the summary. */
export function confidence(summary: Summary, lang: Lang): string {
  const m = summary.measurement;
  const auc = m.basinAuc === null ? null : m.basinAuc.toFixed(3);
  if (lang === "en") {
    return (
      `On ${summary.today} the model matched ${m.hitsAlone} of ${m.judged} reported puddles on its own and ${m.hitsWithReports} of ${m.judged} with earlier reports` +
      (auc ? `; blind-basin AUC ${auc} (0.5 = chance).` : ".")
    );
  }
  return (
    `Al ${summary.today} el modelo acertó ${m.hitsAlone} de ${m.judged} charcos reportados por sí solo y ${m.hitsWithReports} de ${m.judged} con los reportes previos` +
    (auc ? `; AUC de cuencas ciegas ${auc.replace(".", ",")} (0,5 = azar).` : ".")
  );
}

export function levelText(level: string, lang: Lang): string {
  const es: Record<string, string> = { high: "alto", medium: "medio", low: "bajo", none: "sin zancudos" };
  const en: Record<string, string> = { high: "high", medium: "medium", low: "low", none: "none" };
  return (lang === "en" ? en : es)[level] ?? level;
}
