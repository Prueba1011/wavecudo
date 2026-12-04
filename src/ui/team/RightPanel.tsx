"use client";
// "Did we get it right?": the measured hits, the blind basins, the press places, the 2023 warning, a forecast to check later, and every judged report.
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { formatNumber, longDate, shortDate } from "../lib/format";
import { verdictKey } from "../lib/verdict";

export function RightPanel({ summary }: { summary: Summary }) {
  const { t, lang } = useT();
  const m = summary.measurement;
  const r = summary.replay2023;
  const f = summary.forecast;
  const judged = summary.reports.filter((x) => x.judged);
  const missed = judged.filter((x) => x.outcomeAlone === "missed").length;
  return (
    <>
      <h2 className="section-title">{t("team.right.title")}</h2>
      <div className="card" data-testid="right-figures">
        <p>{t("team.right.hits", { a: m.hitsAlone, b: m.hitsWithReports, n: m.judged })}</p>
        <p>{t("team.right.false", { fa: m.falseAlarmsAlone, fb: m.falseAlarmsWithReports })}</p>
        <p>{t("team.right.missed", { ma: m.missedAlone, mb: m.missedWithReports })}</p>
        {m.basinAuc !== null ? (
          <p>{t("how.right.auc", { n: m.basinCount, auc: formatNumber(m.basinAuc, lang, 2), verdict: t(verdictKey(m.basinAuc)) })}</p>
        ) : (
          <p>{t("how.right.none")}</p>
        )}
        <p>{t("how.right.press", { w: m.pressWet, t: m.pressTotal })}</p>
        {r ? (
          <p>
            {t("team.right.2023", { date: longDate(r.warningDate, lang), warn: r.warningWeek, weeks: r.weeksOfWarning, peak: r.realPeakWeek, model: r.modelPeakWeek })}
          </p>
        ) : null}
      </div>

      <h2 className="section-title">{t("team.right.forecast")}</h2>
      <div className="card" data-testid="right-forecast">
        <p>
          {f.mosquitoPeak && f.casesStart && f.casesStartWeek
            ? t("team.right.forecast.text", {
                peak: longDate(f.mosquitoPeak, lang),
                later: f.peakAtEndOfForecast ? t("home.s.later") : "",
                cases: longDate(f.casesStart, lang),
                week: f.casesStartWeek.week,
              })
            : t("home.col.cases.none")}
        </p>
        <p className="small muted">{t("team.right.forecast.moves")}</p>
      </div>

      <h2 className="section-title">{t("team.right.table")}</h2>
      <div style={{ overflowX: "auto" }}>
        <table className="plain" data-testid="report-table">
          <thead>
            <tr>
              <th>{t("col.date")}</th>
              <th>{t("col.zone")}</th>
              <th>{t("col.type")}</th>
              <th>{t("col.said")}</th>
              <th>{t("col.alone")}</th>
              <th>{t("col.with")}</th>
            </tr>
          </thead>
          <tbody>
            {judged.map((x) => (
              <tr key={x.id} data-outcome={x.outcomeAlone}>
                <td>{shortDate(x.date, lang)}</td>
                <td className="mono">{x.zone ?? "–"}</td>
                <td>{t(`rtype.${x.type}` as Key)}</td>
                <td>{x.type === "water" && x.depthCm !== null ? `${x.approxDepth ? "~" : ""}${formatNumber(x.depthCm, lang, 1)} cm` : "0 cm"}</td>
                <td>
                  {x.aloneCm === null ? "–" : formatNumber(x.aloneCm, lang, 1)} cm · {t(`outcome.${x.outcomeAlone}` as Key)}
                </td>
                <td>
                  {x.modelSaidCm === null ? "–" : formatNumber(x.modelSaidCm, lang, 1)} cm · {t(`outcome.${x.outcomeWithReports}` as Key)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="section-title">{t("team.right.fails")}</h2>
      <ul>
        <li>{t("team.right.fails.missed", { n: missed })}</li>
        {([1, 2, 3, 4, 5, 6] as const).map((n) => (
          <li key={n}>{t(`how.limit.${n}` as Key)}</li>
        ))}
      </ul>
    </>
  );
}
