"use client";
// The play timeline of the Home map: one step per visible week, then "Alert: next 2 weeks · water today". One week every 1.1 s, stops at the alert.
import { useEffect, useState } from "react";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import { weekRange } from "../lib/format";
import type { Step } from "../maps/HomeMap";

export const STEP_MS = 1100;

export function stepOf(index: number, summary: Summary): Step {
  return index >= summary.weeks.length ? "alert" : index;
}

export function WeekPlayer({ summary, index, onChange }: { summary: Summary; index: number; onChange: (index: number) => void }) {
  const { t, lang } = useT();
  const last = summary.weeks.length; // the alert step
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => onChange(Math.min(last, index + 1)), STEP_MS);
    if (index >= last) setPlaying(false);
    return () => clearInterval(id);
  }, [playing, index, last, onChange]);

  const week = index < last ? summary.weeks[index] : null;
  const label = week
    ? `${t("play.week", { w: week.week, range: weekRange(week.start, week.end, lang) })}${week.current ? ` · ${t("play.this")}` : week.forecast ? ` · ${t("play.forecast")}` : ""}`
    : t("play.alert");

  return (
    <div className="player" data-testid="week-player">
      <button
        type="button"
        className="btn round"
        aria-label={playing ? t("play.pause") : t("play.play")}
        data-testid="play-button"
        onClick={() => {
          if (playing) setPlaying(false);
          else {
            if (index >= last) onChange(0);
            setPlaying(true);
          }
        }}
      >
        <i className={`ti ${playing ? "ti-player-pause" : "ti-player-play"}`} aria-hidden="true" />
      </button>
      <input
        type="range"
        min={0}
        max={last}
        value={index}
        aria-label={t("play.slider")}
        data-testid="week-slider"
        onChange={(e) => {
          setPlaying(false);
          onChange(Number(e.target.value));
        }}
      />
      <span className="label" data-testid="week-label" aria-live="polite">
        {label}
      </span>
    </div>
  );
}