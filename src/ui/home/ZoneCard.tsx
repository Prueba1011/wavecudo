"use client";
// The pull-up card of the Home map: the zone's name and reference place, its level, the two waves, what is coming and what to do.
import Link from "next/link";
import type { Summary, ZoneSummary } from "@/model/types";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { longDate } from "../lib/format";
import { peakAhead } from "../lib/levels";
import { TwoWavesChart } from "./TwoWavesChart";

export function ZoneCard({ summary, zone, onClose }: { summary: Summary; zone: ZoneSummary; onClose: () => void }) {
  const { t, lang } = useT();
  const peak = peakAhead(zone, summary.today);
  const peakText = peak && (zone.alert.level === "high" || zone.alert.level === "medium") ? t("card.peak", { date: longDate(peak, lang) }) : "";
  return (
    <aside className="pullup" data-testid="zone-card" aria-label={t("zone.title", { id: zone.id })}>
      <div className="row" style={{ marginTop: 0, justifyContent: "space-between", alignItems: "center" }}>
        <h3>{t("zone.title", { id: zone.id })}</h3>
        <button type="button" className="btn secondary" onClick={onClose} aria-label={t("card.close")}>
          <i className="ti ti-x" aria-hidden="true" />
        </button>
      </div>
      <p className="small muted">{zone.referencePlace ? t("card.reference", { place: zone.referencePlace }) : null}</p>
      <p>
        <span className={`chip ${zone.alert.level}`} data-testid="zone-card-level">
          {t(`level.${zone.alert.level}` as Key)}
        </span>
      </p>
      <TwoWavesChart summary={summary} zone={zone} mini />
      <p style={{ marginTop: ".75rem" }} data-testid="zone-card-sentence">
        {t(`card.level.${zone.alert.level}` as Key, { peak: peakText })} {t("card.now", { action: zone.priority.action[lang] })}
      </p>
      <div className="row">
        <Link className="btn" href={`/report?z=${zone.id}`}>
          {t("card.report")}
        </Link>
        <Link className="btn secondary" href={`/zone?z=${zone.id}`}>
          {t("card.see")}
        </Link>
      </div>
    </aside>
  );
}