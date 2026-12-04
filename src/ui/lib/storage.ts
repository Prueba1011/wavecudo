// Things the device remembers. Storage can be blocked or full, so every call is guarded.
const ZONE_KEY = "wavecudo.zone";
const HAND_KEY = "wavecudo.hand";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

const AREA_KEY = "wavecudo.area";
const AREA_ID = /^b-?\d{1,2}_-?\d{1,2}$/;

/** The block chosen on this device (?area=, then the remembered choice), or null. */
export function rememberedArea(): string | null {
  const a = read(AREA_KEY);
  return a && AREA_ID.test(a) ? a : null;
}

export function rememberArea(id: string): void {
  if (AREA_ID.test(id)) write(AREA_KEY, id);
}

/** The block a page should show: ?area= (remembered), then the device's choice, then the main block. Browser only. */
export function chosenArea(): string {
  try {
    const asked = new URLSearchParams(window.location.search).get("area");
    if (asked && AREA_ID.test(asked)) {
      rememberArea(asked);
      return asked;
    }
  } catch {
    // no window
  }
  return rememberedArea() ?? "b0_0";
}

// Remembered zones are kept per block; the main block also reads the key used before blocks existed.
const zoneKey = (area: string): string => (area === "b0_0" ? ZONE_KEY : `${ZONE_KEY}.${area}`);

/** The zone last opened in My zone or last reported, in a block (the chosen one by default). */
export function lastZone(area: string = rememberedArea() ?? "b0_0"): string | null {
  const z = read(zoneKey(area));
  return z && /^[A-Z][1-9]\d*$/.test(z) ? z : null;
}

export function rememberZone(id: string, area: string = rememberedArea() ?? "b0_0"): void {
  write(zoneKey(area), id.toUpperCase());
}

export type Hand = "left" | "right";

export function hand(): Hand {
  return read(HAND_KEY) === "left" ? "left" : "right";
}

export function rememberHand(h: Hand): void {
  write(HAND_KEY, h);
}