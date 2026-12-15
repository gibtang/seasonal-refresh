// Dataset fetchers. Each returns a JSON-serializable payload tagged with its source.
import { ALL_CURRENCIES, SITES, TZ_OFFSETS, type SiteCfg } from "./config";
import { OPEN_METEO_ATTRIBUTION, estimateBloom, moonPhase, sunTimesUTC, fmtLocal, nextFridayTaipei, sha256Hex, thsrcFareLines, thsrcTimetableLines, type ThsrcSearchData } from "./pure";

export const UA = "seasonal-refresh/1.0 (gibtang ops worker)";

async function j<T = unknown>(url: string): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (!r.ok) throw new Error(`${url} -> ${r.status}`);
      return r.json() as Promise<T>;
    } catch (e) {
      lastErr = e;
      // Shared CF egress IPs hit Open-Meteo 429s intermittently: back off hard on rate limits
      const msg = String(e);
      const waitMs = msg.includes("-> 429") ? [4000, 10000, 20000][attempt] ?? 20000 : 1000 * (attempt + 1);
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, waitMs);
      await promise;
    }
  }
  throw lastErr;
}

async function text(url: string): Promise<string> {
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36", Accept: "text/html" },
  });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.text();
}

// ---------- Climate: monthly normals from last 5 full years (ERA5) ----------
// ---------- Forecast: 7 days ----------
type DailyBlock = {
  time: string[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max: (number | null)[];
};
type LocResp = { latitude: number; utc_offset_seconds: number; daily: DailyBlock };

export async function forecast(site: SiteCfg): Promise<unknown> {
  const lats = site.destinations.map((l) => l.lat).join(",");
  const lons = site.destinations.map((l) => l.lon).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto`;
  const raw = await j<LocResp | LocResp[]>(url);
  // Multi-coordinate calls return an array; single-location calls return one object.
  const list = Array.isArray(raw) ? raw : [raw];
  return {
    locations: site.destinations.map((loc, i) => {
      const block = list[i]?.daily;
      if (!block) return { location: loc.name, days: [], error: "response missing this location" };
      return {
        location: loc.name,
        // Open-Meteo timezone=auto resolves local time per point — e.g. Bali WITA (+8) vs
        // Jakarta WIB (+7) inside one indonesia-like call. Expose it so consumers can
        // label/render local times per destination instead of assuming one country offset.
        utcOffsetMin: Math.round((list[i]?.utc_offset_seconds ?? 0) / 60),
        days: block.time.map((day, k) => ({
          date: day,
          tMaxC: round1(block.temperature_2m_max[k]),
          tMinC: round1(block.temperature_2m_min[k]),
          rainProbPct: block.precipitation_probability_max[k],
        })),
      };
    }),
    source: "Open-Meteo forecast",
    attribution: OPEN_METEO_ATTRIBUTION,
  };
}

// ---------- Sun tables (computed, no API) ----------
export function sunTables(site: SiteCfg, year: number, tzCC = "TW"): unknown {
  const defaultOff = TZ_OFFSETS[tzCC] ?? 480;
  const spots = site.sunriseSpots ?? site.destinations;
  return {
    year,
    spots: spots.map((s) => {
      // Per-destination offset: one country can span zones (indonesia-like: Bali WITA +8,
      // Jakarta WIB +7). Destinations without an explicit offset keep the country default.
      const off = s.tzOffsetMin ?? defaultOff;
      const first = sunTimesUTC(s.lat, s.lon, new Date(Date.UTC(year, 0, 1)));
      const rows = [];
      for (let day = 0; day < 365; day++) {
        const d = new Date(Date.UTC(year, 0, 1) + day * 86400000);
        const t = sunTimesUTC(s.lat, s.lon, d);
        if (!t.sunrise) continue;
        rows.push({ date: d.toISOString().slice(0, 10), sunrise: fmtLocal(t.sunrise, off), sunset: fmtLocal(t.sunset!, off) });
      }
      return {
        spot: s.name,
        lat: s.lat,
        lon: s.lon,
        tzOffsetMin: off,
        sample: { sunrise: first.sunrise ? fmtLocal(first.sunrise, off) : null },
        days: rows,
      };
    }),
    source: "computed (NOAA solar position)",
  };
}

// ---------- Holidays ----------
export async function holidays(cc: string, year: number): Promise<unknown> {
  const thisYear = await j<{ date: string; name: string; localName: string; global: boolean }[]>(
    `https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`
  );
  const nextYear = await j<{ date: string; name: string; localName: string; global: boolean }[]>(
    `https://date.nager.at/api/v3/PublicHolidays/${year + 1}/${cc}`
  );
  const all = [...thisYear, ...nextYear].map((h) => ({ date: h.date, name: h.name, localName: h.localName }));
  return { country: cc, holidays: all, source: "nager.date v3" };
}

