// Satellite radar: the passes of the Copernicus Global Flood Monitoring (GFM) catalog over a block, and the flood extent of one pass.
// Inspected live once (spec 4, task 11): the catalog answers browser requests (CORS), each item has the asset
// `ensemble_flood_extent`, a cloud-optimized GeoTIFF of about 120 KB with range requests and CORS, 1 where flood is observed.
// No server proxy: when the browser cannot reach the catalog or a file, the layer says so.
import type { TerrainGrid } from "@/model/types";

/** What the radar code needs to know about a block: its box and its grid. */
export type BlockBox = Pick<TerrainGrid, "north" | "south" | "west" | "east" | "columns" | "rows" | "cellMeters">;

export const STAC_URL = "https://stac.eodc.eu/api/v1";
export const FLOOD_ASSET = "ensemble_flood_extent";
/** How far back the search goes, and how many passes the panel lists. */
const SEARCH_DAYS = 120;
const MAX_PASSES = 8;

export interface RadarPass {
  /** Id of the first tile of the pass. */
  id: string;
  /** Date of the pass, YYYY-MM-DD (UTC). */
  date: string;
  /** Time of the pass, ISO. */
  datetime: string;
  /** The flood extent files of the pass: the block may lie across more than one tile. */
  hrefs: string[];
}
export type RadarFailure = "catalog" | "none" | "read";

export class RadarError extends Error {
  constructor(
    readonly reason: RadarFailure,
    message: string,
  ) {
    super(message);
  }
}

export interface RadarExtent {
  pass: RadarPass;
  /** 1 where flood was observed, row 0 in the north. */
  width: number;
  height: number;
  data: Uint8Array;
  /** Hectares of observed flood inside the block. */
  hectares: number;
}

interface StacItem {
  id: string;
  properties: { datetime?: string };
  assets?: Record<string, { href?: string }>;
}

/** The passes over a block, most recent first, one per date. */
export async function searchPasses(terrain: BlockBox, options: { fetchImpl?: typeof fetch; now?: Date } = {}): Promise<RadarPass[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();
  const from = new Date(now.getTime() - SEARCH_DAYS * 86_400_000).toISOString();
  const bbox = [terrain.west, terrain.south, terrain.east, terrain.north].join(",");
  const url = `${STAC_URL}/search?collections=GFM&bbox=${bbox}&datetime=${from}/${now.toISOString()}&limit=40&sortby=-datetime`;
  let body: { features?: StacItem[] };
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new RadarError("catalog", `HTTP ${response.status}`);
    body = (await response.json()) as { features?: StacItem[] };
  } catch (error) {
    if (error instanceof RadarError) throw error;
    throw new RadarError("catalog", (error as Error).message);
  }
  const byDate = new Map<string, RadarPass>();
  for (const item of body.features ?? []) {
    const href = item.assets?.[FLOOD_ASSET]?.href;
    const datetime = item.properties.datetime;
    if (!href || !datetime) continue;
    const date = datetime.slice(0, 10);
    const known = byDate.get(date);
    if (known) {
      if (!known.hrefs.includes(href)) known.hrefs.push(href);
    } else if (byDate.size < MAX_PASSES) {
      byDate.set(date, { id: item.id, date, datetime, hrefs: [href] });
    }
  }
  const passes = [...byDate.values()];  if (passes.length === 0) throw new RadarError("none", "no passes");
  return passes;
}

let zstdReady = false;
/** The GFM files are compressed with Zstandard (TIFF compression 50000), which geotiff.js does not read by itself. */
async function registerZstd(): Promise<void> {
  if (zstdReady) return;
  const [{ addDecoder, BaseDecoder }, { decompress }] = await Promise.all([import("geotiff"), import("fzstd")]);
  class ZstdDecoder extends BaseDecoder {
    decodeBlock(buffer: ArrayBuffer): ArrayBuffer {
      const out = decompress(new Uint8Array(buffer));
      return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
    }
  }
  addDecoder(50000, async () => ZstdDecoder);
  zstdReady = true;
}

type Forward = (lon: number, lat: number) => [number, number];

