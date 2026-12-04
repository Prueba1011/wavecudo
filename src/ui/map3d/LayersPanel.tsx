"use client";
// "Layers" and "Legend": folding panels on the night map. The legend reads the same color constants as the scene.
import { useState } from "react";
import type { Key } from "../i18n/dictionary";
import { useT } from "../i18n/provider";
import type { Mode } from "./simulation";
import { NIGHT, type LayerId, type LayerState } from "./types";

const LAYERS: { id: LayerId; label: Key; nowOnly?: boolean }[] = [
  { id: "streets", label: "map3d.layer.streets" },
  { id: "zones", label: "map3d.layer.zones" },
  { id: "pumps", label: "map3d.layer.pumps", nowOnly: true },
  { id: "flooding", label: "map3d.layer.flooding" },
  { id: "radar", label: "map3d.layer.radar" },
  { id: "dengue", label: "map3d.layer.dengue", nowOnly: true },
  { id: "places", label: "map3d.layer.places" },
];

export function LayersPanel({ layers, onToggle, mode, phone }: { layers: LayerState; onToggle: (id: LayerId) => void; mode: Mode; phone: boolean }) {
  const { t } = useT();
  return (
    <div className="m3d-panels">
      <details className="m3d-panel" open={!phone} data-testid="layers-panel">
        <summary>{t("map3d.layers")}</summary>
        <ul>
          {LAYERS.filter((l) => !l.nowOnly || mode === "now").map((l) => (
            <li key={l.id}>
              <label>
                <input type="checkbox" checked={layers[l.id]} onChange={() => onToggle(l.id)} data-testid={`layer-${l.id}`} /> {t(l.label)}
              </label>
            </li>
          ))}
        </ul>
      </details>
      <Legend mode={mode} layers={layers} />
    </div>
  );
}

function Legend({ mode, layers }: { mode: Mode; layers: LayerState }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const rows: { color: string; label: Key; shape?: "diamond" | "dash"; show: boolean }[] = [
    { color: NIGHT.water, label: "map3d.legend.water", show: true },
    { color: NIGHT.mosquito, label: "map3d.legend.mosquito", show: true },
    { color: NIGHT.pump, label: "map3d.legend.pumps", show: layers.pumps && mode === "now" },
    { color: NIGHT.press, label: "map3d.legend.press", shape: "diamond", show: layers.flooding || layers.places },
    { color: NIGHT.basinWet, label: "map3d.legend.basin", shape: "diamond", show: layers.flooding },
    { color: NIGHT.dengueBorder, label: "map3d.legend.dengue", shape: "dash", show: layers.dengue && mode === "now" },
  ];
  return (
    <details className="m3d-panel" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="legend-panel">
      <summary>{t("map3d.legend")}</summary>
      <ul>
        {rows.filter((r) => r.show).map((r) => (
          <li key={r.label} data-testid="legend-row" data-color={r.color}>
            <i className={`m3d-swatch ${r.shape ?? ""}`} style={{ background: r.shape === "dash" ? "transparent" : r.color, borderColor: r.color }} /> {t(r.label)}
          </li>
        ))}
        <li className="small">{t("map3d.legend.exaggerated")}</li>
      </ul>
    </details>
  );
}
