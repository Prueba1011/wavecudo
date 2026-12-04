import type { Key } from "../i18n/dictionary";

/** Plain words for an AUC. 0.5 is chance. The brief fixes "a bit better than chance" for 0.65; the other bands are ours. */
export function verdictKey(auc: number): Key {
  if (auc < 0.5) return "verdict.worse";
  if (auc < 0.6) return "verdict.barely";
  if (auc < 0.7) return "verdict.bit";
  return "verdict.clearly";
}