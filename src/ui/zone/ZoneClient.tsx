"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReportSummary, Summary, ZoneSummary } from "@/model/types";
import { useSummary } from "../data/use-summary";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { MapLegend } from "../home/MapLegend";
import { PosterBand } from "../home/PosterBand";
import { TwoWavesChart } from "../home/TwoWavesChart";
import { addDays, dateWithYear, formatNumber, longDate, shortDate } from "../lib/format";
import { peakAhead, zoneById } from "../lib/levels";
import { rememberZone } from "../lib/storage";
import type { ZoneLayerKind } from "../maps/ZoneMap";
import { Footer } from "../shell/Footer";
import { StatusLine } from "../shell/StatusLine";
import { SummaryGate } from "../shell/SummaryGate";

const ZoneMap = dynamic(() => import("../maps/ZoneMap").then((m) => m.ZoneMap), { ssr: false });

export function ZoneClient({ zoneId }: { zoneId: string | null }) {
  const state = useSummary();
  return (
    <SummaryGate state={state} reload={state.reload}>
      {(summary) => {
        const zone = zoneById(summary, zoneId);
        return zone ? <ZonePage summary={summary} zone={zone} /> : <ZonePicker summary={summary} />;
      }}
    </SummaryGate>
  );
}

function ZonePicker({ summary }: { summary: Summary }) {
  const { t } = useT();
  return (
    <section>
      <h1>{t("zone.unknown.title")}</h1>
      <p>{t("zone.unknown.text")}</p>
      <nav aria-label={t("zone.pick.label")} className="row" style={{ display: "flex", flexWrap: "wrap", gap: ".4rem" }}>
        {[...summary.zones]
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .map((z) => (
            <Link key={z.id} className="btn secondary" href={`/zone?z=${z.id}`}>
              {z.id}
            </Link>
          ))}
      </nav>
      <p>
        <Link href="/">{t("nav.home")}</Link>
      </p>
    </section>
  );
}

function ZonePage({ summary, zone }: { summary: Summary; zone: ZoneSummary }) {
  const { t, lang } = useT();
  useEffect(() => rememberZone(zone.id), [zone.id]);

  const level = zone.alert.level;
  const peak = peakAhead(zone, summary.today);
  const strong = level === "high" || level === "medium";
  const showPeakDate = level !== "none" && peak !== null;
  const sentence =
    strong && peak
      ? t(level === "high" ? "zone.s.high" : "zone.s.medium", { date: longDate(peak, lang) })
      : strong
        ? t("zone.s.nopeak", { many: t(level === "high" ? "zone.many.high" : "zone.many.medium") })
        : t(level === "low" ? "zone.s.low" : "zone.s.none");

  const reports = summary.reports.filter((r) => r.zone === zone.id);
  const defaultLayer: ZoneLayerKind = level !== "none" && zone.deepestCmToday < 10 ? "mosquito" : "water";
  const [layer, setLayer] = useState<ZoneLayerKind>(defaultLayer);

  return (
    <>
      <PosterBand
        level={level}
        topLeft={`${t("zone.title", { id: zone.id })}${zone.referencePlace ? ` · ${zone.referencePlace}` : ""}`}
        topRight={zone.district ?? dateWithYear(summary.today, lang)}
        kicker={`${t("zone.kicker")} ${zone.id}`}
        peakDate={showPeakDate ? peak : null}
        sentence={sentence}
      />
      <StatusLine summary={summary} />

      <h2 className="section-title">{t("zone.waves")}</h2>
      <TwoWavesChart summary={summary} zone={zone} />

      <WhatToDo summary={summary} zone={zone} />
      <ReportsCard summary={summary} zone={zone} reports={reports} />

      <h2 className="section-title">{t("zone.map")}</h2>
      <div className="layer-buttons" role="group" aria-label={t("zone.map")}>
        {(["water", "mosquito"] as ZoneLayerKind[]).map((k) => (
          <button key={k} type="button" className="btn secondary" aria-pressed={layer === k} data-testid={`layer-${k}`} onClick={() => setLayer(k)}>
            {t(k === "water" ? "layer.water" : "layer.mosq")}
          </button>
        ))}
      </div>
      <figure className="figure">
        <div className="map-frame">
          <ZoneMap summary={summary} zone={zone} layer={layer} />
        </div>
        <MapLegend water={layer === "water"} mosquito={layer === "mosquito"} />
        <div className="map-legend">
          <span><i className="pin square school swatch" />{t("marker.school")}</span>
          <span><i className="pin health swatch" />{t("marker.health")}</span>
          <span><i className="pin square market swatch" />{t("marker.market")}</span>
          <span><i className="pin water swatch" />{t("marker.water")}</span>
          <span><i className="pin containers swatch" />{t("marker.containers")}</span>
          <span><i className="pin dried swatch" />{t("marker.dried")}</span>
          <span><i className="pin pump swatch" />{t("marker.pump")}</span>
        </div>
      </figure>

      <WeekBars summary={summary} zone={zone} />
      <PlacesList zone={zone} />
      <ReportList reports={reports} />
      <HowSure summary={summary} />
      <DengueDistrict summary={summary} zone={zone} />
      <ShareButtons zone={zone} />
      <div className="fixed-bottom">
        <Link className="btn" href={`/report?z=${zone.id}`} data-testid="report-here">
          {t("card.report")}
        </Link>
      </div>
      <Footer summary={summary} />
    </>
  );
}

