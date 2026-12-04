"use client";
// News the server found, waiting for the team's review. The news search arrives in the last step of the project: until then
// GET /api/news does not exist and this panel says the search is not connected yet.
import { useEffect, useState } from "react";
import { useT } from "../i18n/provider";
import { teamFetch, type TeamAccess } from "../lib/team-fetch";

export function NewsPanel({ access, onCount }: { access: TeamAccess; onCount: (waiting: number) => void }) {
  const { t } = useT();
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    teamFetch("/api/news")
      .then((response) => {
        if (!cancelled) setConnected(response.ok);
      })
      .catch(() => {
        if (!cancelled) setConnected(false);
      });
    onCount(0);
    return () => {
      cancelled = true;
    };
  }, [access.state, onCount]);

  if (connected === null) return <p className="muted">{t("common.loading")}</p>;
  return (
    <p className="notice" data-testid="news-panel">
      {connected ? t("team.news.count", { n: 0 }) : t("team.news.off")}
    </p>
  );
}
