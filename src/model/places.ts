// Names and people counts of the places where many people gather (BRIEF.md section 3 and section 4 "Exposed places").
import type { PlaceKind } from "./types";

// Capitals the brief keeps in a name: I.E., IE, UGEL, ESSALUD, MINSA, DIRESA, SARE, II, III and IV, and UTP, UNP, UDEP and SENATI.
// Two small additions so names stay readable: longer Roman numerals (a school called "Juan XXIII") and
// dotted abbreviations such as S.A.C. or E.S.
const ALWAYS_CAPS = new Set(["IE", "UGEL", "ESSALUD", "MINSA", "DIRESA", "SARE", "UTP", "UNP", "UDEP", "SENATI"]);
// Roman numerals stay in capitals only when the name came in capitals, so a word like "Vi" is not touched.
const ROMAN = new Set([
  "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI",
  "XVII", "XVIII", "XIX", "XX", "XXI", "XXII", "XXIII",
]);
const LOWER_WORDS = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "en", "al", "a", "con", "por", "para", "o", "u"]);

const DOTTED_ABBREVIATION = /^(?:\p{L}\.){2,}\p{L}?\.?$/u;

function capitalizeRuns(token: string): string {
  // Capitalize the first letter of each run of letters, lower-case the rest ("o'brien" stays readable enough).
  return token.toLocaleLowerCase("es").replace(/\p{L}[\p{L}\p{N}]*/gu, (word) => word.charAt(0).toLocaleUpperCase("es") + word.slice(1));
}

/** Title case for names that come in capitals. Keeps the abbreviations the brief lists in capitals. */
export function titleCase(name: string): string {
  const tokens = name.trim().split(/\s+/);
  return tokens
    .map((token, index) => {
      const bare = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      const noDots = bare.replace(/\./g, "").toUpperCase();
      if (DOTTED_ABBREVIATION.test(bare)) return token.toUpperCase();
      if (ALWAYS_CAPS.has(noDots)) return token.toUpperCase();
      if (ROMAN.has(noDots) && bare === bare.toUpperCase()) return token.toUpperCase();
      if (index > 0 && LOWER_WORDS.has(bare.toLocaleLowerCase("es"))) return token.toLocaleLowerCase("es");
      return capitalizeRuns(token);
    })
    .join(" ");
}

/** Strips a leading school code ("15317 San Juan" becomes "San Juan"). Names that are only digits stay as they are. */
export function stripSchoolCode(name: string): { shortName: string; digitsOnly: boolean } {
  const trimmed = name.trim();
  if (/^[\d\s]+$/.test(trimmed)) return { shortName: trimmed, digitsOnly: true };
  const stripped = trimmed.replace(/^\d[\d\s-]*\s+/, "").trim();
  return { shortName: stripped.length > 0 ? stripped : trimmed, digitsOnly: false };
}

/** People per place: students when known (else 150), health centers 300 (category II or III: 2,000), universities 3,000, markets 1,500. */
export function peopleFor(kind: PlaceKind, detail: string, students: number | null): number {
  switch (kind) {
    case "school":
      return students != null && students > 0 ? students : 150;
    case "health":
      return /categor[ií]a\s+(?:II|III)\b/i.test(detail) ? 2000 : 300;
    case "university":
      return 3000;
    case "market":
      return 1500;
  }
}

/** Weight of a place when choosing the reference place of a zone: names that are only digits count a tenth. */
export function referenceWeight(people: number, digitsOnly: boolean): number {
  return digitsOnly ? people / 10 : people;
}
