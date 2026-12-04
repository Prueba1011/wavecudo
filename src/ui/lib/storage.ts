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

/** The zone last opened in My zone or last reported. */
export function lastZone(): string | null {
  const z = read(ZONE_KEY);
  return z && /^[A-Z][1-9]\d*$/.test(z) ? z : null;
}

export function rememberZone(id: string): void {
  write(ZONE_KEY, id.toUpperCase());
}

export type Hand = "left" | "right";

export function hand(): Hand {
  return read(HAND_KEY) === "left" ? "left" : "right";
}

export function rememberHand(h: Hand): void {
  write(HAND_KEY, h);
}