/** From longitude and latitude to the file's coordinates. The GFM tiles use an azimuthal equidistant projection (EQUI7); a file in degrees needs none. */
async function projectorOf(geoKeys: Record<string, number | undefined>): Promise<Forward> {
  if (geoKeys.ProjCoordTransGeoKey === 12 && geoKeys.ProjCenterLatGeoKey !== undefined) {
    const { default: proj4 } = await import("proj4");
    const definition = `+proj=aeqd +lat_0=${geoKeys.ProjCenterLatGeoKey} +lon_0=${geoKeys.ProjCenterLongGeoKey} +x_0=${geoKeys.ProjFalseEastingGeoKey ?? 0} +y_0=${geoKeys.ProjFalseNorthingGeoKey ?? 0} +datum=WGS84 +units=m +no_defs`;
    const converter = proj4("EPSG:4326", definition);
    return (lon, lat) => converter.forward([lon, lat]) as [number, number];
  }
  return (lon, lat) => [lon, lat];
}

/** Meters of one pixel of the picture the layer draws. */
const PICTURE_PIXEL_M = 20;

/** Reads the flood extent of one pass, cut to the block and drawn on the block's own grid, with geotiff.js. */
export async function readExtent(pass: RadarPass, terrain: BlockBox): Promise<RadarExtent> {
  try {
    await registerZstd();
    const { fromUrl } = await import("geotiff");
    const width = Math.max(1, Math.round((terrain.columns * terrain.cellMeters[0]) / PICTURE_PIXEL_M));
    const height = Math.max(1, Math.round((terrain.rows * terrain.cellMeters[1]) / PICTURE_PIXEL_M));
    const data = new Uint8Array(width * height);
    let found = false;
    for (const href of pass.hrefs) {
      const tiff = await fromUrl(href);
      const image = await tiff.getImage();
      const forward = await projectorOf(image.getGeoKeys() as Record<string, number | undefined>);
      const [x0, y0] = image.getOrigin();
      const [rx, ry] = image.getResolution();
      // the picture's pixel centers, in file coordinates, and the window of the file they fall in
      const cols = new Float64Array(width * height);
      const rows = new Float64Array(width * height);
      let c0 = Infinity;
      let c1 = -Infinity;
      let r0 = Infinity;
      let r1 = -Infinity;
      for (let j = 0; j < height; j++) {
        const lat = terrain.north - ((j + 0.5) / height) * (terrain.north - terrain.south);
        for (let i = 0; i < width; i++) {
          const lon = terrain.west + ((i + 0.5) / width) * (terrain.east - terrain.west);
          const [x, y] = forward(lon, lat);
          const col = Math.floor((x - x0) / rx);
          const row = Math.floor((y - y0) / ry);
          cols[j * width + i] = col;
          rows[j * width + i] = row;
          if (col >= 0 && col < image.getWidth() && row >= 0 && row < image.getHeight()) {
            c0 = Math.min(c0, col);
            c1 = Math.max(c1, col);
            r0 = Math.min(r0, row);
            r1 = Math.max(r1, row);
          }
        }
      }
      if (c1 < c0 || r1 < r0) continue; // the block is not in this tile
      found = true;
      const rasters = await image.readRasters({ window: [c0, r0, c1 + 1, r1 + 1], samples: [0], signal: AbortSignal.timeout(30_000) });
      const raster = (rasters as unknown as ArrayLike<number>[])[0];
      const windowWidth = c1 - c0 + 1;
      for (let k = 0; k < data.length; k++) {
        const col = cols[k] - c0;
        const row = rows[k] - r0;
        if (col < 0 || row < 0 || col >= windowWidth || row > r1 - r0) continue;
        if (raster[row * windowWidth + col] === 1) data[k] = 1;
      }
    }
    if (!found) throw new Error("the block is outside the tiles of the pass");
    let flooded = 0;
    for (const v of data) flooded += v;
    const pixelArea = ((terrain.columns * terrain.cellMeters[0]) / width) * ((terrain.rows * terrain.cellMeters[1]) / height);
    return { pass, width, height, data, hectares: (flooded * pixelArea) / 10_000 };
  } catch (error) {
    throw new RadarError("read", (error as Error).message);
  }
}
/** The latest pass and its flood hectares over the block, or a RadarError saying why not. */
export async function latestExtent(terrain: BlockBox, options: { fetchImpl?: typeof fetch; now?: Date } = {}): Promise<{ passes: RadarPass[]; extent: RadarExtent }> {
  const passes = await searchPasses(terrain, options);
  return { passes, extent: await readExtent(passes[0], terrain) };
}
