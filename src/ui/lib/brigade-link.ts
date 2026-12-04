// The brigade link: brigade?route=C4,E5&date=<date>&brigade=<name>&c=<brigade code>. Built on the team page, read on the brigade page.
export interface BrigadeRoute {
  zones: string[];
  date: string | null;
  brigade: string;
  code: string;
}

const ZONE = /^[A-Za-z][1-9]\d*$/;

export function brigadeLink(origin: string, route: { zones: string[]; date: string; brigade: string; code: string }): string {
  const params = [`route=${route.zones.join(",")}`, `date=${route.date}`, `brigade=${encodeURIComponent(route.brigade)}`, `c=${encodeURIComponent(route.code)}`];
  return `${origin}/brigade?${params.join("&")}`;
}

/** Reads the route of a link. Zone ids that look wrong are dropped here; ids that the summary does not know are dropped by the page. */
export function parseRoute(search: URLSearchParams): BrigadeRoute {
  const zones = (search.get("route") ?? "")
    .split(",")
    .map((z) => z.trim())
    .filter((z) => ZONE.test(z))
    .map((z) => z.toUpperCase());
  const date = search.get("date");
  return {
    zones: [...new Set(zones)],
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    brigade: (search.get("brigade") ?? "").slice(0, 60),
    code: (search.get("c") ?? "").slice(0, 16),
  };
}

/** The directions link of a stop: Google Maps walking directions to the zone center. */
export function directionsLink(lat: number, lon: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
}

export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
