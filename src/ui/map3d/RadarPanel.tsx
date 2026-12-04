"use client";
// The satellite radar in the side panel: the passes of the GFM catalog over the block and the flood the latest one shows.
import { useEffect } from "react";
import type { Key } from "../i18n/dictionary";
import { useT } from "../i18n/provider";
import { formatNumber, shortDate } from "../lib/format";
import type { RadarState } from "../lib/use-radar";

export function RadarPanel({ state, load, layerOn }: { state: RadarState; load: () => void; layerOn: boolean }) {
  const { t, lang } = useT();
  // the layer being on is a reason to read; so is opening the panel
  useEffect(() => {
    if (layerOn) load();
  }, [layerOn, load]);
  return (
    <details className="card" onToggle={(e) => (e.target as HTMLDetailsElement).open && load()} data-testid="side-radar" data-state={state.phase}>
      <summary><strong>{t("map3d.side.radar")}</strong></summary>
      {state.phase === "idle" ? <p className="small muted">{t("map3d.radar.idle")}</p> : null}
      {state.phase === "loading" ? <p className="small">{t("common.loading")}</p> : null}
      {state.phase === "error" ? <p className="small" data-testid="radar-error" data-detail={state.detail}>{t(`map3d.radar.fail.${state.reason}` as Key)}</p> : null}
      {state.phase === "ready" ? (
        <>
          <p className="small" data-testid="radar-latest">{t("map3d.radar.latest", { date: shortDate(state.extent.pass.date, lang), ha: formatNumber(state.extent.hectares, lang, 1) })}</p>
          <ul className="m3d-list" data-testid="radar-passes">
            {state.passes.map((p) => (
              <li key={p.id}>🛰️ {shortDate(p.date, lang)}</li>
            ))}
          </ul>
          <p className="small muted">{t("map3d.radar.source")}</p>
        </>
      ) : null}
    </details>
  );
}