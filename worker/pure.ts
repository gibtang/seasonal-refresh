// Pure, testable logic: sun times, moon phase, bloom estimation, field diffing.

// ---------- Open-Meteo attribution (CC BY 4.0 licence requirement) ----------
// Required wherever forecast/climate/bloom data renders. Sites must surface
// payload.attribution (text + link); see docs/snapshot-fallback.md for the contract.
export const OPEN_METEO_ATTRIBUTION: { text: string; url: string } = {
  text: "Weather data by Open-Meteo.com",
  url: "https://open-meteo.com/",
};

// ---------- Sun times (NOAA algorithm) ----------
// Fixed offsets valid: no DST in JP/KR/TW/VN/KH/TH/LA/ID/PH/MY/SG.

function toJulian(dateUTC: Date): number {
  return dateUTC.getTime() / 86400000 + 2440587.5;
}

export function sunTimesUTC(
  lat: number,
  lon: number,
  dateUTC: Date,
  elevationDeg = -0.833 // standard refraction + solar disk
): { sunrise: Date | null; sunset: Date | null; solarNoon: Date } {
  const n = toJulian(dateUTC) - 2451544.0 + 0.0008; // midday-anchored days since J2000 (transit lands on target date)
  const Jstar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * Jstar) % 360;
  const C = 1.9148 * Math.sin((M * Math.PI) / 180) + 0.02 * Math.sin((2 * M * Math.PI) / 180) + 0.0003 * Math.sin((3 * M * Math.PI) / 180);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const Jtransit = 2451544.5 + Jstar + 0.0053 * Math.sin((M * Math.PI) / 180) - 0.0069 * Math.sin((2 * lambda * Math.PI) / 180);
  const delta = Math.asin((Math.sin((lambda * Math.PI) / 180)) * 0.39779) * (180 / Math.PI);
  const cosOmega = (Math.sin((elevationDeg * Math.PI) / 180) - Math.sin((lat * Math.PI) / 180) * Math.sin((delta * Math.PI) / 180)) /
    (Math.cos((lat * Math.PI) / 180) * Math.cos((delta * Math.PI) / 180));
  const solarNoon = new Date((Jtransit - 2440587.5) * 86400000);
  if (cosOmega > 1 || cosOmega < -1) return { sunrise: null, sunset: null, solarNoon }; // polar day/night
  const omega = Math.acos(cosOmega) * (180 / Math.PI);
  const jr = Jtransit - omega / 360;
  const js = Jtransit + omega / 360;
  return {
    sunrise: new Date((jr - 2440587.5) * 86400000),
    sunset: new Date((js - 2440587.5) * 86400000),
    solarNoon,
  };
}

export function fmtLocal(d: Date, tzOffsetMin: number): string {
  const local = new Date(d.getTime() + tzOffsetMin * 60000);
  return local.toISOString().slice(11, 16); // HH:MM
}

export function yearSunTable(
  lat: number,
  lon: number,
  year: number,
  tzOffsetMin: number
): { date: string; sunrise: string; sunset: string; dayLength: string }[] {
  const out: { date: string; sunrise: string; sunset: string; dayLength: string }[] = [];
  const start = Date.UTC(year, 0, 1);
  const days = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;
  for (let i = 0; i < days; i++) {
    const d = new Date(start + i * 86400000);
    const t = sunTimesUTC(lat, lon, d);
    if (!t.sunrise || !t.sunset) continue;
    const lenMin = (t.sunset.getTime() - t.sunrise.getTime()) / 60000;
    out.push({
      date: d.toISOString().slice(0, 10),
      sunrise: fmtLocal(t.sunrise, tzOffsetMin),
      sunset: fmtLocal(t.sunset, tzOffsetMin),
      dayLength: `${Math.floor(lenMin / 60)}h${String(Math.round(lenMin % 60)).padStart(2, "0")}m`,
    });
  }
  return out;
}

// ---------- Moon phase ----------
const SYNODIC = 29.53058867;
// Reference new moon: 2000-01-06 18:14 UTC
const REF_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

export function moonPhase(date: Date): { ageDays: number; fraction: number; name: string } {
  let age = ((date.getTime() - REF_NEW_MOON) / 86400000) % SYNODIC;
  if (age < 0) age += SYNODIC;
  const fraction = age / SYNODIC;
  const names = [
    "New Moon", "Waxing Crescent", "First Quarter", "Waxing Gibbous",
    "Full Moon", "Waning Gibbous", "Last Quarter", "Waning Crescent",
  ];
  const idx = Math.floor(((fraction * 8) + 0.5) % 8);
  return { ageDays: age, fraction, name: names[idx] };
}