function WhatToDo({ summary, zone }: { summary: Summary; zone: ZoneSummary }) {
  const { t, lang } = useT();
  const level = zone.alert.level;
  const strong = level === "high" || level === "medium";
  const peak = peakAhead(zone, summary.today);
  const before = peak ? addDays(peak, -3) : addDays(summary.today, 7);
  const steps: { title?: string; text: string }[] = [];
  if (strong) {
    steps.push({ title: before <= summary.today ? t("todo.now") : t("todo.before", { date: longDate(before, lang) }), text: t("todo.empty") });
    steps.push({ text: t("todo.repellent") });
    steps.push({ text: t("todo.fever") });
  } else {
    steps.push({ title: t("todo.weekly.t"), text: t("todo.weekly.x") });
  }
  if (zone.deepestCmToday >= 10) steps.push({ title: t("todo.walk.t"), text: t("todo.walk.x", { cm: Math.round(zone.deepestCmToday) }) });
  if (zone.deepestCmNext7 > zone.deepestCmToday + 5) steps.push({ title: t("todo.rain.t"), text: t("todo.rain.x", { cm: Math.round(zone.deepestCmNext7) }) });
  steps.push({ title: t("todo.report.t"), text: t("todo.report.x") });
  return (
    <>
      <h2 className="section-title">{t("zone.todo")}</h2>
      <ol className="steps" data-testid="todo-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <span>
              {s.title ? <strong>{s.title}</strong> : null}
              {s.text}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function ReportsCard({ summary, zone, reports }: { summary: Summary; zone: ZoneSummary; reports: ReportSummary[] }) {
  const { t } = useT();
  const since = addDays(summary.today, -10);
  const recent = reports.filter((r) => r.date >= since && r.date <= summary.today);
  const water = recent.filter((r) => r.type === "water");
  if (water.length === 0) return null;
  const missed = water.filter((r) => r.outcomeAlone === "missed").length;
  const dried = recent.some((r) => r.type === "dried");
  return (
    <section className="card" data-testid="reports-card">
      <h3>{t("zone.reports.title")}</h3>
      <p>{missed > 0 ? t("zone.reports.missed", { n: missed, m: water.length }) : t("zone.reports.same")}</p>
      {dried ? (
        <p>{t("zone.reports.dried.yes")}</p>
      ) : (
        <p>
          {t("zone.reports.dried.ask")}{" "}
          <Link href={`/report?z=${zone.id}&type=dried`}>{t("zone.reports.dried.link")}</Link>
        </p>
      )}
    </section>
  );
}

function WeekBars({ summary, zone }: { summary: Summary; zone: ZoneSummary }) {
  const { t } = useT();
  return (
    <>
      <h2 className="section-title">{t("zone.bars")}</h2>
      <div className="week-bars" role="img" aria-label={t("zone.bars.aria")} data-testid="week-bars">
        {summary.weeks.map((w, i) => (
          <div
            key={w.start}
            className={`bar${w.forecast ? " forecast" : ""}${w.current ? " current" : ""}`}
            style={{ height: `${Math.max(2, Math.round(zone.mosquitoByWeek[i] * 100))}%` }}
            title={`${t("bars.week", { w: w.week })}: ${zone.mosquitoByWeek[i]}`}
          />
        ))}
      </div>
      <div className="week-labels" aria-hidden="true">
        {summary.weeks.map((w) => (
          <span key={w.start}>{t("bars.week", { w: w.week })}</span>
        ))}
      </div>
      <div className="map-legend">
        <span><i className="swatch" style={{ background: "#e5277a" }} />{t("bars.past")}</span>
        <span><i className="swatch" style={{ background: "repeating-linear-gradient(45deg,#e5277a 0 3px,transparent 3px 6px)" }} />{t("bars.forecast")}</span>
      </div>
    </>
  );
}

const PLACE_LIMIT = 6;

function PlacesList({ zone }: { zone: ZoneSummary }) {
  const { t, lang } = useT();
  const places = [...zone.exposedPlaces].sort((a, b) => b.people - a.people);
  const shown = places.slice(0, PLACE_LIMIT);
  return (
    <>
      <h2 className="section-title">{t("zone.places")}</h2>
      {places.length === 0 ? (
        <p>{t("places.none")}</p>
      ) : (
        <ul className="list" data-testid="places-list">
          {shown.map((p) => (
            <li key={`${p.name}-${p.lat}`}>
              <strong>{p.name}</strong> · {formatNumber(p.people, lang)} {t("unit.person.many")}
              <div className="row-meta">
                {p.waterNearby ? <span className="chip water">{t("places.water")}</span> : null}
                {p.mosquitoesNearby ? <span className="chip high">{t("places.mosq")}</span> : null}
                <span className="small muted">{t("places.from", { date: shortDate(p.from, lang) })}</span>
                {p.pressUrl ? (
                  <a className="small" href={p.pressUrl} target="_blank" rel="noopener noreferrer">
                    {t("places.press")}
                  </a>
                ) : null}
              </div>
            </li>
          ))}
          {places.length > PLACE_LIMIT ? <li className="muted">{t("places.more", { n: places.length - PLACE_LIMIT })}</li> : null}
        </ul>
      )}
    </>
  );
}

const REPORT_LIMIT = 8;
const NOTE_LIMIT = 140;

function ReportList({ reports }: { reports: ReportSummary[] }) {
  const { t, lang } = useT();
  return (
    <>
      <h2 className="section-title">{t("zone.rlist")}</h2>
      {reports.length === 0 ? (
        <p>{t("rlist.none")}</p>
      ) : (
        <ul className="list" data-testid="reports-list">
          {reports.slice(0, REPORT_LIMIT).map((r) => (
            <li key={r.id} data-testid="report-item" data-status={r.status}>
              <strong>{t(`rtype.${r.type}` as Key)}</strong> · {shortDate(r.date, lang)}
              {r.type === "water" && r.depthCm !== null ? ` · ${r.approxDepth ? "~" : ""}${t("rlist.depth", { cm: r.depthCm })}` : ""}
              <div className="row-meta">
                <span className={`chip ${r.status === "confirmed" ? "ok" : r.status === "in_doubt" ? "doubt" : r.status === "expired" ? "none" : "warn"}`}>{t(`status.${r.status}` as Key)}</span>
                <span className="chip">{t(`origin.${r.origin}` as Key)}</span>
                {r.expiresInDays !== null && r.status === "not_verified" ? (
                  <span className="small muted">{t(r.expiresInDays === 1 ? "status.expires.one" : "status.expires.many", { n: r.expiresInDays })}</span>
                ) : null}
                {r.modelSaidCm !== null ? <span className="small muted">{t("rlist.model", { cm: formatNumber(r.modelSaidCm, lang, 1) })}</span> : null}
                {r.sourceUrl && /^https?:\/\//.test(r.sourceUrl) ? (
                  <a className="small" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {t("rlist.source")}
                  </a>
                ) : null}
                {r.photo ? (
                  <a className="small" href={`/data/photos/${r.photo}`} target="_blank" rel="noopener noreferrer">
                    {t("rlist.photo")}
                  </a>
                ) : null}
              </div>
              {r.note ? <p className="small" style={{ margin: ".25rem 0 0" }}>{r.note.length > NOTE_LIMIT ? `${r.note.slice(0, NOTE_LIMIT)}…` : r.note}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function HowSure({ summary }: { summary: Summary }) {
  const { t } = useT();
  const m = summary.measurement;
  return (
    <section className="card" data-testid="how-sure">
      <h3>{t("zone.sure")}</h3>
      <p>{t("zone.sure.text", { n: m.judged, a: m.hitsAlone, b: m.hitsWithReports })}</p>
    </section>
  );
}

function DengueDistrict({ summary, zone }: { summary: Summary; zone: ZoneSummary }) {
  const { t, lang } = useT();
  const d = summary.dengue?.districts.find((x) => x.name === zone.district);
  if (!d) return null;
  return (
    <section className="card" data-testid="dengue-district">
      <h3>{t("zone.dengue", { district: d.name })}</h3>
      <p>
        {t("dengue.cases", { n: formatNumber(d.cases2026, lang), prev: formatNumber(d.cases2025, lang) })} · {t("dengue.rate", { r: formatNumber(d.ratePer100k, lang, 1) })}
      </p>
      <p>{t("dengue.week", { n: d.casesWeek })}</p>
      <p className="small">{t("dengue.red")}</p>
      <p className="small muted">{t("dengue.source")}</p>
    </section>
  );
}

function ShareButtons({ zone }: { zone: ZoneSummary }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const [showLink, setShowLink] = useState(false);
  async function share(): Promise<void> {
    const url = `${window.location.origin}/zone?z=${zone.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Wavecudo", text: t("zone.share.text", { id: zone.id }), url });
        return;
      } catch {
        // the visitor closed the share sheet, or sharing failed: copy the link instead
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // the clipboard is blocked: show the link so it can be copied by hand
      setShowLink(true);
    }
  }
  return (
    <p style={{ marginTop: "1.5rem" }}>
      <button type="button" className="btn secondary" onClick={() => void share()} data-testid="share">
        <i className="ti ti-share" aria-hidden="true" /> {copied ? t("common.copied") : t("zone.share")}
      </button>
      {showLink ? (
        <input className="share-link" readOnly value={`${window.location.origin}/zone?z=${zone.id}`} onFocus={(e) => e.currentTarget.select()} aria-label={t("zone.share")} data-testid="share-link" />
      ) : null}
    </p>
  );
}
