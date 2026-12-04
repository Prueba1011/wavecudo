"use client";
// The alert as a risograph poster band: halftone dots in the level's ink, the level word, and the date of the mosquito peak as a giant number.
import type { Level } from "@/model/types";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { dayMonth } from "../lib/format";

export function PosterBand({
  level,
  topLeft,
  topRight,
  kicker,
  peakDate,
  sentence,
}: {
  level: Level;
  topLeft: string;
  topRight: string;
  kicker: string;
  /** Date of the mosquito peak; null leaves the giant number out. */
  peakDate: string | null;
  sentence: string;
}) {
  const { t, lang } = useT();
  const dm = peakDate ? dayMonth(peakDate, lang) : null;
  return (
    <section className={`poster ${level}`} data-testid="poster" data-level={level} aria-label={kicker}>
      <div className="poster-inner">
        <div className="poster-top">
          <span>{topLeft}</span>
          <span>{topRight}</span>
        </div>
        <div className="poster-kicker">{kicker}</div>
        <div className="poster-level" data-testid="poster-level">
          {t(`level.${level}.word` as Key)}
        </div>
        {dm ? (
          <div className="poster-date" data-testid="poster-date">
            <span className="day">{dm.day}</span>
            <span className="month">{dm.month}</span>
          </div>
        ) : null}
        <p className="poster-sentence" data-testid="poster-sentence">
          {sentence}
        </p>
      </div>
    </section>
  );
}