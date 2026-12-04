"use client";
// News the server found, waiting for the team's review (BRIEF.md section 9): candidates with their quote, link and warning marks,
// Approve, Place or Move on the map, Hide and Undo, "hide all marked", and the two searches with their credit confirmation.
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import { shortDate } from "../lib/format";
import { teamFetch, type TeamAccess } from "../lib/team-fetch";

const ReportMap = dynamic(() => import("../maps/ReportMap").then((m) => m.ReportMap), { ssr: false, loading: () => <div className="map tall" /> });

interface Mark {
  code: string;
  es: string;
  en: string;
}

interface Candidate {
  id: string;
  status: "pending" | "approved" | "hidden";
  sourceUrl: string;
  title: string;
  place: string;
  district: string | null;
  type: "water" | "dried";
  date: string;
  depthCm: number | null;
  quote: string;
  lat: number | null;
  lon: number | null;
  marks: Mark[];
}

interface NewsView {
  searchOn: boolean;
  running: boolean;
  candidates: Candidate[];
  waiting: number;
  credits: { used: number; cap: number; remaining: number };
  maxRunCredits: number;
  lastSearch: { at: string; ok: boolean; error: string | null; articlesRead: number; newCandidates: number; creditsSpent: number } | null;
}

type Confirming = "day" | "week" | "hide" | null;

