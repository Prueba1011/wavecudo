"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Summary } from "@/model/types";
import { insidePiura } from "@/model/geo";
import { useSummary } from "../data/use-summary";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { daysBetween } from "../lib/format";
import { zoneAt, zoneById } from "../lib/levels";
import { hand as storedHand, rememberZone, type Hand } from "../lib/storage";
import type { MapCommand } from "../maps/ReportMap";
import { SummaryGate } from "../shell/SummaryGate";
import { HAND_EVENT } from "./ReportBar";
import { ChooseStep, ContainersStep, DepthStep, PhotoStep, WhenStep, dateOf, type Kind, type Mark, type PhotoValue, type WhenChoice } from "./steps";
import { enqueue, sendReport, type ReportPayload } from "./report-queue";

// the map's space is kept while its code loads, so the step never shows an empty frame
const ReportMap = dynamic(() => import("../maps/ReportMap").then((m) => m.ReportMap), { ssr: false, loading: () => <div className="map tall" /> });

const STEPS: Record<Kind, string[]> = {
  water: ["choose", "photo", "depth", "map", "when"],
  containers: ["choose", "photo", "containers", "map", "when"],
  dried: ["choose", "map", "when"],
};

const WIRE: Record<Kind, ReportPayload["type"]> = { water: "charco", containers: "recipientes", dried: "seco" };

export function ReportFlow({ zoneId, initialType }: { zoneId: string | null; initialType: Kind | null }) {
  const state = useSummary();
  return (
    <SummaryGate state={state} reload={state.reload}>
      {(summary) => <Flow summary={summary} zoneId={zoneId} initialType={initialType} />}
    </SummaryGate>
  );
}

interface Done {
  kind: Kind;
  zone: string | null;
  queued: boolean;
  date: string;
}

