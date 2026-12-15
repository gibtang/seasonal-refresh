#!/usr/bin/env node
// Pulls climate normals + bloom temperature data from Open-Meteo archive (ERA5)
// and POSTs them to the seasonal-refresh worker /ingest.
// Runs from GitHub Actions (hosted runners) because CF Workers egress IPs are
// hard-throttled (sustained 429) by Open-Meteo's shared-IP rate limiting.
//
// Env: SEASONAL_URL (worker base), SEASONAL_AUTH_TOKEN, node >= 18.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildClimateAuditRequest } from "./climate-run-audit.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { SITES } = JSON.parse(readFileSync(join(ROOT, "worker/config.json"), "utf8"));

const BASE = process.env.SEASONAL_URL ?? "https://seasonal-refresh.gibtang.workers.dev";
const TOKEN = process.env.SEASONAL_AUTH_TOKEN;
if (!TOKEN) {
  console.error("SEASONAL_AUTH_TOKEN not set");
  process.exit(1);
}
const startedMs = Date.now();
const runId = process.env.GITHUB_RUN_ID
  ? `climate:${process.env.GITHUB_RUN_ID}:${process.env.GITHUB_RUN_ATTEMPT ?? "1"}`
  : `climate:${startedMs}`;
const YEAR = new Date(startedMs).getUTCFullYear();

async function j(url) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(`${url} -> ${r.status}`);
      return await r.json();
    } catch (e) {
      lastErr = e;
      const msg = String(e);
      const waitMs = msg.includes("-> 429") ? [4000, 10000, 20000][attempt] ?? 20000 : 1000 * (attempt + 1);
      await new Promise((res) => setTimeout(res, waitMs));
    }
  }
  throw lastErr;
}

async function ingest(site, dataset, payload, validUntil) {
  const r = await fetch(`${BASE}/ingest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ site, dataset, payload, validUntil }),
  });
  if (!r.ok) throw new Error(`ingest ${site}/${dataset} -> ${r.status}: ${await r.text()}`);
  return r.json();
}

const round1 = (v) => Math.round(v * 10) / 10;
const avg = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0);

// CC BY 4.0 attribution — mirror of OPEN_METEO_ATTRIBUTION in worker/pure.ts (kept in sync).
const OPEN_METEO_ATTRIBUTION = { text: "Weather data by Open-Meteo.com", url: "https://open-meteo.com/" };

function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

async function climateNormals(site) {
  const locs = site.climateLocs ?? site.destinations;
  const out = [];
  for (const loc of locs) {
    const start = `${YEAR - 5}-01-01`;
    const end = `${YEAR - 1}-12-31`;
    const d = await j(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${loc.lat}&longitude=${loc.lon}&start_date=${start}&end_date=${end}&daily=temperature_2m_mean,precipitation_sum`
    );
    const tMonthly = Array.from({ length: 12 }, () => []);
    const pMonthly = Array.from({ length: 12 }, () => []);
    d.daily?.time.forEach((day, i) => {
      const m = Number(day.slice(5, 7)) - 1;
      const t = d.daily.temperature_2m_mean[i];
      const p = d.daily.precipitation_sum[i];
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
    await sleep(1500); // archive API pace
  }
  return {
    locations: out,
    period: `${YEAR - 5}-01-01..${YEAR - 1}-12-31`,
    source: "Open-Meteo ERA5 archive",
    attribution: OPEN_METEO_ATTRIBUTION,
  };
}

async function bloomEstimates(site) {
  if (!site.bloom?.length) return null;
  const today = new Date().toISOString().slice(0, 10);
  const out = [];
  for (const base of site.bloom) {
    // One archive call per city covering the 5 complete years + current year:
    // derives the GDD threshold from real data at the 30-yr average bloom date,
    // then estimates this year's crossing with current-year temps.
    const d = await j(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${base.lat}&longitude=${base.lon}&start_date=${YEAR - 5}-01-01&end_date=${today}&daily=temperature_2m_mean`
    );
    const means = (d.daily?.time ?? []).map((day, i) => ({ date: day, tmean: d.daily.temperature_2m_mean[i] ?? 0 }));
    const derivedGdd = deriveGdd(base, means, YEAR);
    out.push(estimateBloom({ ...base, gddFirst: derivedGdd }, means, YEAR));
    await sleep(1500);
  }
  return {
    bloom: out,
    note: "Estimates: 30-yr averages adjusted by current-year growing-degree-days. Verify with local reports.",
    source: "JMA/KMA norms + Open-Meteo ERA5",
    attribution: OPEN_METEO_ATTRIBUTION,
  };
}

// Mean cumulative positive-degree-days from Jan 1 to the 30-yr average first-bloom date,
// over the last 5 complete years. Self-calibrates the threshold per city.
function deriveGdd(base, dailyMeans, year) {
  const cutoff = base.baseFirst; // MM-DD
  const sums = [];
  for (let y = year - 5; y < year; y++) {
    let sum = 0;
    for (const d of dailyMeans) {
      if (!d.date.startsWith(String(y))) continue;
      if (d.date.slice(5) > cutoff) break;
      sum += Math.max(0, d.tmean);
    }
    if (sum > 0) sums.push(sum);
  }
  return Math.round(avg(sums)) || base.gddFirst;
}

// Port of worker/pure.ts estimateBloom (kept in sync; see pure.test.ts).
function estimateBloom(base, dailyMeans, year) {
  let sum = 0;
  let firstDate = null;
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

const sites = process.argv[2] ? [process.argv[2]] : Object.values(SITES);
const results = [];
let fatalError;
try {
  for (const site of sites) {
    try {
      const climate = await climateNormals(site);
      await ingest(site.key, "climate", climate);
      results.push({ site: site.key, dataset: "climate", ok: true });
      console.log(`ok climate ${site.key}`);
    } catch (e) {
      results.push({ site: site.key, dataset: "climate", ok: false, detail: String(e).slice(0, 200) });
      console.error(`FAIL climate ${site.key}: ${String(e).slice(0, 200)}`);
    }
    try {
      const bloom = await bloomEstimates(site);
      if (bloom) {
        await ingest(site.key, "bloom", bloom);
        results.push({ site: site.key, dataset: "bloom", ok: true });
        console.log(`ok bloom ${site.key}`);
      }
    } catch (e) {
      results.push({ site: site.key, dataset: "bloom", ok: false, detail: String(e).slice(0, 200) });
      console.error(`FAIL bloom ${site.key}: ${String(e).slice(0, 200)}`);
    }
  }
} catch (e) {
  fatalError = e;
  console.error(`FAIL climate pull: ${String(e).slice(0, 300)}`);
}
const auditRequest = buildClimateAuditRequest({
  runId,
  startedMs,
  finishedMs: Date.now(),
  results,
  ...(fatalError === undefined ? {} : { error: fatalError }),
});
try {
  const response = await fetch(`${BASE}/audit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(auditRequest),
  });
  if (!response.ok) throw new Error(`audit -> ${response.status}: ${await response.text()}`);
} catch (e) {
  fatalError ??= e;
  console.error(`FAIL audit: ${String(e).slice(0, 300)}`);
}
const failed = results.filter((result) => !result.ok).length;
console.log(`done, failures: ${failed}`);
process.exitCode = fatalError || failed > 0 ? 1 : 0;
