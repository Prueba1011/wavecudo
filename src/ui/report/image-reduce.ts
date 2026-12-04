// Photos are reduced to 800 px on the longest side, JPEG quality 0.7, before they leave the phone.
export const MAX_SIDE = 800;
export const JPEG_QUALITY = 0.7;

function drawScaled(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function canvasToJpeg(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

/** A picture file from the camera or the gallery, as a small canvas. */
export async function blobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    return drawScaled(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** A frame of a playing video, as a small canvas. */
export function videoToCanvas(video: HTMLVideoElement): HTMLCanvasElement {
  return drawScaled(video, video.videoWidth || 640, video.videoHeight || 480);
}