"use client";
// The brigade page: a route of zones as numbered stops, a form at each stop, and reports sent with the brigade code.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ContainerKind, Summary, ZoneSummary } from "@/model/types";
import { useSummary } from "../data/use-summary";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { directionsLink, parseRoute } from "../lib/brigade-link";
import { CONTAINER_ORDER, buildBrigadeReports, insideZone, totalContainers, type Fix, type StopAnswers } from "../lib/brigade-reports";
import { addDays, shortDate } from "../lib/format";
import { zoneById } from "../lib/levels";
import { enqueue, sendReport } from "../report/report-queue";
import { SummaryGate } from "../shell/SummaryGate";

interface Props {
  search: Record<string, string>;
}

interface Progress {
  done: string[];
  sent: number;
  containers: number;
  actions: { removed: number; fumigated: number; warned: number };
}

const EMPTY: Progress = { done: [], sent: 0, containers: 0, actions: { removed: 0, fumigated: 0, warned: 0 } };
const DEPTHS = [
  { cm: 0, label: "common.none" as Key },
  { cm: 5, label: "depth.puddle" as Key },
  { cm: 12, label: "depth.ankle" as Key },
  { cm: 30, label: "depth.calf" as Key },
  { cm: 50, label: "depth.knee" as Key },
  { cm: 100, label: "depth.waist" as Key },
];

export function BrigadeClient({ search }: Props) {
  const state = useSummary();
  return (
    <SummaryGate state={state} reload={state.reload}>
      {(summary) => <Brigade summary={summary} search={search} />}
    </SummaryGate>
  );
}

function Brigade({ summary, search }: { summary: Summary; search: Record<string, string> }) {
  const { t, lang } = useT();
  const route = useMemo(() => parseRoute(new URLSearchParams(search)), [search]);
  const known = route.zones.filter((id) => zoneById(summary, id));
  const unknown = route.zones.filter((id) => !zoneById(summary, id));
  const routeDate = route.date ?? summary.today;
  const storeKey = `wavecudo.brigade.${known.join("-")}.${routeDate}`;

  const [progress, setProgress] = useState<Progress>(EMPTY);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      setProgress(raw ? (JSON.parse(raw) as Progress) : EMPTY);
    } catch {
      setProgress(EMPTY);
    }
  }, [storeKey]);

  function save(next: Progress): void {
    setProgress(next);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {
      // the progress is then not remembered
    }
  }

  // an empty route offers a sample route of today's three highest-priority zones
  if (known.length === 0) {
    const top = [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank).slice(0, 3).map((z) => z.id);
    return (
      <>
        <h1>{t("brig.title")}</h1>
        <div className="card" data-testid="sample-route">
          <h3>{t("brig.empty.title")}</h3>
          <p>{t("brig.empty.text")}</p>
          <Link className="btn" href={`/brigade?route=${top.join(",")}&date=${summary.today}&brigade=&c=`} data-testid="open-sample">
            {t("brig.empty.button", { zones: top.join(", ") })}
          </Link>
        </div>
        {unknown.length > 0 ? <p className="small muted">{t("brig.unknown", { zones: unknown.join(", ") })}</p> : null}
      </>
    );
  }

  const finished = progress.done.length >= known.length;
  if (open !== null) {
    const zone = zoneById(summary, known[open])!;
    return (
      <Stop
        key={zone.id}
        summary={summary}
        zone={zone}
        index={open}
        total={known.length}
        brigade={route.brigade}
        code={route.code}
        routeDate={routeDate}
        onBack={() => setOpen(null)}
        onDone={(sent, containers, actions) => {
          const done = progress.done.includes(zone.id) ? progress.done : [...progress.done, zone.id];
          save({
            done,
            sent: progress.sent + sent,
            containers: progress.containers + containers,
            actions: {
              removed: progress.actions.removed + (actions.removed ? 1 : 0),
              fumigated: progress.actions.fumigated + (actions.fumigated ? 1 : 0),
              warned: progress.actions.warned + (actions.warned ? 1 : 0),
            },
          });
          setOpen(open + 1 < known.length ? open + 1 : null);
        }}
      />
    );
  }

  return (
    <>
      <h1>{t("brig.title")}</h1>
      <p className="muted">
        {route.brigade ? `${route.brigade} · ` : ""}
        {t("brig.route", { date: shortDate(routeDate, lang) })}
      </p>
      {routeDate !== summary.today ? (
        <p className="notice" role="status" data-testid="date-warning">
          {t("brig.date.warn", { date: shortDate(routeDate, lang), today: shortDate(summary.today, lang) })}
        </p>
      ) : null}
      {unknown.length > 0 ? <p className="small muted">{t("brig.unknown", { zones: unknown.join(", ") })}</p> : null}
      <p className="mono small" data-testid="progress">
        {t("brig.progress", { done: progress.done.length, n: known.length })}
      </p>
      <ol className="list" data-testid="stops">
        {known.map((id, i) => {
          const zone = zoneById(summary, id)!;
          const isDone = progress.done.includes(id);
          return (
            <li key={id} data-testid="stop" data-zone={id} data-done={isDone ? "yes" : "no"}>
              <strong className="mono">
                {i + 1}. {id}
              </strong>{" "}
              {zone.referencePlace ?? ""} <span className={`chip ${zone.alert.level}`}>{t(`level.${zone.alert.level}` as Key)}</span> {isDone ? <span className="chip ok">✅ {t("brig.done")}</span> : null}
              <p className="small" style={{ margin: ".25rem 0" }}>
                {zone.priority.action[lang]}
              </p>
              <div className="date-choices">
                <button type="button" className="btn" onClick={() => setOpen(i)} data-testid={`open-stop-${id}`}>
                  {isDone ? t("brig.open.again") : t("brig.open")}
                </button>
                <a className="btn secondary" href={directionsLink(zone.center.lat, zone.center.lon)} target="_blank" rel="noopener noreferrer">
                  {t("brig.directions")}
                </a>
              </div>
            </li>
          );
        })}
      </ol>
      {finished ? (
        <section className="done-box" data-testid="day-summary">
          <h2>✅ {t("brig.end.title")}</h2>
          <p>{t("brig.end.stops", { n: progress.done.length })}</p>
          <p>{t("brig.end.reports", { n: progress.sent })}</p>
          <p>{t("brig.end.containers", { n: progress.containers })}</p>
          <p>{t("brig.end.actions", { removed: progress.actions.removed, fumigated: progress.actions.fumigated, warned: progress.actions.warned })}</p>
        </section>
      ) : null}
      <span className="sr-only">{addDays(routeDate, 0)}</span>
    </>
  );
}

