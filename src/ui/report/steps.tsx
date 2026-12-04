"use client";
// The steps of the report flow that are not the map: choose, photo, depth, containers, when. Emojis are allowed here (BRIEF.md section 12).
import { useEffect, useRef, useState } from "react";
import type { ContainerKind } from "@/model/types";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { addDays } from "../lib/format";
import type { Hand } from "../lib/storage";
import { blobToCanvas, canvasToJpeg, videoToCanvas } from "./image-reduce";

export type Kind = "water" | "containers" | "dried";

// ---------------------------------------------------------------- choose

const CHOICES: { kind: Kind; emoji: string; t: Key; s: Key }[] = [
  { kind: "water", emoji: "💧", t: "report.water.t", s: "report.water.s" },
  { kind: "containers", emoji: "🪣", t: "report.containers.t", s: "report.containers.s" },
  { kind: "dried", emoji: "☀️", t: "report.dried.t", s: "report.dried.s" },
];

/** Three big buttons with subtitles. They sit on the side of the holding thumb. */
export function ChooseStep({ hand, onChoose }: { hand: Hand; onChoose: (kind: Kind) => void }) {
  const { t } = useT();
  return (
    <section>
      <h1>{t("report.title")}</h1>
      <div className={`big-buttons ${hand}`} data-hand={hand}>
        {CHOICES.map((c) => (
          <button key={c.kind} type="button" className="big-button" data-testid={`choose-${c.kind}`} onClick={() => onChoose(c.kind)}>
            <span className="t">
              {c.emoji} {t(c.t)}
            </span>
            <span className="s">{t(c.s)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- photo

export interface PhotoValue {
  /** The picture, reduced to a JPEG data URL. */
  url: string;
  /** The sample yard is a drawing that stays on the phone and is never sent. */
  source: "camera" | "upload" | "yard";
}

/** A simple drawing of a yard with a bucket, a tire and a tank, so people can try the container step without a camera. */
export function drawYard(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#cdbf9f";
  ctx.fillRect(0, 0, 640, 420);
  ctx.fillStyle = "#b5a582";
  ctx.fillRect(0, 250, 640, 170);
  ctx.fillStyle = "#e8e0cc";
  ctx.fillRect(40, 30, 200, 190);
  ctx.strokeStyle = "#1d1a16";
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 30, 200, 190);
  // bucket
  ctx.fillStyle = "#3b6fb0";
  ctx.beginPath();
  ctx.moveTo(300, 280);
  ctx.lineTo(380, 280);
  ctx.lineTo(368, 360);
  ctx.lineTo(312, 360);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // tire
  ctx.fillStyle = "#2b2b2b";
  ctx.beginPath();
  ctx.arc(480, 330, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8aa7c9";
  ctx.beginPath();
  ctx.arc(480, 330, 22, 0, Math.PI * 2);
  ctx.fill();
  // tank
  ctx.fillStyle = "#6f9d8c";
  ctx.fillRect(520, 90, 90, 130);
  ctx.strokeRect(520, 90, 90, 130);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function PhotoStep({
  kind,
  photo,
  onPhoto,
}: {
  kind: "water" | "containers";
  photo: PhotoValue | null;
  onPhoto: (photo: PhotoValue | null) => void;
}) {
  const { t } = useT();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [problem, setProblem] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  function stop(): void {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  useEffect(() => stop, []);

  async function openCamera(): Promise<void> {
    setCameraFailed(false);
    setProblem(false);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      stream.current = s;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      });
    } catch {
      setCameraFailed(true);
    }
  }

  function capture(): void {
    if (!video.current) return;
    try {
      onPhoto({ url: canvasToJpeg(videoToCanvas(video.current)), source: "camera" });
    } catch {
      setProblem(true);
    }
    stop();
    setCameraOpen(false);
  }

  async function chosen(file: File | undefined): Promise<void> {
    if (!file) return;
    setProblem(false);
    try {
      onPhoto({ url: canvasToJpeg(await blobToCanvas(file)), source: "upload" });
    } catch {
      setProblem(true);
    }
  }

  return (
    <section>
      <h1>{t(kind === "water" ? "photo.title.water" : "photo.title.containers")}</h1>
      {cameraOpen ? (
        <div>
          <video ref={video} className="photo-preview" playsInline muted aria-label={t("photo.video")} data-testid="camera-video" />
          <div className="date-choices">
            <button type="button" className="btn" onClick={capture} data-testid="capture">
              📷 {t("photo.capture")}
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                stop();
                setCameraOpen(false);
              }}
            >
              {t("photo.cancel")}
            </button>
          </div>
        </div>
      ) : (
        <div className="date-choices">
          <button type="button" className="btn" onClick={() => void openCamera()} data-testid="open-camera">
            📷 {t("photo.camera")}
          </button>
          <button type="button" className="btn secondary" onClick={() => fileInput.current?.click()} data-testid="upload-button">
            🖼️ {t("photo.upload")}
          </button>
          <input ref={fileInput} type="file" accept="image/*" className="sr-only" data-testid="photo-file" aria-label={t("photo.upload")} onChange={(e) => void chosen(e.target.files?.[0])} />
        </div>
      )}
      {cameraFailed ? <p className="error-text" role="alert">{t("photo.camera.fail")}</p> : null}
      {problem ? <p className="error-text" role="alert">{t("err.photo")}</p> : null}
      {kind === "containers" && !photo ? <p>{t("photo.required")}</p> : null}
      {kind === "containers" && !photo ? (
        <div>
          <button type="button" className="btn secondary" data-testid="use-yard" onClick={() => onPhoto({ url: drawYard(), source: "yard" })}>
            🏡 {t("photo.yard")}
          </button>
          <p className="small muted">{t("photo.yard.note")}</p>
        </div>
      ) : null}
      {photo ? (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="photo-preview" src={photo.url} alt={t("photo.alt")} data-testid="photo-preview" />
          {photo.source === "yard" ? <p className="small muted">{t("photo.yard.note")}</p> : null}
          <button type="button" className="btn secondary" onClick={() => onPhoto(null)}>
            ✖ {t("photo.remove")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- depth

const DEPTHS: { cm: number; label: Key; emoji: string }[] = [
  { cm: 5, label: "depth.puddle", emoji: "🦶" },
  { cm: 12, label: "depth.ankle", emoji: "🦵" },
  { cm: 30, label: "depth.calf", emoji: "🚶" },
  { cm: 50, label: "depth.knee", emoji: "🧎" },
  { cm: 100, label: "depth.waist", emoji: "🧍" },
];

/** Depth with the body scale: puddle ~5 cm, ankle ~12, mid-calf ~30, knee ~50, waist ~100. */
export function DepthStep({ depth, onDepth }: { depth: number | null; onDepth: (cm: number) => void }) {
  const { t } = useT();
  return (
    <section>
      <h1>{t("depth.title")}</h1>
      <div className="depth-scale" role="group" aria-label={t("depth.title")}>
        {DEPTHS.map((d) => (
          <button key={d.cm} type="button" aria-pressed={depth === d.cm} data-testid={`depth-${d.cm}`} onClick={() => onDepth(d.cm)}>
            <span aria-hidden="true">{d.emoji}</span>
            <strong>{t(d.label)}</strong>
            <span className="cm">{t("depth.cm", { n: d.cm })}</span>
          </button>
        ))}
      </div>
      <p className="small muted">{t("depth.estimate")}</p>
    </section>
  );
}

// ---------------------------------------------------------------- containers

export interface Mark {
  /** Position over the picture, 0 to 1. */
  x: number;
  y: number;
  kind: ContainerKind;
}

const MARK_COLORS: Record<ContainerKind, string> = { bucket: "#0b5cd6", tire: "#1d1a16", tank: "#2e7d4f", other: "#d9770f" };
const MARK_LETTERS: Record<ContainerKind, string> = { bucket: "B", tire: "T", tank: "K", other: "O" };

function paint(canvas: HTMLCanvasElement, image: HTMLImageElement, marks: Mark[]): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  marks.forEach((m, i) => {
    const x = m.x * canvas.width;
    const y = m.y * canvas.height;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fillStyle = MARK_COLORS[m.kind];
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${MARK_LETTERS[m.kind]}${i + 1}`, x, y);
  });
}

/** One tap on each container with its type, and undo. The picture that is sent carries the tap marks. */
export function ContainersStep({
  photoUrl,
  marks,
  onMarks,
  onExport,
}: {
  photoUrl: string;
  marks: Mark[];
  onMarks: (marks: Mark[]) => void;
  /** Called with the picture that carries the marks, every time the marks change. */
  onExport: (url: string) => void;
}) {
  const { t } = useT();
  const [kind, setKind] = useState<ContainerKind>("bucket");
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      image.current = img;
      const c = canvas.current;
      if (c) {
        const scale = Math.min(1, 800 / Math.max(img.width, img.height));
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
      }
      setReady(true);
    };
    img.src = photoUrl;
  }, [photoUrl]);

  useEffect(() => {
    if (!ready || !canvas.current || !image.current) return;
    paint(canvas.current, image.current, marks);
    onExport(canvasToJpeg(canvas.current));
    // onExport is stable enough: it only stores the picture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, marks]);

  function tap(e: React.PointerEvent<HTMLCanvasElement>): void {
    const rect = e.currentTarget.getBoundingClientRect();
    onMarks([...marks, { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height, kind }]);
  }

  return (
    <section>
      <h1>{t("cont.title")}</h1>
      <div className="container-kinds" role="group" aria-label={t("cont.kind")}>
        {(["bucket", "tire", "tank", "other"] as ContainerKind[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} data-testid={`kind-${k}`} onClick={() => setKind(k)}>
            {t(`cont.${k}` as Key)}
          </button>
        ))}
      </div>
      <canvas ref={canvas} className="yard photo-preview" role="img" aria-label={t("cont.photo")} data-testid="container-canvas" onPointerDown={tap} style={{ width: "100%", height: "auto", cursor: "crosshair" }} />
      <p data-testid="container-count">{marks.length > 0 ? t("cont.count", { n: marks.length }) : t("cont.need")}</p>
      <button type="button" className="btn secondary" onClick={() => onMarks(marks.slice(0, -1))} disabled={marks.length === 0} data-testid="undo-mark">
        ↩ {t("cont.undo")}
      </button>
    </section>
  );
}

// ---------------------------------------------------------------- when

export type WhenChoice = "today" | "yesterday" | "two" | "other";

export function dateOf(choice: WhenChoice, today: string, other: string): string {
  if (choice === "today") return today;
  if (choice === "yesterday") return addDays(today, -1);
  if (choice === "two") return addDays(today, -2);
  return other;
}

export function WhenStep({
  today,
  choice,
  other,
  newsOpen,
  sourceUrl,
  note,
  onChoice,
  onOther,
  onNews,
  onUrl,
  onNote,
}: {
  today: string;
  choice: WhenChoice;
  other: string;
  newsOpen: boolean;
  sourceUrl: string;
  note: string;
  onChoice: (c: WhenChoice) => void;
  onOther: (d: string) => void;
  onNews: (open: boolean) => void;
  onUrl: (v: string) => void;
  onNote: (v: string) => void;
}) {
  const { t } = useT();
  const choices: { c: WhenChoice; k: Key }[] = [
    { c: "today", k: "when.today" },
    { c: "yesterday", k: "when.yesterday" },
    { c: "two", k: "when.two" },
    { c: "other", k: "when.other" },
  ];
  return (
    <section>
      <h1>📅 {t("when.title")}</h1>
      <div className="date-choices" role="group" aria-label={t("when.title")}>
        {choices.map((x) => (
          <button key={x.c} type="button" aria-pressed={choice === x.c} data-testid={`when-${x.c}`} onClick={() => onChoice(x.c)}>
            {t(x.k)}
          </button>
        ))}
      </div>
      {choice === "other" ? (
        <label className="field">
          <span>{t("when.date")}</span>
          <input type="date" max={today} value={other} onChange={(e) => onOther(e.target.value)} data-testid="when-date" />
        </label>
      ) : null}
      <label className="field">
        <span>{t("note.label")}</span>
        <textarea rows={2} maxLength={240} value={note} placeholder={t("note.hint")} onChange={(e) => onNote(e.target.value)} data-testid="note" />
      </label>
      <details className="fold" open={newsOpen} onToggle={(e) => onNews((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>📰 {t("news.fold")}</summary>
        <label className="field">
          <span>{t("news.link")}</span>
          <input type="url" inputMode="url" value={sourceUrl} placeholder={t("news.link.hint")} onChange={(e) => onUrl(e.target.value)} data-testid="news-link" />
        </label>
      </details>
    </section>
  );
}
