"use client";
// "Priorities and route": the ranked list with reasons and actions, the team map, the detail of a zone, and the route builder.
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { Summary, ZoneSummary } from "@/model/types";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { MapLegend } from "../home/MapLegend";
import { brigadeLink, whatsappLink } from "../lib/brigade-link";
import { addDays, formatNumber, shortDate } from "../lib/format";
import type { TeamAccess } from "../lib/team-fetch";
import { useRoute } from "./use-route";

const TeamMap = dynamic(() => import("../maps/TeamMap").then((m) => m.TeamMap), { ssr: false });

const PAGE = 10;

export function Priorities({ summary, access }: { summary: Summary; access: TeamAccess }) {
  const { t, lang } = useT();
  const ranked = useMemo(() => [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank), [summary]);
  const route = useRoute(ranked.map((z) => z.id));
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<string | null>(null);
  const listed = ranked.slice(0, shown).map((z) => z.id);
  const detail = ranked.find((z) => z.id === selected) ?? null;

  return (
    <>
      <h2 className="section-title">{t("team.prio.title")}</h2>
      <p className="small muted">{t("how.rule")}</p>
      <figure className="figure">
        <div className="map-frame">
          <TeamMap summary={summary} listed={listed} route={route.zones} selectedId={selected} onSelect={setSelected} />
        </div>
        <figcaption>{t("team.map.caption", { n: summary.grid.zoneCount })}</figcaption>
        <div className="map-legend">
          <span><i className="swatch" style={{ background: "#e5277a" }} />{t("level.high")}</span>
          <span><i className="swatch" style={{ background: "#d9770f" }} />{t("level.medium")}</span>
        </div>
        <MapLegend water={false} mosquito={false} />
      </figure>

      <ol className="list" data-testid="priority-list">
        {ranked.slice(0, shown).map((z) => (
          <PriorityRow key={z.id} zone={z} selected={z.id === selected} inRoute={route.zones.includes(z.id)} onSelect={() => setSelected(z.id)} onToggle={() => route.toggle(z.id)} />
        ))}
      </ol>
      {shown < ranked.length ? (
        <button type="button" className="btn secondary" onClick={() => setShown((n) => n + PAGE)} data-testid="show-more">
          {t("team.prio.more")}
        </button>
      ) : null}

      {detail ? <ZoneDetail summary={summary} zone={detail} /> : null}

      <RouteBuilder summary={summary} route={route} access={access} />
    </>
  );
}

function PriorityRow({ zone, selected, inRoute, onSelect, onToggle }: { zone: ZoneSummary; selected: boolean; inRoute: boolean; onSelect: () => void; onToggle: () => void }) {
  const { t, lang } = useT();
  const water = zone.deepestCmToday >= 10;
  return (
    <li data-testid="priority-row" data-zone={zone.id} data-level={zone.alert.level} style={selected ? { background: "var(--paper-2)" } : undefined}>
      <div className="row-meta" style={{ justifyContent: "space-between" }}>
        <span>
          <strong className="mono">#{zone.priority.rank}</strong> · <button type="button" className="btn secondary" style={{ minHeight: 32, padding: ".1rem .5rem" }} onClick={onSelect}>{zone.id}</button>
          {zone.referencePlace ? ` ${zone.referencePlace}` : ""}
        </span>
        <label className="small">
          <input type="checkbox" checked={inRoute} onChange={onToggle} aria-label={t("team.prio.add", { id: zone.id })} data-testid={`route-check-${zone.id}`} /> {t("team.prio.route")}
        </label>
      </div>
      <div className="row-meta">
        <span className={`chip ${zone.alert.level}`}>{t(`level.${zone.alert.level}` as Key)}</span>
        {water ? <span className="chip water">{t("team.chip.water", { cm: Math.round(zone.deepestCmToday) })}</span> : null}
      </div>
      <ul style={{ margin: ".4rem 0", paddingLeft: "1.1rem" }}>
        {zone.priority.reasons.map((r, i) => (
          <li key={i} className="small">
            {r[lang]}
          </li>
        ))}
      </ul>
      <p style={{ margin: 0 }}>
        <strong>{zone.priority.action[lang]}</strong>
      </p>
    </li>
  );
}

