"use client";
// Other parts of the city on Home (BRIEF.md section 8): the area line (or a selector when two or more blocks are modeled),
// "Another part of the city", and the card that asks the server for the block where the visitor tapped.
import Link from "next/link";
import { useMemo, useState } from "react";
import { blockAt, blockBounds, blockOffsets } from "@/model/blocks";
import type { Summary } from "@/model/types";
import type { AreaInfo } from "../data/use-summary";
import { useT } from "../i18n/provider";
import { rememberArea } from "../lib/storage";
import type { OutlinedBlock } from "../maps/leaflet-map";

export interface Candidate {
  id: string;
  phase: "idle" | "sending" | "requested" | "failed" | "known";
  message?: string;
}

export function openArea(id: string): void {
  rememberArea(id);
  window.location.assign(`/?area=${encodeURIComponent(id)}`);
}

/** The area line: the block's name, or a selector of the modeled blocks. */
export function AreaLine({ summary, areas }: { summary: Summary; areas: AreaInfo[] }) {
  const { t, lang } = useT();
  const modeled = areas.filter((a) => a.hasSummary);
  return (
    <div className="area-controls">
      {modeled.length >= 2 ? (
        <label className="small" data-testid="area-selector">
          {t("area.choose")}{" "}
          <select value={summary.area.id} onChange={(e) => openArea(e.target.value)} data-testid="area-select">
            {modeled.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name[lang]}
              </option>
            ))}
          </select>{" "}
          · {t("home.area.zones", { n: summary.grid.zoneCount })}
        </label>
      ) : (
        <p className="small muted" data-testid="area-line">
          {t("home.area", { name: summary.area.name[lang], n: summary.grid.zoneCount })}
        </p>
      )}
    </div>
  );
}

/** Outlines of the other blocks for the Home map, plus the block a tap marked. */
export function useOutlines(summary: Summary, areas: AreaInfo[], candidate: Candidate | null): OutlinedBlock[] {
  const { t } = useT();
  return useMemo(() => {
    const list: OutlinedBlock[] = areas
      .filter((a) => a.id !== summary.area.id)
      .map((a) => {
        const kind = a.hasSummary ? "modeled" : a.status === "failed" ? "failed" : "requested";
        return { id: a.id, bounds: a.bounds, kind, label: t(`area.status.${kind}`) };
      });
    if (candidate && !areas.some((a) => a.id === candidate.id)) {
      const o = blockOffsets(candidate.id);
      if (o) list.push({ id: candidate.id, bounds: blockBounds(o.east, o.south), kind: "candidate", label: t("area.status.candidate") });
    }
    return list;
  }, [areas, candidate, summary.area.id, t]);
}

/** What a tap outside the modeled block means: a known block, a new one to ask for, or a point outside the terrain. */
export function candidateAt(lat: number, lon: number, areas: AreaInfo[]): Candidate | { id: null } {
  const found = blockAt(lat, lon);
  if (!found) return { id: null };
  const known = areas.find((a) => a.id === found.id);
  return { id: found.id, phase: known ? "known" : "idle" };
}

export function BlockRequestCard({
  candidate,
  areas,
  onRequested,
  onClose,
}: {
  candidate: Candidate;
  areas: AreaInfo[];
  onRequested: (c: Candidate) => void;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const [sending, setSending] = useState(false);
  const known = areas.find((a) => a.id === candidate.id);
  const o = blockOffsets(candidate.id);

  const ask = async () => {
    if (!o) return;
    const b = blockBounds(o.east, o.south);
    setSending(true);
    try {
      const response = await fetch("/api/areas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lat: (b.north + b.south) / 2, lon: (b.west + b.east) / 2 }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      onRequested(response.ok ? { id: candidate.id, phase: "requested" } : { id: candidate.id, phase: "failed", message: body.error });
    } catch {
      onRequested({ id: candidate.id, phase: "failed" });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="card" role="status" data-testid="block-request" data-phase={candidate.phase}>
      {known ? (
        <>
          <p>
            <b>{known.name[lang]}</b> · {t(`area.status.${known.hasSummary ? "modeled" : known.status === "failed" ? "failed" : "requested"}`)}
          </p>
          {known.hasSummary ? (
            <button type="button" className="btn" onClick={() => openArea(known.id)}>
              {t("area.open")}
            </button>
          ) : (
            <p className="small">{t(known.status === "failed" ? "area.failed.text" : "area.requested.text")}</p>
          )}
          {known.terrainReady ? (
            <Link className="btn secondary" href={`/map3d?area=${known.id}`}>
              {t("area.see3d")}
            </Link>
          ) : null}
        </>
      ) : candidate.phase === "requested" ? (
        <p>{t("area.requested.text")}</p>
      ) : (
        <>
          <p>{t("area.ask.text", { id: candidate.id })}</p>
          {candidate.phase === "failed" ? <p className="small">{candidate.message ?? t("area.ask.failed")}</p> : null}
          <button type="button" className="btn" onClick={ask} disabled={sending} data-testid="ask-area">
            {sending ? t("common.sending") : t("area.ask")}
          </button>
        </>
      )}
      <button type="button" className="btn secondary" onClick={onClose}>
        {t("common.close")}
      </button>
    </div>
  );
}