// ---------- Holidays: Google public calendar (countries nager.date does not cover) ----------
export async function holidaysGoogle(region: string, year: number): Promise<unknown> {
  const url = `https://calendar.google.com/calendar/ical/en.${region}.official%23holiday@group.v.calendar.google.com/public/basic.ics`;
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`google-ics ${region} -> ${r.status}`);
  const ics = await r.text();
  const holidays: { date: string; name: string }[] = [];
  const events = ics.split("BEGIN:VEVENT").slice(1);
  for (const ev of events) {
    const dt = ev.match(/DTSTART;[^:\n]*:(\d{4})(\d{2})(\d{2})/);
    const summary = ev.match(/SUMMARY:[^\n]+/);
    if (!dt || !summary) continue;
    holidays.push({ date: `${dt[1]}-${dt[2]}-${dt[3]}`, name: summary[0].slice(8).trim() });
  }
  const filtered = holidays.filter((h) => h.date.startsWith(String(year)) || h.date.startsWith(String(year + 1)));
  if (!filtered.length) throw new Error(`google-ics ${region}: no holidays parsed for ${year}`);
  filtered.sort((a, b) => a.date.localeCompare(b.date));
  return { region, holidays: filtered, source: "Google public holiday calendar" };
}

// ---------- FX ----------
export async function fx(): Promise<unknown> {
  const d = await j<{ result: string; rates: Record<string, number>; time_last_update_utc: string }>(
    "https://open.er-api.com/v6/latest/USD"
  );
  const rates: Record<string, number> = {};
  for (const c of ALL_CURRENCIES) if (d.rates[c] != null) rates[c] = d.rates[c];
  return { base: "USD", rates, updated: d.time_last_update_utc, source: "open.er-api.com" };
}

// ---------- Bloom ----------
// ---------- THSRC change detector ----------
// Official TimeTable/Search JSON API (POST, form-encoded). Station fields are
// names ("TaiPei") and time must be HH:MM — other formats get their input
// rejected by THSR's WAF. TaiPei→TaiZhong exercises the fare table and the
// full-day departure board the detector fingerprints.
const THSRC_SEARCH_DEFAULT = "https://www.thsrc.com.tw/TimeTable/Search";

export async function thsrcCheck(apiUrl: string = THSRC_SEARCH_DEFAULT): Promise<{
  summary: string;
  trainCount: number;
  fareLines: string[];
  timetableLines: string[];
}> {
  const body =
    `SearchType=S&Lang=TW&StartStation=TaiPei&EndStation=TaiZhong` +
    `&OutWardSearchDate=${encodeURIComponent(nextFridayTaipei())}&OutWardSearchTime=08%3A00` +
    `&ReturnSearchDate=&ReturnSearchTime=&DiscountType=`;
  const r = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      Accept: "application/json, text/javascript, */*; q=0.01",
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Origin: "https://www.thsrc.com.tw",
      Referer: "https://www.thsrc.com.tw/ArticleContent/a3b630bb-1066-4352-a1ef-58c7b4e8ef7c",
      "X-Requested-With": "XMLHttpRequest",
    },
    body,
  });
  if (!r.ok) throw new Error(`${apiUrl} -> ${r.status}`);
  const data = (await r.json()) as ThsrcSearchData;
  if (!data.data?.DepartureTable) throw new Error(`${apiUrl}: response missing DepartureTable`);
  const timetableLines = thsrcTimetableLines(data);
  const fareLines = thsrcFareLines(data);
  if (!timetableLines.length || !fareLines.length) throw new Error(`${apiUrl}: empty fare/timetable fingerprint`);
  const canonical = `fares:${fareLines.join("|")}\ntimetable:${timetableLines.join("\n")}`;
  return { summary: await sha256Hex(canonical), trainCount: timetableLines.length, fareLines, timetableLines };
}

export function moonToday(now = new Date()): unknown {
  const m = moonPhase(now);
  return { date: now.toISOString().slice(0, 10), phase: m.name, ageDays: Math.round(m.ageDays * 10) / 10, illuminatedFraction: Math.round((1 - Math.cos(m.fraction * 2 * Math.PI)) / 2 * 100), source: "computed (synodic month formula)" };
}

// ---------- helpers ----------
function avg(vals: number[]): number {
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