function ZoneDetail({ summary, zone }: { summary: Summary; zone: ZoneSummary }) {
  const { t, lang } = useT();
  const weeks = summary.weeks;
  return (
    <section className="card" data-testid="zone-detail">
      <h3>{t("team.detail.title", { id: zone.id })}</h3>
      <p className="small muted">
        {zone.referencePlace ?? ""} {zone.district ? `· ${zone.district}` : ""} · {t("team.detail.score", { score: formatNumber(zone.priority.score, lang, 2) })}
      </p>
      <p>
        {t("team.detail.water", { cm: Math.round(zone.deepestCmToday), next: Math.round(zone.deepestCmNext7), days: zone.daysInARow })}
      </p>
      <p className="small">
        {t("team.detail.mosq")}:{" "}
        {weeks.map((w, i) => (
          <span key={w.start} className="mono">
            {t("bars.week", { w: w.week })}: {formatNumber(zone.mosquitoByWeek[i], lang, 2)}{" · "}
          </span>
        ))}
      </p>
      <p className="small">
        {t("team.detail.places")}: {zone.exposedPlaces.length === 0 ? t("team.detail.none") : zone.exposedPlaces.map((p) => `${p.name} (${formatNumber(p.people, lang)})`).join("; ")}
      </p>
      <p className="small">
        {t("team.detail.reports")}: {zone.reportIds.length === 0 ? t("team.detail.none") : summary.reports.filter((r) => r.zone === zone.id).map((r) => `${t(`rtype.${r.type}` as Key)} ${shortDate(r.date, lang)} (${t(`status.${r.status}` as Key)}${r.modelSaidCm !== null ? `, ${t("rlist.model", { cm: r.modelSaidCm })}` : ""})`).join("; ")}
      </p>
      <p className="small">
        {t("team.detail.pumps")}:{" "}
        {zone.pumps.length === 0 && t("team.detail.nonePumps")}
        {zone.pumps.length === 0
          ? t("team.detail.none")
          : zone.pumps.map((p) => `${p.name}: ${p.flowLps} L/s, ${p.assumed ? t("marker.pump.assumed") : t("marker.pump.measured")}${p.activeToday ? "" : ` (${t("team.detail.inactive")})`}`).join("; ")}
      </p>
    </section>
  );
}

function RouteBuilder({ summary, route, access }: { summary: Summary; route: ReturnType<typeof useRoute>; access: TeamAccess }) {
  const { t, lang } = useT();
  const [date, setDate] = useState(addDays(summary.today, 1));
  const [copied, setCopied] = useState(false);
  const code = access.state === "team" ? access.code : null;
  const link = code && route.zones.length > 0 ? brigadeLink(window.location.origin, { zones: route.zones, date, brigade: route.brigade, code }) : null;

  async function copy(): Promise<void> {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // the clipboard is blocked: the link is already on screen to copy by hand
      setCopied(false);
    }
  }

  return (
    <>
      <h2 className="section-title">{t("team.route.title")}</h2>
      <div className="card" data-testid="route-builder">
        {route.zones.length === 0 ? (
          <p>{t("team.route.empty")}</p>
        ) : (
          <ol data-testid="route-list">
            {route.zones.map((id) => (
              <li key={id} data-testid="route-item">
                <strong className="mono">{id}</strong>
                <span className="row-meta" style={{ display: "inline-flex", marginLeft: ".5rem" }}>
                  <button type="button" className="btn secondary" style={{ minHeight: 32 }} onClick={() => route.move(id, -1)} aria-label={t("team.route.up")}>↑</button>
                  <button type="button" className="btn secondary" style={{ minHeight: 32 }} onClick={() => route.move(id, 1)} aria-label={t("team.route.down")}>↓</button>
                  <button type="button" className="btn secondary" style={{ minHeight: 32 }} onClick={() => route.remove(id)} aria-label={t("team.route.remove")}>✕</button>
                </span>
              </li>
            ))}
          </ol>
        )}
        <label className="field">
          <span>{t("team.route.date")}</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="route-date" />
        </label>
        <label className="field">
          <span>{t("team.route.brigade")}</span>
          <input type="text" value={route.brigade} maxLength={60} onChange={(e) => route.setBrigade(e.target.value)} data-testid="route-brigade" />
        </label>
        {access.state !== "team" ? <p className="small muted">{t("team.route.needkey")}</p> : null}
        {link ? (
          <div data-testid="route-link-box">
            <p className="small mono" style={{ wordBreak: "break-all" }} data-testid="route-link">
              {link}
            </p>
            <div className="date-choices">
              <button type="button" className="btn secondary" onClick={() => void copy()} data-testid="copy-link">
                {copied ? t("team.route.copied") : t("team.route.copy")}
              </button>
              <a className="btn" href={link} data-testid="open-link">
                {t("team.route.open")}
              </a>
              <a className="btn secondary" href={whatsappLink(t("team.route.wa", { date, zones: route.zones.join(", "), link }))} target="_blank" rel="noopener noreferrer" data-testid="whatsapp-link">
                {t("team.route.whatsapp")}
              </a>
            </div>
            <p className="small">{t("team.route.warn")}</p>
          </div>
        ) : null}
      </div>
      {route.zones.length > 0 ? (
        <div className="fixed-bottom" data-testid="route-bar">
          <span className="mono small">{t("team.route.bar", { n: route.zones.length, zones: route.zones.join(" → ") })}</span>
        </div>
      ) : null}
      <span className="sr-only">{lang}</span>
    </>
  );
}
