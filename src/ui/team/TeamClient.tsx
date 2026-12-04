"use client";
import { useCallback, useEffect, useState } from "react";
import type { Summary } from "@/model/types";
import { useSummary } from "../data/use-summary";
import { useT } from "../i18n/provider";
import { shortDate } from "../lib/format";
import { checkTeam, forgetTeamKey, saveTeamKey, type TeamAccess } from "../lib/team-fetch";
import { Footer } from "../shell/Footer";
import { StatusLine } from "../shell/StatusLine";
import { SummaryGate } from "../shell/SummaryGate";
import { FoundPanel } from "./FoundPanel";
import { Priorities } from "./Priorities";
import { RightPanel } from "./RightPanel";

type Tab = "priorities" | "right" | "found";

export function TeamClient() {
  const state = useSummary();
  return (
    <SummaryGate state={state} reload={state.reload}>
      {(summary) => <Team summary={summary} />}
    </SummaryGate>
  );
}

function Team({ summary }: { summary: Summary }) {
  const { t } = useT();
  const [access, setAccess] = useState<TeamAccess>({ state: "checking" });
  const [tab, setTab] = useState<Tab>("priorities");
  const [newsWaiting, setNewsWaiting] = useState(0);

  const refresh = useCallback(async (key?: string) => setAccess(await checkTeam(key)), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "priorities", label: t("team.tab.priorities") },
    { id: "right", label: t("team.tab.right") },
    { id: "found", label: `${t("team.tab.found")} (${newsWaiting})` },
  ];

  return (
    <>
      <h1>{t("team.title")}</h1>
      <StatusLine summary={summary} />
      <TeamAccessBox access={access} onSignIn={(key) => void refresh(key)} onSignOut={() => { forgetTeamKey(); void refresh(""); }} />
      <Headlines summary={summary} />
      <div role="tablist" aria-label={t("team.title")} className="layer-buttons" style={{ marginTop: "1rem" }}>
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" id={`tab-${x.id}`} aria-selected={tab === x.id} aria-controls={`panel-${x.id}`} aria-pressed={tab === x.id} className="btn secondary" data-testid={`tab-${x.id}`} onClick={() => setTab(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "priorities" ? <Priorities summary={summary} access={access} /> : null}
        {tab === "right" ? <RightPanel summary={summary} /> : null}
        {tab === "found" ? <FoundPanel summary={summary} access={access} onNews={setNewsWaiting} /> : null}
      </div>
      <Footer summary={summary} />
    </>
  );
}

function TeamAccessBox({ access, onSignIn, onSignOut }: { access: TeamAccess; onSignIn: (key: string) => void; onSignOut: () => void }) {
  const { t } = useT();
  const [key, setKey] = useState("");
  if (access.state === "checking") return null;
  if (access.state === "team") {
    return (
      <p className="small" data-testid="team-signed-in">
        ✓ {t("team.signin.ok")}{" "}
        <button type="button" className="btn secondary" style={{ minHeight: 32 }} onClick={onSignOut}>
          {t("team.signout")}
        </button>
      </p>
    );
  }
  return (
    <form
      className="card"
      data-testid="team-signin"
      onSubmit={(e) => {
        e.preventDefault();
        if (key.trim()) {
          saveTeamKey(key.trim());
          onSignIn(key.trim());
        }
      }}
    >
      <h3>{t("team.signin.title")}</h3>
      <p className="small">{t("team.signin.why")}</p>
      <label className="field">
        <span>{t("team.signin.label")}</span>
        <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} data-testid="team-key-input" />
      </label>
      {access.wrong ? (
        <p className="error-text" role="alert" data-testid="team-key-wrong">
          {t("team.signin.wrong")}
        </p>
      ) : null}
      <button type="submit" className="btn" data-testid="team-key-submit">
        {t("team.signin.button")}
      </button>
    </form>
  );
}

/** Five headline figures, all from the summary. */
function Headlines({ summary }: { summary: Summary }) {
  const { t, lang } = useT();
  const f = summary.forecast;
  const high = summary.zones.filter((z) => z.alert.level === "high").length;
  const medium = summary.zones.filter((z) => z.alert.level === "medium").length;
  const wet = summary.zones.filter((z) => z.hectaresByDay[summary.days.todayIndex] >= 1).length;
  const m = summary.measurement;
  return (
    <div className="waves" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }} data-testid="headlines">
      <div className="wave-col mosq" data-testid="headline-peak">
        <span className="label">{t("team.h.peak")}</span>
        <span className="value">
          {f.mosquitoPeak ? shortDate(f.mosquitoPeak, lang) : "–"}
          {f.mosquitoPeak && f.peakAtEndOfForecast ? t("team.h.later") : ""}
        </span>
      </div>
      <div className="wave-col cases" data-testid="headline-cases">
        <span className="label">{t("team.h.cases")}</span>
        <span className="value">{f.casesStart ? shortDate(f.casesStart, lang) : "–"}</span>
        <span className="sub">{f.casesStartWeek && f.daysToCases !== null ? t("team.h.cases.sub", { week: f.casesStartWeek.week, days: f.daysToCases }) : ""}</span>
      </div>
      <div className="wave-col mosq" data-testid="headline-zones">
        <span className="label">{t("team.h.zones")}</span>
        <span className="value">{`${high} + ${medium}`}</span>
        <span className="sub">{t("team.h.zones.sub", { n: summary.grid.zoneCount, high: t("level.high"), medium: t("level.medium") })}</span>
      </div>
      <div className="wave-col water" data-testid="headline-water">
        <span className="label">{t("team.h.water")}</span>
        <span className="value">{wet}</span>
      </div>
      <div className="wave-col" data-testid="headline-hits">
        <span className="label">{t("team.h.hits")}</span>
        <span className="value">{t("team.h.hits.value", { a: m.hitsAlone, n: m.judged })}</span>
        <span className="sub">{t("team.h.hits.sub", { b: m.hitsWithReports, n: m.judged })}</span>
      </div>
    </div>
  );
}
