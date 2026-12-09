// Dataset fetchers. Each returns a JSON-serializable payload tagged with its source.
import { ALL_CURRENCIES, SITES, TZ_OFFSETS, type SiteCfg } from "./config";
import { estimateBloom, moonPhase, sunTimesUTC, fmtLocal, extractFares, extractStationPairs } from "./pure";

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
export async function climateNormals(site: SiteCfg, year: number): Promise<unknown> {
  const locs = site.climateLocs ?? site.destinations;
  const out = [];
  for (const loc of locs) {
    const start = `${year - 5}-01-01`;
    const end = `${year - 1}-12-31`;
    const d = await j<{ daily?: { time: string[]; temperature_2m_mean: (number | null)[]; precipitation_sum: (number | null)[] } }>(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${loc.lat}&longitude=${loc.lon}&start_date=${start}&end_date=${end}&daily=temperature_2m_mean,precipitation_sum`
    );
    // aggregate by month across the 5 years
    const tMonthly = Array.from({ length: 12 }, () => [] as number[]);
    const pMonthly = Array.from({ length: 12 }, () => [] as number[]);
    d.daily?.time.forEach((day, i) => {
      const m = Number(day.slice(5, 7)) - 1;
      const t = d.daily!.temperature_2m_mean[i];
      const p = d.daily!.precipitation_sum[i];
      if (t != null) tMonthly[m].push(t);
      if (p != null) pMonthly[m].push(p);
    });
    out.push({
      location: loc.name,
      lat: loc.lat,
      lon: loc.lon,
      months: tMonthly.map((vals, m) => ({
        month: m + 1,
        tempMeanC: round1(avg(vals)),
        precipMmPerDay: round1(avg(pMonthly[m])),
        days: vals.length,
      })),
    });
  }
  return { locations: out, period: `${year - 5}-01-01..${year - 1}-12-31`, source: "Open-Meteo ERA5 archive" };
}

// ---------- Forecast: 7 days ----------
type DailyBlock = {
  time: string[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max: (number | null)[];
};
type LocResp = { latitude: number; daily: DailyBlock };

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
        days: block.time.map((day, k) => ({
          date: day,
          tMaxC: round1(block.temperature_2m_max[k]),
          tMinC: round1(block.temperature_2m_min[k]),
          rainProbPct: block.precipitation_probability_max[k],
        })),
      };
    }),
    source: "Open-Meteo forecast",
  };
}

// ---------- Sun tables (computed, no API) ----------
export function sunTables(site: SiteCfg, year: number, tzCC = "TW"): unknown {
  const off = TZ_OFFSETS[tzCC] ?? 480;
  const spots = site.sunriseSpots ?? site.destinations;
  return {
    year,
    spots: spots.map((s) => {
      const first = sunTimesUTC(s.lat, s.lon, new Date(Date.UTC(year, 0, 1)));
      const rows = [];
      for (let day = 0; day < 365; day++) {
        const d = new Date(Date.UTC(year, 0, 1) + day * 86400000);
        const t = sunTimesUTC(s.lat, s.lon, d);
        if (!t.sunrise) continue;
        rows.push({ date: d.toISOString().slice(0, 10), sunrise: fmtLocal(t.sunrise, off), sunset: fmtLocal(t.sunset!, off) });
      }
      return { spot: s.name, lat: s.lat, lon: s.lon, sample: { sunrise: first.sunrise ? fmtLocal(first.sunrise, off) : null }, days: rows };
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
export async function bloom(site: SiteCfg, year: number): Promise<unknown> {
  if (!site.bloom?.length) return null;
  const out = [];
  for (const base of site.bloom) {
    const d = await j<{ daily?: { time: string[]; temperature_2m_mean: (number | null)[] } }>(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${base.lat}&longitude=${base.lon}&start_date=${year}-01-01&end_date=${new Date().toISOString().slice(0, 10)}&daily=temperature_2m_mean`
    );
    const means = (d.daily?.time ?? []).map((day, i) => ({ date: day, tmean: d.daily!.temperature_2m_mean[i] ?? 0 }));
    out.push(estimateBloom(base, means, year));
  }
  return { bloom: out, note: "Estimates: 30-yr averages adjusted by current-year growing-degree-days. Verify with local reports.", source: "JMA/KMA norms + Open-Meteo ERA5" };
}

// ---------- THSRC change detector ----------
export async function thsrcCheck(fareUrl: string, timetableUrl: string): Promise<{
  fareText: string;
  timetableText: string;
  summary: string;
}> {
  const fareHtml = await text(fareUrl);
  const timetableHtml = await text(timetableUrl);
  const fareText = extractFares(fareHtml).join(",");
  const timetableText = extractStationPairs(timetableHtml).slice(0, 200).join("\n");
  const summary = `${fareText.length}:${timetableText.length}`;
  return { fareText, timetableText, summary };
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
