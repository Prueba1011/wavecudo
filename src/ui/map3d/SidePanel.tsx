"use client";
// The side panel of the 3D page: the figures that follow the slider, the fixed ones, and the blocks of requirement 8.
import type { ReactNode } from "react";
import type { Key } from "../i18n/dictionary";
import { useT } from "../i18n/provider";
import { dateWithYear, formatNumber, shortDate, weekRange } from "../lib/format";
import { verdictKey } from "../lib/verdict";
import type { Comparison } from "./compare";
import type { MapInputs } from "./inputs";
import type { DaySeries } from "./series";
import type { Analysis2023, Mode, NowAnalysis } from "./simulation";
import type { EngineKind } from "@/gpu/engine";
import type { Level, Report, ZoneSummary } from "@/model/types";
import { levelOf } from "@/model/zones";
import { BALANCE_LIMIT } from "@/model/sim-season";

interface Props {
  mode: Mode;
  inputs: MapInputs;
  now: NowAnalysis | null;
  replay: Analysis2023 | null;
  series: DaySeries;
  dayIndex: number;
  engineKind: EngineKind;
  cpuReason: "asked" | "no-webgpu" | "gpu-failed" | null;
  runMs: number | null;
  comparison: Comparison | null;
  test: boolean;
  flash: boolean;
  radar: ReactNode;
  generation: number;
}

const PLACE_EMOJI = { school: "🏫", health: "🏥", university: "🎓", market: "🛒" } as const;
const REPORT_EMOJI = { water: "💧", containers: "🪣", dried: "✅" } as const;

export function SidePanel(props: Props) {
  const { t, lang } = useT();
  const { mode, series, dayIndex, now, replay, inputs } = props;
  const summary = now?.summary ?? null;
  return (
    <aside className="m3d-side" data-testid="side-panel" aria-label={t("map3d.side")}>
      <div className="card" data-testid="side-day">
        <h3>{t("map3d.side.day", { date: shortDate(series.dates[dayIndex], lang) })}</h3>
        <dl className="m3d-figures">
          <div><dt>{t("map3d.side.water")}</dt><dd data-testid="fig-water">{formatNumber(series.wetHectares[dayIndex], lang, 1)} ha</dd></div>
          <div><dt>{t("map3d.side.puddle")}</dt><dd data-testid="fig-puddle">{series.longestPuddleDays[dayIndex]}</dd></div>
          {mode === "now" ? <div><dt>{t("map3d.side.many")}</dt><dd data-testid="fig-many">{series.manyZones[dayIndex]}</dd></div> : null}
        </dl>
      </div>
      <div className="card" data-testid="side-fixed">
        {mode === "now" ? <NowFixed series={series} /> : <WarningFixed replay={replay} />}
      </div>
      {mode === "now" && summary ? <NowBlock summary={summary} /> : null}
      {mode === "now" && summary ? <PlacesBlock zones={summary.zones} /> : null}
      {mode === "now" ? <ReportsBlock reports={inputs.reports} flash={props.flash} generation={props.generation} /> : null}
      <RightBlock mode={mode} now={now} replay={replay} inputs={inputs} />
      {mode === "now" && summary ? <CalendarBlock summary={summary} /> : null}
      {props.radar}
      <BalanceBlock {...props} />
      {props.test && props.comparison ? <ComparisonBlock c={props.comparison} /> : null}
      <p className="small muted">{dateWithYear(series.dates[0], lang)} → {dateWithYear(series.dates[series.dates.length - 1], lang)}</p>
    </aside>
  );
}

function NowFixed({ series }: { series: DaySeries }) {
  const { t } = useT();
  if (series.mosquitoPeakIndex < 0) return <p data-testid="fig-peak">{t("map3d.side.peak.none")}</p>;
  const days = series.mosquitoPeakIndex - series.stopIndex;
  return <p data-testid="fig-peak">{t("map3d.side.peak", { n: days })}</p>;
}

function WarningFixed({ replay }: { replay: Analysis2023 | null }) {
  const { t } = useT();
  if (!replay) return <p>{t("common.loading")}</p>;
  return <p data-testid="fig-warning">{t("map3d.side.warning", { n: replay.replay.weeksOfWarning })}</p>;
}

function NowBlock({ summary }: { summary: NonNullable<NowAnalysis["summary"]> }) {
  const { t, lang } = useT();
  return (
    <div className="card" data-testid="side-now">
      <h3>{t("map3d.side.now")}</h3>
      <p className="small">{t("map3d.side.now.rain", { last: formatNumber(summary.rain.last7Mm, lang, 1), next: formatNumber(summary.rain.next7Mm, lang, 1) })}</p>
      <p className="small muted">{summary.rain.source[lang]}</p>
    </div>
  );
}

