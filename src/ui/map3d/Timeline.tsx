"use client";
// The timeline: play, the day slider over a chart of rain, standing water, mosquitoes and the real dengue cases, and the wave label.
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n/provider";
import { shortDate } from "../lib/format";
import type { DaySeries } from "./series";
import type { Mode } from "./simulation";

/** Days per second while playing, and the pause at the stop day, as the brief fixes them. */
export const PLAY_DAYS_PER_SECOND = 5;
export const PAUSE_MS = 2600;

interface Props {
  series: DaySeries;
  mode: Mode;
  dayIndex: number;
  onDay: (index: number) => void;
  secondWave: boolean;
}

export function Timeline({ series, mode, dayIndex, onDay, secondWave }: Props) {
  const { t, lang } = useT();
  const [playing, setPlaying] = useState(false);
  const [banner, setBanner] = useState(false);
  const dayRef = useRef(dayIndex);
  dayRef.current = dayIndex;
  const last = series.dates.length - 1;

  useEffect(() => {
    if (!playing) return;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const next = dayRef.current + 1;
      if (next > last) {
        setPlaying(false);
        return;
      }
      onDay(next);
      dayRef.current = next;
      if (next === series.stopIndex) {
        setBanner(true);
        timer = setTimeout(() => {
          setBanner(false);
          timer = setTimeout(step, 1000 / PLAY_DAYS_PER_SECOND);
        }, PAUSE_MS);
      } else {
        timer = setTimeout(step, 1000 / PLAY_DAYS_PER_SECOND);
      }
    };
    timer = setTimeout(step, 1000 / PLAY_DAYS_PER_SECOND);
    return () => clearTimeout(timer);
  }, [playing, last, series.stopIndex, onDay]);

  useEffect(() => {
    setPlaying(false);
    setBanner(false);
  }, [series]);

  function toggle(): void {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (dayIndex >= last) onDay(0);
    setPlaying(true);
  }

  const date = series.dates[dayIndex];
  const afterToday = mode === "now" && dayIndex > series.stopIndex;
  const label = secondWave
    ? `${t("map3d.wave.second")}${afterToday ? t("map3d.wave.forecast") : ""}`
    : t("map3d.wave.first");

  return (
    <section className="m3d-timeline" aria-label={t("map3d.timeline")} data-testid="timeline">
      <div className="m3d-timeline-row">
        <button type="button" className="btn" onClick={toggle} data-testid="play" aria-pressed={playing}>
          {playing ? `⏸ ${t("map3d.pause")}` : `▶ ${t("map3d.play")}`}
        </button>
        <strong className="mono" data-testid="day-label">{shortDate(date, lang)}</strong>
        <span className={`m3d-wave ${secondWave ? "second" : "first"}`} data-testid="wave-label">{label}</span>
      </div>
      {banner ? (
        <p className="notice" role="status" data-testid="banner">
          {mode === "now" ? t("map3d.banner.today") : t("map3d.banner.later")}
        </p>
      ) : null}
      <Chart series={series} dayIndex={dayIndex} />
      <input
        type="range"
        min={0}
        max={last}
        value={dayIndex}
        onChange={(e) => onDay(Number(e.target.value))}
        aria-label={t("map3d.slider")}
        data-testid="day-slider"
        className="m3d-slider"
      />
      <ul className="m3d-chart-legend small">
        <li><i className="swatch" style={{ background: "#0b5cd6" }} />{t("map3d.chart.rain")}</li>
        <li><i className="swatch" style={{ background: "#7fa9e8" }} />{t("map3d.chart.standing")}</li>
        <li><i className="swatch" style={{ background: "#e5277a" }} />{t("map3d.chart.mosquitoes")}</li>
        <li><i className="swatch dashed" style={{ borderColor: "#d9770f" }} />{mode === "now" ? t("map3d.chart.cases.now") : t("map3d.chart.cases.2023")}</li>
      </ul>
    </section>
  );
}

const W = 800;
const H = 140;

function Chart({ series, dayIndex }: { series: DaySeries; dayIndex: number }) {
  const { t } = useT();
  const n = series.dates.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const scale = (values: (number | null)[]) => {
    const max = Math.max(1e-9, ...values.map((v) => v ?? 0));
    return (v: number) => H - 6 - (v / max) * (H - 14);
  };
  const rainY = scale(series.rainMm);
  const standY = scale(series.standingHectares);
  const casesY = scale(series.cases);
  const mosqY = (v: number) => H - 6 - v * (H - 14);
  const bar = Math.max(1, W / n - 1);
  const standPath = series.standingHectares.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${standY(v).toFixed(1)}`).join(" ");
  const mosqPath = series.mosquitoShare.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${mosqY(v).toFixed(1)}`).join(" ");
  let casesPath = "";
  series.cases.forEach((v, i) => {
    if (v === null) return;
    casesPath += `${casesPath === "" || series.cases[i - 1] === null ? "M" : "L"}${x(i).toFixed(1)},${casesY(v).toFixed(1)} `;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="m3d-chart" role="img" aria-label={t("map3d.chart.alt")} preserveAspectRatio="none" data-testid="chart">
      <rect x={0} y={0} width={W} height={H} fill="#faf6ec" />
      {series.rainMm.map((v, i) => (v > 0 ? <rect key={i} x={x(i) - bar / 2} y={rainY(v)} width={bar} height={H - 6 - rainY(v)} fill="#0b5cd6" opacity={0.55} /> : null))}
      <path d={standPath} fill="none" stroke="#7fa9e8" strokeWidth={2} />
      <path d={mosqPath} fill="none" stroke="#e5277a" strokeWidth={2} />
      {casesPath ? <path d={casesPath} fill="none" stroke="#d9770f" strokeWidth={2} strokeDasharray="6 4" /> : null}
      <line x1={x(series.stopIndex)} x2={x(series.stopIndex)} y1={0} y2={H} stroke="#1d1a16" strokeWidth={1} strokeDasharray="2 3" />
      <line x1={x(dayIndex)} x2={x(dayIndex)} y1={0} y2={H} stroke="#1d1a16" strokeWidth={2} />
    </svg>
  );
}