function Stop({
  summary,
  zone,
  index,
  total,
  brigade,
  code,
  routeDate,
  onBack,
  onDone,
}: {
  summary: Summary;
  zone: ZoneSummary;
  index: number;
  total: number;
  brigade: string;
  code: string;
  routeDate: string;
  onBack: () => void;
  onDone: (sent: number, containers: number, actions: StopAnswers["actions"]) => void;
}) {
  const { t, lang } = useT();
  const [answers, setAnswers] = useState<StopAnswers>({ depthCm: null, counters: { bucket: 0, tire: 0, tank: 0, other: 0 }, actions: { removed: false, fumigated: false, warned: false } });
  const [fix, setFix] = useState<Fix | null | "failed">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the GPS is tried on its own when the stop opens
  useEffect(() => {
    if (!navigator.geolocation) {
      setFix("failed");
      return;
    }
    const id = navigator.geolocation.getCurrentPosition(
      (pos) => setFix({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      () => setFix("failed"),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
    return () => void id;
  }, []);

  const goodFix = fix && fix !== "failed" ? fix : null;
  const inside = insideZone(zone, goodFix);
  const places = [...zone.exposedPlaces].sort((a, b) => b.people - a.people).slice(0, 2);
  const toVerify = summary.reports.filter((r) => r.zone === zone.id && (r.status === "not_verified" || r.status === "in_doubt")).slice(0, 2);
  const recentFrom = addDays(summary.today, -3);
  const hasPuddleReport = summary.reports.some((r) => r.zone === zone.id && r.type === "water" && r.date >= recentFrom);

  async function send(): Promise<void> {
    setBusy(true);
    setError(null);
    const payloads = buildBrigadeReports({
      zone,
      answers,
      fix: goodFix,
      today: summary.today,
      routeDate,
      brigade,
      code,
      hasPuddleReport,
      actionWords: { removed: t("brig.act.removed.note"), fumigated: t("brig.act.fumigated.note"), warned: t("brig.act.warned.note") },
      zoneCenterNote: t("brig.note.center"),
    });
    let sent = 0;
    for (const payload of payloads) {
      const result = await sendReport(payload);
      if (result.kind === "rejected") {
        setError(t("err.send", { message: result.message }));
        setBusy(false);
        return;
      }
      if (result.kind === "retry" && !enqueue(payload)) {
        setError(t("queue.storage"));
        setBusy(false);
        return;
      }
      sent++;
    }
    setBusy(false);
    onDone(sent, totalContainers(answers.counters), answers.actions);
  }

  return (
    <section data-testid="stop-screen" data-zone={zone.id}>
      <button type="button" className="btn secondary" onClick={onBack} data-testid="stop-back">
        ← {t("common.back")}
      </button>
      <h1>{t("brig.stop", { i: index + 1, n: total, id: zone.id })}</h1>
      <p className="muted">{zone.referencePlace ?? ""}</p>
      <a className="btn secondary" href={directionsLink(zone.center.lat, zone.center.lon)} target="_blank" rel="noopener noreferrer">
        {t("brig.directions")}
      </a>

      <div className="card" data-testid="here">
        <h3>{t("brig.here")}</h3>
        <p>{zone.priority.action[lang]}</p>
        <p className="small">{t("brig.here.water", { cm: Math.round(zone.deepestCmToday) })}</p>
        {places.length > 0 ? <p className="small">{t("brig.here.places", { places: places.map((p) => p.name).join("; ") })}</p> : null}
        {toVerify.length > 0 ? (
          <ul className="small">
            {toVerify.map((r) => (
              <li key={r.id}>
                {t("brig.here.verify", { type: t(`rtype.${r.type}` as Key), date: shortDate(r.date, lang) })}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p className="small" data-testid="gps-status" role="status">
        {fix === null ? t("brig.gps.waiting") : fix === "failed" ? t("brig.gps.failed") : inside ? t("brig.gps.inside") : t("brig.gps.outside")}
      </p>

      <h2 className="section-title">{t("brig.q.water")}</h2>
      <div className="depth-scale" role="group" aria-label={t("brig.q.water")}>
        {DEPTHS.map((d) => (
          <button key={d.cm} type="button" aria-pressed={answers.depthCm === d.cm} data-testid={`brig-depth-${d.cm}`} onClick={() => setAnswers({ ...answers, depthCm: d.cm })}>
            <strong>{t(d.label)}</strong>
            {d.cm > 0 ? <span className="cm">{t("depth.cm", { n: d.cm })}</span> : null}
          </button>
        ))}
      </div>

      <h2 className="section-title">{t("brig.q.containers")}</h2>
      <div className="list">
        {CONTAINER_ORDER.map((k: ContainerKind) => (
          <div key={k} className="row-meta" style={{ justifyContent: "space-between" }}>
            <span>{t(`cont.${k}` as Key)}</span>
            <span>
              <button type="button" className="btn secondary round" aria-label={`${t(`cont.${k}` as Key)} −`} onClick={() => setAnswers({ ...answers, counters: { ...answers.counters, [k]: Math.max(0, answers.counters[k] - 1) } })}>
                −
              </button>
              <strong className="mono" style={{ margin: "0 .75rem" }} data-testid={`count-${k}`}>
                {answers.counters[k]}
              </strong>
              <button type="button" className="btn secondary round" aria-label={`${t(`cont.${k}` as Key)} +`} onClick={() => setAnswers({ ...answers, counters: { ...answers.counters, [k]: answers.counters[k] + 1 } })} data-testid={`plus-${k}`}>
                +
              </button>
            </span>
          </div>
        ))}
      </div>

      <h2 className="section-title">{t("brig.q.done")}</h2>
      {(["removed", "fumigated", "warned"] as const).map((a) => (
        <label key={a} className="field" style={{ display: "flex", gap: ".5rem", alignItems: "center" }}>
          <input type="checkbox" checked={answers.actions[a]} onChange={(e) => setAnswers({ ...answers, actions: { ...answers.actions, [a]: e.target.checked } })} data-testid={`act-${a}`} />
          <span>{t(`brig.act.${a}` as Key)}</span>
        </label>
      ))}

      {error ? (
        <p className="error-text" role="alert" data-testid="send-error">
          {error}
        </p>
      ) : null}
      <div className="fixed-bottom">
        <button type="button" className="btn" disabled={busy || answers.depthCm === null} onClick={() => void send()} data-testid="brig-send">
          {busy ? t("common.sending") : t("brig.send")}
        </button>
      </div>
    </section>
  );
}