// ---------- Bloom estimation ----------
// Growing-degree-day model: accumulate positive daily-mean temps from Jan 1.
// When the sum passes gddFirst -> estimated first bloom; full bloom = first + base spread.
export function estimateBloom(
  base: { city: string; baseFirst: string; baseFull: string; gddFirst: number },
  dailyMeans: { date: string; tmean: number }[],
  year: number
): { city: string; firstEstimate: string; fullEstimate: string; method: string; gddAtEstimate?: number } {
  let sum = 0;
  let firstDate: string | null = null;
  const j1 = `${year}-01-01`;
  for (const d of dailyMeans) {
    if (d.date < j1) continue;
    sum += Math.max(0, d.tmean);
    if (sum >= base.gddFirst && !firstDate) {
      firstDate = d.date;
      break;
    }
  }
  if (!firstDate) {
    // Not yet reached: fall back to 30-yr average
    return {
      city: base.city,
      firstEstimate: `${year}-${base.baseFirst}`,
      fullEstimate: `${year}-${base.baseFull}`,
      method: "30yr-average (season not yet estimable)",
    };
  }
  const first = new Date(`${firstDate}T00:00:00Z`);
  const spreadDays =
    Math.round(
      (Date.parse(`${year}-${base.baseFull}T00:00:00Z`) - Date.parse(`${year}-${base.baseFirst}T00:00:00Z`)) / 86400000
    ) || 7;
  const full = new Date(first.getTime() + spreadDays * 86400000);
  return {
    city: base.city,
    firstEstimate: first.toISOString().slice(0, 10),
    fullEstimate: full.toISOString().slice(0, 10),
    method: "gdd-adjusted (base 30yr avg + current-year temps)",
    gddAtEstimate: Math.round(sum),
  };
}

// ---------- THSRC change detector (official TimeTable/Search JSON) ----------
export type ThsrcSearchData = {
  data?: {
    DepartureTable?: { TrainItem?: { TrainNumber: string; DepartureTime: string; DestinationTime: string }[] } | null;
    PriceTable?: { Coach?: string[]; Business?: string[]; Unreserved?: string[] } | null;
  } | null;
};
// ---------- Run audit (D1 run_audit rows; policy: every run persists outcome) ----------
export type RunResult = { site: string; dataset: string; ok: boolean; detail?: string };

export type RunAuditRow = {
  runId: string;
  slot: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  status: "ok" | "partial" | "failed" | "crashed";
  okCount: number;
  failCount: number;
  resultsJson: string; // full per-dataset results, failure detail payloads included
  error: string | null;
};

export function runAuditStatus(results: RunResult[]): "ok" | "partial" | "failed" {
  if (!results.length) return "failed"; // nothing ran at all
  if (results.every((r) => r.ok)) return "ok";
  return results.some((r) => r.ok) ? "partial" : "failed";
}

export function buildRunAudit(args: {
  slot: string;
  results: RunResult[];
  startedMs: number;
  finishedMs: number;
  error?: unknown;
}): RunAuditRow {
  const startedAt = new Date(args.startedMs).toISOString();
  const finishedAt = new Date(args.finishedMs).toISOString();
  const crashed = args.error !== undefined;
  return {
    runId: `${args.slot}:${startedAt}`,
    slot: args.slot,
    startedAt,
    finishedAt,
    durationMs: args.finishedMs - args.startedMs,
    status: crashed ? "crashed" : runAuditStatus(args.results),
    okCount: args.results.filter((r) => r.ok).length,
    failCount: args.results.filter((r) => !r.ok).length,
    resultsJson: JSON.stringify(args.results),
    error: crashed ? String(args.error).slice(0, 500) : null,
  };
}

// ---------- Field diff (THSRC change detector) ----------
// Compare extracted numeric fare rows and timetable text, ignoring layout noise.
export function extractFares(text: string): string[] {
  const matches = text.match(/NT\$\s?[0-9]{1,4}(?:,[0-9]{3})*/g) ?? [];
  return matches.map((m) => m.replace(/[\s,]/g, "")).sort();
}

// Timetable fingerprint: one "NNNN HH:MM-HH:MM" line per train, sorted for stability.
export function thsrcTimetableLines(data: ThsrcSearchData): string[] {
  const items = data.data?.DepartureTable?.TrainItem ?? [];
  return items
    .filter((t) => t?.TrainNumber && t.DepartureTime && t.DestinationTime)
    .map((t) => `${t.TrainNumber} ${t.DepartureTime}-${t.DestinationTime}`)
    .sort();
}

// Fare fingerprint: "Coach $700/$350"-style rows straight from the API price table.
export function thsrcFareLines(data: ThsrcSearchData): string[] {
  const p = data.data?.PriceTable;
  if (!p) return [];
  const rows: string[] = [];
  for (const [name, fares] of [["Coach", p.Coach], ["Business", p.Business], ["Unreserved", p.Unreserved]] as const) {
    if (Array.isArray(fares) && fares.length) rows.push(`${name} ${fares.join("/")}`);
  }
  return rows.sort();
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Next upcoming Friday (or today when it is Friday) in Asia/Taipei (UTC+8, no DST).
// A fixed weekday anchors the query so the fingerprint only moves when THSR's
// schedule or fares actually move. Returns yyyy/mm/dd for the Search form.
export function nextFridayTaipei(now = new Date()): string {
  const taipei = new Date(now.getTime() + 8 * 3600000);
  const daysAhead = (5 - taipei.getUTCDay() + 7) % 7;
  const fri = new Date(taipei.getTime() + daysAhead * 86400000);
  return `${fri.getUTCFullYear()}/${String(fri.getUTCMonth() + 1).padStart(2, "0")}/${String(fri.getUTCDate()).padStart(2, "0")}`;
}
