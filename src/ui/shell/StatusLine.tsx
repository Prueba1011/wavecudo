"use client";
import type { Summary } from "@/model/types";
import { useServerStatus } from "../data/use-summary";
import { useT } from "../i18n/provider";
import { dateTime } from "../lib/format";

/** The calculation status line, checked every 20 s: a new calculation is ready, or when the next one starts. */
export function StatusLine({ summary }: { summary: Summary }) {
  const { t, lang } = useT();
  const status = useServerStatus();
  let text: string | null = null;
  let refresh = false;
  if (status?.running) text = t("status.running");
  else if (status?.last && status.last.at !== summary.generatedAt) {
    text = t("status.ready");
    refresh = true;
  } else if (status?.pending?.reason === "reports") {
    const minutes = Math.ceil(status.pending.in_seconds / 60);
    text = minutes <= 0 ? t("status.soon") : t("status.in", { n: minutes });
  }
  return (
    <div className="status-line" role="status" data-testid="status-line">
      <span>{t("status.last", { when: dateTime(summary.generatedAt, lang) })}</span>
      {text ? <span>· {text}</span> : null}
      {refresh ? (
        <button type="button" onClick={() => window.location.reload()}>
          {t("status.refresh")}
        </button>
      ) : null}
    </div>
  );
}