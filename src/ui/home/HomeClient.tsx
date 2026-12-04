"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Summary } from "@/model/types";
import { useAreas, useSummary } from "../data/use-summary";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { dateWithYear, longDate, shortDate, weekRange } from "../lib/format";
import { cityLevel, countByLevel, zoneById } from "../lib/levels";
import { lastZone } from "../lib/storage";
import { Footer } from "../shell/Footer";
import { StatusLine } from "../shell/StatusLine";
import { SummaryGate } from "../shell/SummaryGate";
import { AddressSearch } from "./AddressSearch";
import { AreaLine, BlockRequestCard, candidateAt, openArea, useOutlines, type Candidate } from "./AreaControls";
import { MapLegend } from "./MapLegend";
import { PosterBand } from "./PosterBand";
import { TwoWavesChart } from "./TwoWavesChart";
import { WeekPlayer, stepOf } from "./WeekPlayer";
import { ZoneCard } from "./ZoneCard";

const HomeMap = dynamic(() => import("../maps/HomeMap").then((m) => m.HomeMap), { ssr: false });

const ROLES: { id: "resident" | "brigade" | "team" | "agents" | "map3d" | "how"; href: string }[] = [
  { id: "resident", href: "/report" },
  { id: "brigade", href: "/brigade" },
  { id: "team", href: "/team" },
  { id: "agents", href: "/agents" },
  { id: "map3d", href: "/map3d" },
  { id: "how", href: "/how-it-works" },
];

function zonesText(n: number, t: ReturnType<typeof useT>["t"]): string {
  return `${n} ${t(n === 1 ? "unit.zone.one" : "unit.zone.many")}`;
}

export function HomeClient() {
  const state = useSummary();
  return (
    <SummaryGate state={state} reload={state.reload}>
      {(summary) => <Home summary={summary} />}
    </SummaryGate>
  );
}

