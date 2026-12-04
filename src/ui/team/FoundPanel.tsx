"use client";
// "What the server found": the news waiting for review, and the other sources for the calculation.
import { useEffect, useMemo, useState } from "react";
import type { Summary } from "@/model/types";
import { useServerStatus } from "../data/use-summary";
import { useT } from "../i18n/provider";
import { dateTime, formatNumber, shortDate } from "../lib/format";
import type { Key } from "../i18n/dictionary";
import { useRadar } from "../lib/use-radar";
import { teamFetch, type TeamAccess } from "../lib/team-fetch";
import { NewsPanel } from "./NewsPanel";

export function FoundPanel({ summary, access, onNews }: { summary: Summary; access: TeamAccess; onNews: (waiting: number) => void }) {
  const { t } = useT();
  return (
    <>
      <h2 className="section-title">{t("team.news.title")}</h2>
      <NewsPanel summary={summary} access={access} onCount={onNews} />
      <h2 className="section-title">{t("team.upd.title")}</h2>
      <Updates summary={summary} access={access} />
    </>
  );
}

function Updates({ summary, access }: { summary: Summary; access: TeamAccess }) {
  const { t, lang } = useT();
  const status = useServerStatus();
  const box = useMemo(() => ({ north: summary.area.north, south: summary.area.south, west: summary.area.west, east: summary.area.east, columns: summary.grid.columns, rows: summary.grid.rows, cellMeters: summary.grid.cellMeters }), [summary]);
  const radar = useRadar(box);
  useEffect(() => radar.load(), [radar]);
  const [asked, setAsked] = useState<"idle" | "started" | "busy" | "denied">("idle");
  const [failure, setFailure] = useState<string | null>(null);

  // while a calculation is running, look at its state every 3 s
  useEffect(() => {
    if (asked !== "started") return;
    const id = setInterval(async () => {
      try {
        const body = (await (await fetch("/api/status", { cache: "no-store" })).json()) as { running: unknown; last_failure: { message: string } | null };
        if (!body.running) {
          setFailure(body.last_failure?.message ?? null);
          setAsked("idle");
          window.location.reload();
        }
      } catch {
        // try again at the next tick
      }
    }, 3000);
    return () => clearInterval(id);
  }, [asked]);

  async function recalculate(): Promise<void> {
    const response = await teamFetch("/api/recalculate", { method: "POST" });
    setAsked(response.status === 202 ? "started" : response.status === 409 ? "busy" : "denied");
  }

  const calc = summary.calculation;
  const running = status?.running ?? null;
  const dengue = summary.dengue;
  return (
    <ul className="list" data-testid="updates">
      <li data-testid="update-calc">
        <strong>{t("team.upd.calc")}</strong>
        <p className="small">
          {t("team.upd.calc.text", { when: dateTime(summary.generatedAt, lang), seconds: Math.round(calc.seconds), used: calc.reportsApplied, total: calc.reportsTotal, by: calc.by })}
        </p>
        <p className="small" role="status">
          {running || asked === "started" ? t("status.running") : failure ? t("team.upd.calc.failed", { message: failure }) : t("team.upd.calc.ok")}
        </p>
        {access.state === "team" ? (
          <button type="button" className="btn secondary" onClick={() => void recalculate()} disabled={asked === "started" || Boolean(running)} data-testid="recalculate">
            {t("team.upd.recalc")}
          </button>
        ) : null}
        {asked === "busy" ? <p className="small">{t("team.upd.busy")}</p> : null}
        {asked === "denied" ? <p className="small error-text">{t("team.signin.wrong")}</p> : null}
      </li>
      <li data-testid="update-rain">
        <strong>{t("team.upd.rain")}</strong>
        <p className="small">{summary.rain.source[lang]}</p>
        <p className="small muted">{t(`team.upd.rain.${calc.weather}` as "team.upd.rain.live")}</p>
      </li>
      <li data-testid="update-minsa">
        <strong>{t("team.upd.minsa")}</strong>
        {dengue ? <p className="small">{dengue.source[lang]}</p> : null}
        <p className="small muted">{t("team.upd.minsa.how")}</p>
      </li>
      <li data-testid="update-pumps">
        <strong>{t("team.upd.pumps")}</strong>
        <ul>
          {summary.pumps.map((p) => (
            <li key={p.id} className="small">
              {p.name} · {p.flowLps} L/s · {p.assumed ? t("marker.pump.assumed") : t("marker.pump.measured")} · {t("team.upd.pump.from", { date: shortDate(p.from, lang) })}
              {p.activeToday ? "" : ` · ${t("team.detail.inactive")}`}
              {p.sourceUrl ? (
                <>
                  {" "}
                  <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {t("rlist.source")}
                  </a>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      </li>
      <li data-testid="update-radar">
        <strong>{t("team.upd.radar")}</strong>
        <p className="small muted" data-testid="radar-row" data-detail={radar.state.phase === "error" ? radar.state.detail : undefined}>
          {radar.state.phase === "ready"
            ? t("team.upd.radar.pass", { date: shortDate(radar.state.extent.pass.date, lang), ha: formatNumber(radar.state.extent.hectares, lang, 1) })
            : radar.state.phase === "error"
              ? t(`map3d.radar.fail.${radar.state.reason}` as Key)
              : t("common.loading")}
        </p>
      </li>
      <li data-testid="update-cerca">
        <strong>{t("team.upd.cerca")}</strong>
        <p className="small muted">{t("team.upd.notyet")}</p>
      </li>
    </ul>
  );
}
