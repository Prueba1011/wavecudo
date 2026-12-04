"use client";
// One small chart with the two waves on the same date axis: water by day (blue) and mosquitoes by week (fuchsia), each at its own scale,
// today as a dotted line, the forecast shaded, and the start of cases as an amber dashed line when it falls inside the chart.
import type { Summary, ZoneSummary } from "@/model/types";
import { useT } from "../i18n/provider";
import { daysBetween, shortDate } from "../lib/format";

const W = 600;

export function TwoWavesChart({ summary, zone, mini }: { summary: Summary; zone?: ZoneSummary | null; mini?: boolean }) {
  const { t, lang } = useT();
  const dates = summary.days.dates;
  const n = dates.length;
  const H = mini ? 90 : 150;
  const left = 8;
  const right = 8;
  const top = 12;
  const bottom = mini ? 8 : 30;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const x = (i: number): number => left + (plotW * i) / Math.max(1, n - 1);
  const dayIndex = (date: string): number => daysBetween(dates[0], date);

  // water by day: the zone's hectares, or the whole city's
  const water = dates.map((_, i) => (zone ? zone.hectaresByDay[i] : summary.zones.reduce((s, z) => s + z.hectaresByDay[i], 0)));
  const waterMax = Math.max(0.0001, ...water);
  const waterPath = water.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${(top + plotH - (v / waterMax) * plotH).toFixed(1)}`).join(" ");
  const waterArea = `${waterPath} L${x(n - 1).toFixed(1)},${top + plotH} L${x(0).toFixed(1)},${top + plotH} Z`;

  // mosquitoes by week: a bar across the days of each week that falls inside the chart
  const weekValues = summary.weeks.map((_, w) => (zone ? zone.mosquitoByWeek[w] : summary.zones.reduce((s, z) => s + z.mosquitoByWeek[w], 0)));
  const mosqMax = Math.max(0.0001, ...weekValues);
  const bars = summary.weeks
    .map((week, w) => {
      const from = Math.max(0, dayIndex(week.start));
      const to = Math.min(n - 1, dayIndex(week.end));
      if (to < 0 || from > n - 1 || to < from) return null;
      const height = (weekValues[w] / mosqMax) * plotH;
      return { key: week.start, x: x(from) - (from === 0 ? 0 : plotW / (n - 1) / 2), width: Math.max(2, x(to) - x(from) + plotW / (n - 1)), height };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  const todayX = x(summary.days.todayIndex);
  const cases = summary.forecast.casesStart;
  const casesIndex = cases ? dayIndex(cases) : -1;
  const casesInside = casesIndex >= 0 && casesIndex <= n - 1;

  const ticks: number[] = [];
  for (let i = 0; i < n; i += 5) ticks.push(i);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={t("chart.aria")} data-testid={mini ? "mini-chart" : "two-waves-chart"}>
        <rect x={todayX} y={top} width={Math.max(0, x(n - 1) - todayX)} height={plotH} fill="#1d1a16" opacity="0.07" />
        {bars.map((b) => (
          <rect key={b.key} x={b.x} y={top + plotH - b.height} width={b.width} height={b.height} fill="#e5277a" opacity="0.32" />
        ))}
        <path d={waterArea} fill="#0b5cd6" opacity="0.18" />
        <path d={waterPath} fill="none" stroke="#0b5cd6" strokeWidth="1.6" />
        <line x1={todayX} x2={todayX} y1={top} y2={top + plotH} stroke="#1d1a16" strokeWidth="1.5" strokeDasharray="2 3" />
        {casesInside ? <line x1={x(casesIndex)} x2={x(casesIndex)} y1={top} y2={top + plotH} stroke="#d9770f" strokeWidth="2" strokeDasharray="6 4" /> : null}
        <line x1={left} x2={W - right} y1={top + plotH} y2={top + plotH} stroke="#1d1a16" strokeWidth="1.5" />
        {!mini
          ? ticks.map((i) => (
              <text key={i} x={x(i)} y={H - 10} textAnchor="middle">
                {shortDate(dates[i], lang)}
              </text>
            ))
          : null}
        {!mini ? (
          <text x={todayX + 4} y={top + 10}>
            {t("chart.today")}
          </text>
        ) : null}
      </svg>
      {!mini ? (
        <div className="chart-legend">
          <span>
            <i style={{ borderColor: "#0b5cd6" }} />
            {t("chart.water")}
          </span>
          <span>
            <i style={{ borderColor: "#e5277a" }} />
            {t("chart.mosq")}
          </span>
          <span>
            <i style={{ borderColor: "#1d1a16", borderTopStyle: "dotted" }} />
            {t("chart.today")} · {t("chart.forecast")}
          </span>
          {casesInside ? (
            <span>
              <i style={{ borderColor: "#d9770f", borderTopStyle: "dashed" }} />
              {t("chart.cases")}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