function PlacesBlock({ zones }: { zones: ZoneSummary[] }) {
  const { t, lang } = useT();
  const places = zones.flatMap((z) => z.exposedPlaces).sort((a, b) => b.people - a.people).slice(0, 6);
  return (
    <div className="card" data-testid="side-places">
      <h3>{t("map3d.side.places")}</h3>
      {places.length === 0 ? <p className="small">{t("team.detail.none")}</p> : (
        <ul className="m3d-list">
          {places.map((p) => (
            <li key={`${p.name}-${p.zone}`}>{PLACE_EMOJI[p.kind]} {p.name} · {p.zone} · {formatNumber(p.people, lang)}{p.waterNearby ? " 💧" : ""}{p.mosquitoesNearby ? " 🦟" : ""}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReportsBlock({ reports, flash, generation }: { reports: Report[]; flash: boolean; generation: number }) {
  const { t, lang } = useT();
  const latest = [...reports].sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1)).slice(0, 8);
  return (
    <div className={`card${flash ? " flash" : ""}`} data-testid="side-reports" data-generation={generation}>
      <h3>{t("map3d.side.reports", { n: reports.length })}</h3>
      <ul className="m3d-list">
        {latest.map((r) => (
          <li key={r.id}>
            {REPORT_EMOJI[r.type]} {t(`rtype.${r.type}` as Key)} · {shortDate(r.date, lang)}
            {r.depthCm !== null ? ` · ${r.depthCm}${r.approxDepth ? "~" : ""} cm` : ""}
            {r.photo ? <> · <a href={`/data/photos/${r.photo}`} target="_blank" rel="noreferrer">{t("rlist.photo")}</a></> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The browser's measurement, and any mismatch with the server's summary (shown, not hidden). */
function RightBlock({ mode, now, replay, inputs }: { mode: Mode; now: NowAnalysis | null; replay: Analysis2023 | null; inputs: MapInputs }) {
  const { t, lang } = useT();
  if (mode === "2023") {
    if (!replay) return null;
    const r = replay.replay;
    return (
      <div className="card" data-testid="side-right">
        <h3>{t("how.right")}</h3>
        <p>{t("how.right.2023", { weeks: r.weeksOfWarning, peak: r.realPeakWeek, early: r.peakWeeksEarly })}</p>
        {r.basinAuc !== null ? <p>{t("how.right.auc", { n: r.basinCount, auc: formatNumber(r.basinAuc, lang, 2), verdict: t(verdictKey(r.basinAuc)) })}</p> : null}
        {r.pressTotal > 0 ? <p>{t("how.right.press", { w: r.pressWet, t: r.pressTotal })}</p> : null}
      </div>
    );
  }
  if (!now) return null;
  const m = now.summary.measurement;
  const server = inputs.summary?.measurement ?? null;
  const mismatches: string[] = [];
  if (server) {
    if (Math.abs(server.hitsAlone - m.hitsAlone) > 2 || Math.abs(server.hitsWithReports - m.hitsWithReports) > 2) {
      mismatches.push(t("map3d.right.mismatch.hits", { sa: server.hitsAlone, sb: server.hitsWithReports, ba: m.hitsAlone, bb: m.hitsWithReports }));
    }
    const today = inputs.summary!.days.todayIndex;
    const serverHa = inputs.summary!.zones.reduce((s, z) => s + z.hectaresByDay[today], 0);
    const browserHa = now.summary.zones.reduce((s, z) => s + z.hectaresByDay[today], 0);
    if (serverHa > 0 && Math.abs(serverHa - browserHa) / serverHa > 0.01) {
      mismatches.push(t("map3d.right.mismatch.ha", { s: formatNumber(serverHa, lang, 1), b: formatNumber(browserHa, lang, 1) }));
    }
    const countMany = (zones: ZoneSummary[]) => zones.filter((z) => z.levelToday === "high").length;
    const sm = countMany(inputs.summary!.zones);
    const bm = countMany(now.summary.zones);
    if (sm !== bm && Math.abs(sm - bm) / Math.max(1, sm) > 0.01) mismatches.push(t("map3d.right.mismatch.many", { s: sm, b: bm }));
  }
  return (
    <div className="card" data-testid="side-right">
      <h3>{t("how.right")}</h3>
      {m.judged > 0 ? <p data-testid="right-hits">{t("how.right.hits", { n: m.judged, a: m.hitsAlone, b: m.hitsWithReports })}</p> : <p>{t("how.right.none")}</p>}
      {m.basinAuc !== null ? <p>{t("how.right.auc", { n: m.basinCount, auc: formatNumber(m.basinAuc, lang, 2), verdict: t(verdictKey(m.basinAuc)) })}</p> : null}
      {m.pressTotal > 0 ? <p>{t("how.right.press", { w: m.pressWet, t: m.pressTotal })}</p> : null}
      {mismatches.length === 0 ? <p className="small muted" data-testid="right-agrees">{server ? t("map3d.right.agrees") : t("map3d.right.nosummary")}</p> : mismatches.map((x, i) => <p key={i} className="notice" data-testid="right-mismatch">{x}</p>)}
      <p className="small muted">{t("how.rule")}</p>
    </div>
  );
}

const LEVEL_COLOR: Record<Level, string> = { high: "#e5277a", medium: "#d9770f", low: "#cfc3aa", none: "#faf6ec" };

function CalendarBlock({ summary }: { summary: NonNullable<NowAnalysis["summary"]> }) {
  const { t, lang } = useT();
  const top = [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank).slice(0, 12);
  return (
    <div className="card" data-testid="side-calendar">
      <h3>{t("map3d.side.calendar")}</h3>
      <div className="m3d-calendar-scroll">
        <table className="m3d-calendar">
          <thead>
            <tr>
              <th scope="col">{t("map3d.side.zone")}</th>
              {summary.weeks.map((w) => <th key={w.start} scope="col" title={weekRange(w.start, w.end, lang)}>{w.week}</th>)}
            </tr>
          </thead>
          <tbody>
            {top.map((z) => (
              <tr key={z.id}>
                <th scope="row">{z.id}</th>
                {z.mosquitoByWeek.map((v, i) => {
                  const level = levelOf(v);
                  return <td key={i} style={{ background: LEVEL_COLOR[level] }} title={`${t(`level.${level}` as Key)} · ${weekRange(summary.weeks[i].start, summary.weeks[i].end, lang)}`}>{level === "high" ? "▲" : level === "medium" ? "△" : ""}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BalanceBlock({ mode, now, replay, engineKind, cpuReason, runMs }: Props) {
  const { t, lang } = useT();
  const worst = mode === "now" ? (now ? Math.max(now.alone.worstBalanceError, now.corrected.worstBalanceError) : null) : replay ? replay.season.worstBalanceError : null;
  const engine = engineKind === "gpu" ? t("map3d.engine.gpu") : t("map3d.engine.cpu");
  return (
    <div className="card" data-testid="side-balance">
      <h3>{t("map3d.side.balance")}</h3>
      {worst !== null ? <p data-testid="balance">{t("map3d.side.balance.text", { pct: formatNumber(worst * 100, lang, 4), limit: formatNumber(BALANCE_LIMIT * 100, lang, 1) })}</p> : null}
      <p className="small" data-testid="engine-used">{engine}{runMs !== null ? ` · ${t("map3d.side.runtime", { s: formatNumber(runMs / 1000, lang, 1) })}` : ""}</p>
      {cpuReason ? <p className="small muted" data-testid="engine-reason">{t(`map3d.cpu.${cpuReason}` as Key)}</p> : null}
    </div>
  );
}

function ComparisonBlock({ c }: { c: Comparison }) {
  const { t, lang } = useT();
  const mark = (ok: boolean) => (ok ? t("map3d.test.agrees") : t("map3d.test.differs"));
  return (
    <div className="card" data-testid="comparison">
      <h3>{t("map3d.test.title")}</h3>
      <p data-testid="cmp-depth" data-agrees={c.depthAgrees}>
        {t("map3d.test.depth", { mm: formatNumber(c.maxDiffMm, lang, 3), date: c.maxDiffDate, row: c.maxDiffCell.row, col: c.maxDiffCell.column })} · <strong>{mark(c.depthAgrees)}</strong>
      </p>
      <p data-testid="cmp-levels" data-agrees={c.levelsAgree}>
        {t("map3d.test.levels", { n: c.levelDiffs.length })} · <strong>{mark(c.levelsAgree)}</strong>
        {c.levelDiffs.length > 0 ? ` (${c.levelDiffs.slice(0, 12).map((d) => `${d.zone}: ${d.a}/${d.b}`).join(", ")})` : ""}
      </p>
      <p data-testid="cmp-hits" data-agrees={c.hitsAgree}>
        {t("map3d.test.hits", { aa: c.hits.a.alone, ab: c.hits.a.withReports, ba: c.hits.b.alone, bb: c.hits.b.withReports, n: c.hits.judged })} · <strong>{mark(c.hitsAgree)}</strong>
      </p>
      <p data-testid="cmp-balance" data-agrees={c.balanceAgrees}>
        {t("map3d.test.balance", { a: formatNumber(c.balance.a * 100, lang, 4), b: formatNumber(c.balance.b * 100, lang, 4) })} · <strong>{mark(c.balanceAgrees)}</strong>
      </p>
      <p className="small" data-testid="cmp-times">{t("map3d.test.times", { ea: c.engines.a, a: formatNumber(c.runMs.a / 1000, lang, 1), eb: c.engines.b, b: formatNumber(c.runMs.b / 1000, lang, 1) })}</p>
    </div>
  );
}