const safeLink = (url: string): string | null => (/^https?:\/\//.test(url) ? url : null);

export function NewsPanel({ summary, access, onCount }: { summary: Summary; access: TeamAccess; onCount: (waiting: number) => void }) {
  const { t, lang } = useT();
  const [view, setView] = useState<NewsView | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [placing, setPlacing] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const show = useCallback(
    (v: NewsView) => {
      setView(v);
      setState("ready");
      onCount(v.waiting);
    },
    [onCount],
  );

  const load = useCallback(async () => {
    try {
      const response = await teamFetch("/api/news");
      if (response.status === 401 || response.status === 403) {
        setState("denied");
        onCount(0);
        return;
      }
      if (!response.ok) throw new Error(String(response.status));
      show((await response.json()) as NewsView);
    } catch {
      setState("error");
    }
  }, [onCount, show]);

  useEffect(() => {
    if (access.state !== "team") {
      setState("denied");
      onCount(0);
      return;
    }
    void load();
  }, [access.state, load, onCount]);

  // while a search runs, look again every 3 s
  useEffect(() => {
    if (!view?.running) return;
    const id = setInterval(() => void load(), 3000);
    return () => clearInterval(id);
  }, [view?.running, load]);

  async function post(url: string, body: unknown): Promise<void> {
    setMessage(null);
    const response = await teamFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => ({}))) as NewsView & { error?: string };
    if (!response.ok) {
      setMessage(answer.error ?? t("common.error"));
      return;
    }
    show(answer);
  }

  const act = (id: string, action: "approve" | "hide" | "undo", point?: { lat: number; lon: number }) =>
    post("/api/news/review", { id, action, ...(point ?? {}) });

  if (state === "loading") return <p className="muted">{t("common.loading")}</p>;
  if (state === "denied") return <p className="notice" data-testid="news-panel">{t("team.news.signin")}</p>;
  if (state === "error" || !view) return <p className="notice" data-testid="news-panel">{t("common.error")}</p>;

  const marked = view.candidates.filter((c) => c.status === "pending" && c.marks.length > 0).length;
  const upTo = Math.min(view.maxRunCredits, view.credits.remaining);

  return (
    <div data-testid="news-panel" data-running={view.running ? "yes" : "no"}>
      <p className="small" data-testid="news-credits">
        {view.searchOn ? t("team.news.credits", { used: view.credits.used, cap: view.credits.cap, left: view.credits.remaining }) : t("team.news.nokey")}
      </p>
      {view.lastSearch ? (
        <p className="small muted" data-testid="news-last">
          {view.lastSearch.ok
            ? t("team.news.last", { date: shortDate(view.lastSearch.at.slice(0, 10), lang), read: view.lastSearch.articlesRead, found: view.lastSearch.newCandidates, credits: view.lastSearch.creditsSpent })
            : t("team.news.lastFailed", { message: view.lastSearch.error ?? "" })}
        </p>
      ) : null}
      <p className="small" data-testid="news-count">{t("team.news.count", { n: view.waiting })}</p>
      {view.running ? <p className="small" role="status">{t("team.news.running")}</p> : null}

      <div className="row-actions">
        <button type="button" className="btn secondary" disabled={!view.searchOn || view.running} onClick={() => setConfirming("day")} data-testid="news-search-day">
          {t("team.news.searchDay")}
        </button>
        <button type="button" className="btn secondary" disabled={!view.searchOn || view.running} onClick={() => setConfirming("week")} data-testid="news-search-week">
          {t("team.news.searchWeek")}
        </button>
        <button type="button" className="btn secondary" disabled={marked === 0} onClick={() => setConfirming("hide")} data-testid="news-hide-marked">
          {t("team.news.hideMarked", { n: marked })}
        </button>
      </div>
      {confirming ? (
        <div className="notice" role="alertdialog" data-testid="news-confirm">
          <p>{confirming === "hide" ? t("team.news.confirmHide", { n: marked }) : t("team.news.confirmSearch", { n: upTo, m: view.credits.remaining })}</p>
          <button
            type="button"
            className="btn"
            data-testid="news-confirm-yes"
            onClick={() => {
              const what = confirming;
              setConfirming(null);
              if (what === "hide") void post("/api/news/review", { action: "hide_marked" });
              else void post("/api/news/search", { period: what === "week" ? "qdr:w" : "qdr:d" });
            }}
          >
            {t("team.news.yes")}
          </button>{" "}
          <button type="button" className="btn secondary" onClick={() => setConfirming(null)}>
            {t("team.news.no")}
          </button>
        </div>
      ) : null}
      {message ? <p className="small error-text" role="alert">{message}</p> : null}

      {view.candidates.length === 0 ? <p className="muted">{t("team.news.empty")}</p> : null}
      <ul className="list" data-testid="news-list">
        {view.candidates.map((c) => {
          const link = safeLink(c.sourceUrl);
          const located = c.lat !== null && c.lon !== null;
          return (
            <li key={c.id} data-testid="news-candidate" data-id={c.id} data-status={c.status} data-marked={c.marks.length > 0 ? "yes" : "no"}>
              <p>
                <span className={`chip ${c.status === "approved" ? "ok" : c.status === "hidden" ? "none" : "warn"}`}>{t(`team.news.status.${c.status}`)}</span>{" "}
                <strong>{c.place}</strong>
                {c.district ? <span className="muted"> · {c.district}</span> : null}
                <span className="muted"> · {t(c.type === "dried" ? "team.news.dried" : "team.news.water")} · {shortDate(c.date, lang)}</span>
                {c.depthCm !== null ? <span className="muted"> · {c.depthCm} cm</span> : null}
              </p>
              <blockquote className="small">“{c.quote}”</blockquote>
              <p className="small">
                {link ? (
                  <a href={link} target="_blank" rel="noreferrer noopener">
                    {c.title || link}
                  </a>
                ) : (
                  c.title
                )}
              </p>
              {c.marks.length > 0 ? (
                <ul className="marks" data-testid="news-marks">
                  {c.marks.map((m) => (
                    <li key={m.code} className="chip doubt" data-code={m.code}>
                      {lang === "en" ? m.en : m.es}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="row-actions">
                {c.status !== "approved" && located ? (
                  <button type="button" className="btn" onClick={() => void act(c.id, "approve")} data-testid="news-approve">
                    {t("team.news.approve")}
                  </button>
                ) : null}
                {c.status !== "approved" ? (
                  <button type="button" className="btn secondary" onClick={() => setPlacing(placing === c.id ? null : c.id)} data-testid="news-place">
                    {located ? t("team.news.move") : t("team.news.place")}
                  </button>
                ) : null}
                {c.status !== "hidden" ? (
                  <button type="button" className="btn secondary" onClick={() => void act(c.id, "hide")} data-testid="news-hide">
                    {t("team.news.hide")}
                  </button>
                ) : null}
                {c.status !== "pending" ? (
                  <button type="button" className="btn secondary" onClick={() => void act(c.id, "undo")} data-testid="news-undo">
                    {t("team.news.undo")}
                  </button>
                ) : null}
              </div>
              {placing === c.id ? (
                <div className="map-frame" data-testid="news-place-map">
                  <p className="small">{t("team.news.placeHelp")}</p>
                  <ReportMap
                    summary={summary}
                    point={located ? { lat: c.lat!, lon: c.lon! } : null}
                    zoneId={null}
                    command={null}
                    onPoint={(lat, lon) => {
                      setPlacing(null);
                      void act(c.id, "approve", { lat, lon });
                    }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