function Flow({ summary, zoneId, initialType }: { summary: Summary; zoneId: string | null; initialType: Kind | null }) {
  const { t } = useT();
  const zone = zoneById(summary, zoneId);

  const [hand, setHand] = useState<Hand>("right");
  useEffect(() => {
    setHand(storedHand());
    const update = (): void => setHand(storedHand());
    window.addEventListener(HAND_EVENT, update);
    return () => window.removeEventListener(HAND_EVENT, update);
  }, []);

  const [kind, setKind] = useState<Kind | null>(initialType);
  const [stepIndex, setStepIndex] = useState(initialType ? 1 : 0);
  const [photo, setPhoto] = useState<PhotoValue | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [marked, setMarked] = useState<string | null>(null);
  const [depth, setDepth] = useState<number | null>(null);
  const [point, setPoint] = useState<{ lat: number; lon: number; origin: "gps" | "map"; precision?: number } | null>(null);
  const [command, setCommand] = useState<MapCommand>(null);
  const [mapMessage, setMapMessage] = useState<string | null>(null);
  const [choice, setChoice] = useState<WhenChoice>("today");
  const [other, setOther] = useState("");
  const [newsOpen, setNewsOpen] = useState(false);
  const [sourceUrl, setSourceUrl] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const steps = kind ? STEPS[kind] : STEPS.water;
  const step = kind ? steps[Math.min(stepIndex, steps.length - 1)] : "choose";

  function reset(): void {
    setKind(null);
    setStepIndex(0);
    setPhoto(null);
    setMarks([]);
    setMarked(null);
    setDepth(null);
    setPoint(null);
    setChoice("today");
    setOther("");
    setNewsOpen(false);
    setSourceUrl("");
    setNote("");
    setError(null);
    setDone(null);
  }

  function choose(k: Kind): void {
    setKind(k);
    setStepIndex(1);
  }

  // ---- map
  function setMapPoint(lat: number, lon: number, origin: "gps" | "map", precision?: number): void {
    if (!insidePiura(lat, lon)) {
      setMapMessage(t("rmap.outsidePiura"));
      return;
    }
    setMapMessage(null);
    setPoint({ lat, lon, origin, precision });
  }

  function useGps(): void {
    setMapMessage(null);
    if (!navigator.geolocation) {
      setMapMessage(t("rmap.gpsFail"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapPoint(pos.coords.latitude, pos.coords.longitude, "gps", pos.coords.accuracy);
        setCommand((c) => ({ kind: "point", tick: (c?.tick ?? 0) + 1 }));
      },
      () => setMapMessage(t("rmap.gpsFail")),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  const pointZone = point ? zoneAt(summary, point.lat, point.lon) : null;

  // ---- what can go next
  function canNext(): boolean {
    switch (step) {
      case "photo":
        return kind === "water" || photo !== null;
      case "depth":
        return depth !== null;
      case "containers":
        return marks.length > 0;
      case "map":
        return point !== null;
      case "when":
        return choice !== "other" || (other !== "" && other <= summary.today);
      default:
        return true;
    }
  }

  async function submit(): Promise<void> {
    if (!kind || !point) {
      setError(t("err.point"));
      return;
    }
    const date = dateOf(choice, summary.today, other);
    if (date > summary.today || date === "") {
      setError(t("err.date"));
      return;
    }
    setBusy(true);
    setError(null);
    const url = sourceUrl.trim();
    const payload: ReportPayload = {
      type: WIRE[kind],
      lat: point.lat,
      lon: point.lon,
      date,
      origin: url ? "noticia" : point.origin,
      note: note.trim() || undefined,
      precision: point.precision !== undefined ? Math.round(point.precision) : undefined,
      source_url: url || undefined,
    };
    if (kind === "water") {
      payload.depth_cm = depth ?? 30;
      if (photo && photo.source !== "yard") payload.photo = photo.url;
    }
    if (kind === "containers") {
      payload.containers = marks.map((m) => m.kind);
      // the picture carries the tap marks; the sample yard is a drawing and stays on the phone
      if (photo && photo.source !== "yard" && marked) payload.photo = marked;
    }
    const result = await sendReport(payload);
    setBusy(false);
    if (result.kind === "rejected") {
      setError(t("err.send", { message: result.message }));
      return;
    }
    let queued = false;
    if (result.kind === "retry") {
      if (!enqueue(payload)) {
        setError(t("queue.storage"));
        return;
      }
      queued = true;
    }
    const zoneHit = zoneAt(summary, point.lat, point.lon);
    if (zoneHit) rememberZone(zoneHit.id);
    setDone({ kind, zone: zoneHit?.id ?? null, queued, date });
  }

  // ---- the done screen
  if (done) {
    const age = Math.max(0, daysBetween(done.date, summary.today));
    const expires = done.kind === "water" ? 4 - age : done.kind === "containers" ? 8 - age : null;
    return (
      <section className="done-box" data-testid="done" role="status">
        <h2>✅ {t("done.title")}</h2>
        {done.queued ? <p data-testid="done-queued">⏳ {t("done.queued")}</p> : null}
        <p>{done.zone ? t("done.what", { type: t(`rtype.${done.kind}` as Key), id: done.zone }) : t("done.what.outside", { type: t(`rtype.${done.kind}` as Key) })}</p>
        <p>{t(`done.changes.${done.kind}` as Key)}</p>
        <p>
          <span className="chip warn">{t("done.status", { status: t("status.not_verified") })}</span>
        </p>
        {expires !== null && expires > 0 ? <p>{t("done.expires", { n: expires })}</p> : null}
        <p>{t("done.map")}</p>
        <div className="date-choices">
          {done.zone ? (
            <Link className="btn" href={`/zone?z=${done.zone}`} data-testid="see-zone">
              {t("done.see", { id: done.zone })}
            </Link>
          ) : (
            <Link className="btn" href="/">
              {t("done.seeMap")}
            </Link>
          )}
          <button type="button" className="btn secondary" onClick={reset} data-testid="new-report">
            {t("done.new")}
          </button>
        </div>
      </section>
    );
  }

  const last = stepIndex >= steps.length - 1;
  return (
    <div>
      {step === "choose" ? <ChooseStep hand={hand} onChoose={choose} /> : null}
      {step === "photo" && kind && kind !== "dried" ? <PhotoStep kind={kind} photo={photo} onPhoto={setPhoto} /> : null}
      {step === "depth" ? <DepthStep depth={depth} onDepth={setDepth} /> : null}
      {step === "containers" && photo ? <ContainersStep photoUrl={photo.url} marks={marks} onMarks={setMarks} onExport={setMarked} /> : null}
      {step === "map" ? (
        <section>
          <h1>📍 {t("rmap.title")}</h1>
          <p>{t("rmap.help")}</p>
          <div className="date-choices" style={{ marginBottom: ".5rem" }}>
            <button type="button" className="btn secondary" onClick={useGps} data-testid="my-gps">
              📍 {t("rmap.gps")}
            </button>
            <button type="button" className="btn secondary" onClick={() => setCommand((c) => ({ kind: "city", tick: (c?.tick ?? 0) + 1 }))} data-testid="whole-city">
              🗺️ {t("rmap.city")}
            </button>
            {zone ? (
              <button type="button" className="btn secondary" onClick={() => setCommand((c) => ({ kind: "zone", tick: (c?.tick ?? 0) + 1 }))} data-testid="zoom-zone">
                🎯 {t("rmap.zone", { id: zone.id })}
              </button>
            ) : null}
          </div>
          <div className="map-frame">
            <ReportMap summary={summary} point={point} zoneId={zone?.id ?? null} command={command} onPoint={(lat, lon) => setMapPoint(lat, lon, "map")} />
          </div>
          {mapMessage ? <p className="error-text" role="alert" data-testid="map-message">{mapMessage}</p> : null}
          <p data-testid="point-info">{!point ? t("rmap.none") : pointZone ? t("rmap.in", { id: pointZone.id }) : t("rmap.outside")}</p>
        </section>
      ) : null}
      {step === "when" ? (
        <WhenStep
          today={summary.today}
          choice={choice}
          other={other}
          newsOpen={newsOpen}
          sourceUrl={sourceUrl}
          note={note}
          onChoice={setChoice}
          onOther={setOther}
          onNews={setNewsOpen}
          onUrl={setSourceUrl}
          onNote={setNote}
        />
      ) : null}

      {error ? (
        <p className="error-text" role="alert" data-testid="send-error">
          {error}
        </p>
      ) : null}

      {step !== "choose" ? (
        <div className="fixed-bottom">
          <button type="button" className="btn secondary" onClick={() => setStepIndex((i) => Math.max(0, i - 1))} data-testid="back">
            ← {t("common.back")}
          </button>
          {last ? (
            <button type="button" className="btn" disabled={!canNext() || busy} onClick={() => void submit()} data-testid="send">
              {busy ? t("common.sending") : t("common.send")}
            </button>
          ) : (
            <button type="button" className="btn" disabled={!canNext()} onClick={() => setStepIndex((i) => i + 1)} data-testid="next">
              {t("common.next")} →
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
