"use client";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { CLASS_COLORS } from "../lib/cell-image";

/** The classes of the water and mosquito layers, each color with its word. */
export function MapLegend({ water = true, mosquito = true }: { water?: boolean; mosquito?: boolean }) {
  const { t } = useT();
  return (
    <div className="map-legend" data-testid="map-legend">
      {water ? (
        <>
          <strong>{t("legend.water")}:</strong>
          {CLASS_COLORS.water.map((c, i) => (
            <span key={c}>
              <i className="swatch" style={{ background: c }} />
              {t(`legend.w${i + 1}` as Key)}
            </span>
          ))}
        </>
      ) : null}
      {mosquito ? (
        <>
          <strong>{t("legend.mosq")}:</strong>
          {CLASS_COLORS.mosquito.map((c, i) => (
            <span key={c}>
              <i className="swatch" style={{ background: c }} />
              {t(`legend.m${i + 1}` as Key)}
            </span>
          ))}
        </>
      ) : null}
    </div>
  );
}