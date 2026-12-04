// A stand-in for the Copernicus GFM catalog: the search answers with one pass, and the flood extent is a small GeoTIFF made here.
import { writeArrayBuffer } from "geotiff";
import type { Page } from "@playwright/test";

export const STUB_PASS_DATE = "2026-11-30";
const ASSET_URL = "https://data.eodc.eu/stub/ENSEMBLE_FLOOD_STUB.tif";
// a box that covers the block of Piura, 0.0004 degrees per pixel, flood in the middle third
const BOX = { west: -80.72, north: -5.14, east: -80.53, south: -5.26 };
const RES = 0.0004;

function floodTiff(): Buffer {
  const width = Math.ceil((BOX.east - BOX.west) / RES);
  const height = Math.ceil((BOX.north - BOX.south) / RES);
  const values = new Uint8Array(width * height);
  for (let r = Math.floor(height / 3); r < Math.floor((2 * height) / 3); r++) {
    for (let c = Math.floor(width / 3); c < Math.floor((2 * width) / 3); c++) values[r * width + c] = 1;
  }
  const bytes = writeArrayBuffer(values, {
    width,
    height,
    ModelPixelScale: [RES, RES, 0],
    ModelTiepoint: [0, 0, 0, BOX.west, BOX.north, 0],
    GeographicTypeGeoKey: 4326,
    GTModelTypeGeoKey: 2,
    GTRasterTypeGeoKey: 1,
  } as Parameters<typeof writeArrayBuffer>[1]);
  return Buffer.from(bytes);
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "Content-Range, Accept-Ranges, Content-Length" };

/** The catalog answers with one pass and the file is served with range requests, as the real one is. */
export async function stubRadar(page: Page): Promise<void> {
  const tiff = floodTiff();
  await page.route(/stac\.eodc\.eu\/api\/v1\/search/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/geo+json",
      headers: CORS,
      body: JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            id: "ENSEMBLE_FLOOD_STUB",
            properties: { datetime: `${STUB_PASS_DATE}T10:53:46Z` },
            assets: { ensemble_flood_extent: { href: ASSET_URL, type: "image/tiff; application=geotiff" } },
          },
        ],
      }),
    }),
  );
  await page.route(/data\.eodc\.eu\/stub\//, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()["range"] ?? "");
    if (!range) return route.fulfill({ status: 200, headers: { ...CORS, "accept-ranges": "bytes" }, contentType: "image/tiff", body: tiff });
    const start = Number(range[1]);
    const end = Math.min(tiff.length - 1, range[2] ? Number(range[2]) : tiff.length - 1);
    return route.fulfill({
      status: 206,
      contentType: "image/tiff",
      headers: { ...CORS, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${tiff.length}` },
      body: tiff.subarray(start, end + 1),
    });
  });
}

/** The catalog does not answer: the layer and the team row must say why and the page must keep working. */
export async function stubRadarDown(page: Page): Promise<void> {
  await page.route(/stac\.eodc\.eu\/api\/v1\/search/, (route) => route.fulfill({ status: 503, headers: CORS, body: "down" }));
}
