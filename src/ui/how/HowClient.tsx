"use client";
import { useSummary } from "../data/use-summary";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { formatNumber } from "../lib/format";
import { verdictKey } from "../lib/verdict";
import { Footer } from "../shell/Footer";
import { StatusLine } from "../shell/StatusLine";
import { SummaryGate } from "../shell/SummaryGate";
import type { Summary } from "@/model/types";

const CHAIN = [1, 2, 3, 4, 5, 6];
const CORRECTS = [1, 2, 3, 4, 5, 6];
const GLOSSARY = ["zone", "puddle", "blind", "level", "week", "auc", "brigade"];

export function HowClient() {
  const state = useSummary();
  return (
    <SummaryGate state={state} reload={state.reload}>
      {(summary) => <How summary={summary} />}
    </SummaryGate>
  );
}

function How({ summary }: { summary: Summary }) {
  const { t, lang } = useT();
  const m = summary.measurement;
  const r = summary.replay2023;
  return (
    <>
      <h1>{t("how.title")}</h1>
      <p>{t("how.intro")}</p>
      <StatusLine summary={summary} />

      <h2 className="section-title">{t("how.chain")}</h2>
      <ol className="chain">
        {CHAIN.map((n) => (
          <li key={n}>
            <div>
              <h3>{t(`how.s${n}.t` as Key)}</h3>
              <p>{t(`how.s${n}.x` as Key)}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="section-title">{t("how.corrects")}</h2>
      <div className="cards">
        {CORRECTS.map((n) => (
          <article className="card" key={n}>
            <h3>{t(`how.c${n}.t` as Key)}</h3>
            <p>{t(`how.c${n}.x` as Key)}</p>
          </article>
        ))}
      </div>

      <h2 className="section-title">{t("how.right")}</h2>
      <div className="card" data-testid="accuracy">
        {m.judged > 0 ? <p>{t("how.right.hits", { n: m.judged, a: m.hitsAlone, b: m.hitsWithReports })}</p> : <p>{t("how.right.none")}</p>}
        {m.basinAuc !== null ? <p>{t("how.right.auc", { n: m.basinCount, auc: formatNumber(m.basinAuc, lang, 2), verdict: t(verdictKey(m.basinAuc)) })}</p> : null}
        {m.pressTotal > 0 ? <p>{t("how.right.press", { w: m.pressWet, t: m.pressTotal })}</p> : null}
        {r ? <p>{t("how.right.2023", { weeks: r.weeksOfWarning, peak: r.realPeakWeek, early: r.peakWeeksEarly })}</p> : null}
        <p className="small muted">{t("how.rule")}</p>
      </div>

      <h2 className="section-title">{t("how.auto")}</h2>
      <ul>
        {([1, 2, 3] as const).map((n) => (
          <li key={n}>{t(`how.auto.${n}` as Key)}</li>
        ))}
      </ul>

      <h2 className="section-title">{t("how.limits")}</h2>
      <ul data-testid="limits">
        {([1, 2, 3, 4, 5, 6] as const).map((n) => (
          <li key={n}>{t(`how.limit.${n}` as Key)}</li>
        ))}
      </ul>

      <h2 className="section-title">{t("how.glossary")}</h2>
      <dl className="glossary">
        {GLOSSARY.map((g) => (
          <div key={g}>
            <dt>{t(`gl.${g}` as Key)}</dt>
            <dd>{t(`gl.${g}.x` as Key, { n: m.basinCount })}</dd>
          </div>
        ))}
      </dl>
      <Footer summary={summary} />
    </>
  );
}