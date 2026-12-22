/* Answering attacks on sign-in (C-EDU-054). Pure rules, tested in tests/login-defence.test.ts. */

/** Failed sign-ins from one network address, across all accounts, that block it for a while (password guessing over many accounts). */
export const AUTO_BLOCK_FAILS = 20;
export const AUTO_BLOCK_WINDOW_MIN = 15;
export const AUTO_BLOCK_HOURS = 1;
/** Faster than a plane between two sign-ins, over a distance a network change can't explain. */
export const TRAVEL_KMH = 900;
export const TRAVEL_MIN_KM = 500;

function v4(ip: string): bigint | null {
  const p = ip.split(".");
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
  return p.reduce((a, x) => (a << BigInt(8)) | BigInt(Number(x)), BigInt(0));
}
function v6(ip: string): bigint | null {
  let s = ip.toLowerCase();
  if (s.includes(".")) { // ::ffff:1.2.3.4
    const i = s.lastIndexOf(":"); const tail = v4(s.slice(i + 1)); if (tail === null) return null;
    s = `${s.slice(0, i)}:${((tail >> BigInt(16)) & BigInt(0xffff)).toString(16)}:${(tail & BigInt(0xffff)).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [], tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const parts = [...head, ...Array(fill).fill("0"), ...tail];
  if (parts.length !== 8 || parts.some((x) => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  return parts.reduce((a, x) => (a << BigInt(16)) | BigInt(parseInt(x, 16)), BigInt(0));
}
const parse = (ip: string): { n: bigint; bits: number } | null => {
  const a = v4(ip); if (a !== null) return { n: a, bits: 32 };
  const b = v6(ip); return b === null ? null : { n: b, bits: 128 };
};

/** "1.2.3.0/24", "2001:db8::/32" or a single address. Returns the normalised form or null. */
export function cleanCidr(raw: string): string | null {
  const [ip, len] = raw.trim().split("/");
  const p = ip ? parse(ip) : null;
  if (!p) return null;
  const bits = len === undefined ? p.bits : Number(len);
  if (!Number.isInteger(bits) || bits < (p.bits === 32 ? 8 : 16) || bits > p.bits) return null; // no blocking a whole continent by typo
  return `${ip.toLowerCase()}/${bits}`;
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const [base, len] = cidr.split("/");
  const a = parse(ip.trim()), b = parse(base);
  if (!a || !b || a.bits !== b.bits) return false;
  const bits = BigInt(Number(len ?? b.bits));
  const shift = BigInt(a.bits) - bits;
  return a.n >> shift === b.n >> shift;
}

/** The first address in a forwarded-for header. */
export const clientIp = (h: string | null | undefined) => h?.split(",")[0]?.trim() || null;

export type Place = { lat: number; lon: number; at: Date; country?: string | null; city?: string | null };

export function kmBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Two sign-ins too far apart for the time between them. Null when it is possible. */
export function impossibleTravel(prev: Place | null, now: Place): { km: number; hours: number; kmh: number } | null {
  if (!prev) return null;
  const km = kmBetween(prev, now);
  if (km < TRAVEL_MIN_KM) return null;
  const hours = Math.max((now.at.getTime() - prev.at.getTime()) / 3_600_000, 1 / 60);
  const kmh = km / hours;
  return kmh > TRAVEL_KMH ? { km: Math.round(km), hours: Math.round(hours * 10) / 10, kmh: Math.round(kmh) } : null;
}

/** Reads Vercel's location headers. Null when they are missing or not numbers. */
export function placeFrom(h: { get(name: string): string | null }, at = new Date()): Place | null {
  const lat = Number(h.get("x-vercel-ip-latitude")), lon = Number(h.get("x-vercel-ip-longitude"));
  if (!h.get("x-vercel-ip-latitude") || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const city = h.get("x-vercel-ip-city");
  return { lat, lon, at, country: h.get("x-vercel-ip-country"), city: city ? decodeURIComponent(city) : null };
}