function Home({ summary }: { summary: Summary }) {
  const { t, lang } = useT();
  const level = cityLevel(summary);
  const counts = countByLevel(summary);
  const forecast = summary.forecast;

  // sentence: how many zones, and when the mosquitoes born from the storm water peak
  const first =
    counts.high > 0 && counts.medium > 0
      ? t("home.s.both", {
          high: zonesText(counts.high, t),
          medium: counts.medium === 1 ? t("unit.more.one") : t("unit.more.many", { n: counts.medium }),
        })
      : counts.high > 0
        ? t("home.s.high", { high: zonesText(counts.high, t) })
        : counts.medium > 0
          ? t("home.s.medium", { medium: zonesText(counts.medium, t) })
          : t("home.s.none");
  const second = forecast.mosquitoPeak
    ? t("home.s.peak", { date: longDate(forecast.mosquitoPeak, lang), later: forecast.peakAtEndOfForecast ? t("home.s.later") : "" })
    : "";
  const sentence = `${first} ${second}`.trim();

  const storm = summary.rain.storm;
  const [stepIndex, setStepIndex] = useState(summary.weeks.length);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; tick: number } | null>(null);
  const [outside, setOutside] = useState<"none" | "mosaic" | "help">("none");
  const { areas, reload: reloadAreas } = useAreas();
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [zoomOut, setZoomOut] = useState(0);
  const outlines = useOutlines(summary, areas, candidate);

  const another = useCallback(() => {
    setZoomOut((n) => n + 1);
    setOutside("help");
  }, []);

  // "+ see another part" on the 3D page leads here with ?another=1
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("another")) another();
  }, [another]);

  const tapOutside = useCallback(
    (lat: number, lon: number) => {
      const found = candidateAt(lat, lon, areas);
      if (found.id === null) {
        setCandidate(null);
        setOutside("mosaic");
        return;
      }
      setOutside("none");
      setCandidate(found as Candidate);
    },
    [areas],
  );

  const choose = useCallback((id: string) => {
    setSelected(id);
    setOutside("none");
    setFocus((f) => ({ id, tick: (f?.tick ?? 0) + 1 }));
  }, []);

  // the zone last opened in My zone (or last reported) opens its card on arrival
  useEffect(() => {
    const remembered = lastZone();
    if (remembered && zoneById(summary, remembered)) {
      setSelected(remembered);
      setFocus({ id: remembered, tick: 1 });
    }
  }, [summary]);

  const zone = zoneById(summary, selected);
  const step = stepOf(stepIndex, summary);
  const week = typeof step === "number" ? summary.weeks[step] : null;

  return (
    <>
      <PosterBand
        level={level}
        topLeft="Piura · Castilla · Veintiséis de Octubre"
        topRight={dateWithYear(summary.today, lang)}
        kicker={t("home.kicker")}
        peakDate={forecast.mosquitoPeak}
        sentence={sentence}
      />
      <StatusLine summary={summary} />

      <h2 className="section-title">{t("home.waves")}</h2>
      <div className="waves" data-testid="three-columns">
        <div className="wave-col water">
          <span className="label">{t("home.col.water")}</span>
          <span className="value">{storm ? `${storm.mm} mm` : "–"}</span>
          <span className="sub">{storm ? t("home.col.water.sub", { range: weekRange(storm.from, storm.to, lang), mm: storm.mm }) : t("home.col.water.none")}</span>
        </div>
        <div className="wave-col mosq">
          <span className="label">{t("home.col.mosq")}</span>
          <span className="value">{forecast.mosquitoPeak ? shortDate(forecast.mosquitoPeak, lang) : "–"}</span>
          <span className="sub">{forecast.mosquitoPeak ? t("home.col.mosq.sub") : t("home.col.mosq.none")}</span>
        </div>
        <div className="wave-col cases">
          <span className="label">{t("home.col.cases")}</span>
          <span className="value">{forecast.casesStart ? shortDate(forecast.casesStart, lang) : "–"}</span>
          <span className="sub">
            {forecast.casesStart && forecast.casesStartWeek && forecast.daysToCases !== null
              ? t("home.col.cases.sub", { week: forecast.casesStartWeek.week, days: forecast.daysToCases })
              : t("home.col.cases.none")}
          </span>
        </div>
      </div>
      <TwoWavesChart summary={summary} />

      <h2 className="section-title">{t("home.find")}</h2>
      <AddressSearch summary={summary} onPick={choose} />
      <AreaLine summary={summary} areas={areas} />
      <button type="button" className="btn secondary" onClick={another} data-testid="another-part">
        {t("area.another")}
      </button>
      <WeekPlayer summary={summary} index={stepIndex} onChange={setStepIndex} />
      <figure className="figure">
        <div className="map-frame">
          <HomeMap
            summary={summary}
            step={step}
            selectedId={selected}
            focus={focus}
            onSelect={(id) => {
              // a tap on the map selects the zone where it is; only a search or the GPS moves the map
              setSelected(id);
              setOutside("none");
              setCandidate(null);
            }}
            onOutside={tapOutside}
            outlines={outlines}
            onBlockTap={openArea}
            zoomOut={zoomOut}
          />
        </div>
        <figcaption data-testid="figure-caption">
          {week ? t("fig.week", { n: summary.grid.zoneCount, w: week.week }) : t("fig.alert", { n: summary.grid.zoneCount })}
        </figcaption>
        <MapLegend />
        {outside !== "none" ? (
          <p className="notice" role="status" data-testid="outside-note">
            {t(outside === "help" ? "area.another.help" : "area.outside.mosaic")}
          </p>
        ) : null}
        {candidate ? (
          <BlockRequestCard
            candidate={candidate}
            areas={areas}
            onRequested={(c) => {
              setCandidate(c);
              reloadAreas();
            }}
            onClose={() => setCandidate(null)}
          />
        ) : null}
        {zone ? <ZoneCard summary={summary} zone={zone} onClose={() => setSelected(null)} /> : null}
      </figure>

      <h2 className="section-title">{t("home.todo")}</h2>
      <ol className="steps">
        {(["home.todo.1", "home.todo.2", "home.todo.3"] as Key[]).map((k) => (
          <li key={k}>
            <span>{t(k)}</span>
          </li>
        ))}
      </ol>

      <h2 className="section-title">{t("home.roles")}</h2>
      <div className="roles">
        {ROLES.map((r) => (
          <article className="card" key={r.id}>
            <h3>{t(`role.${r.id}.t` as Key)}</h3>
            <p>{t(`role.${r.id}.x` as Key)}</p>
            <Link className="btn" href={r.href}>
              {t(`role.${r.id}.a` as Key)}
            </Link>
          </article>
        ))}
      </div>
      <Footer summary={summary} />
    </>
  );
}