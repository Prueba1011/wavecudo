"use client";
import type { ReactNode } from "react";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import type { SummaryState } from "../data/use-summary";

/** Shows "Loading…", the slow note, the first-calculation note or an error, and the page once the summary is there. */
export function SummaryGate({ state, reload, children }: { state: SummaryState; reload: () => void; children: (summary: Summary) => ReactNode }) {
  const { t } = useT();
  if (state.phase === "ready") return <>{children(state.summary)}</>;
  if (state.phase === "loading") {
    return (
      <div className="loading" role="status">
        <p>{t("common.loading")}</p>
        {state.slow ? <p>{t("common.slow")}</p> : null}
      </div>
    );
  }
  return (
    <div className="notice" role="status">
      <p>{state.phase === "calculating" ? t("common.calculating") : t("common.error")}</p>
      <button type="button" className="btn secondary" onClick={reload}>
        {t("common.retry")}
      </button>
    </div>
  );
}