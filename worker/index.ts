// seasonal-refresh worker entry: scheduled runs + manual trigger/status API.
import { SITES, type SiteCfg } from "./config";
import { bloom, climateNormals, forecast, fx, holidays, moonToday, sunTables, thsrcCheck } from "./fetchers";
import { formatRunReport, sendTelegram } from "./notify";
import { getIndex, getThsrcState, putSnapshot, setThsrcState } from "./store";

type Env = {
  DATA: R2Bucket;
  DB: D1Database;
  AUTH_TOKEN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  THSRC_FARE_URL?: string;
  THSRC_TIMETABLE_URL?: string;
};

type RunResult = { site: string; dataset: string; ok: boolean; detail?: string };

const YEAR = new Date().getUTCFullYear();

async function runFull(env: Env, slot: string): Promise<RunResult[]> {
  const results: RunResult[] = [];
  const sites = Object.values(SITES);

  // FX: one fetch shared by all sites
  try {
    const data = await fx();
    const today = new Date().toISOString().slice(0, 10);
    for (const site of sites) {
      await putSnapshot(env, site.key, "fx", data, today);
      results.push({ site: site.key, dataset: "fx", ok: true });
    }
  } catch (e) {
    for (const site of sites) results.push({ site: site.key, dataset: "fx", ok: false, detail: String(e).slice(0, 120) });
  }

  // Moon phase: computed, shared
  const moon = moonToday();
  for (const site of sites) {
    await putSnapshot(env, site.key, "moon", moon);
    results.push({ site: site.key, dataset: "moon", ok: true });
  }

  for (const site of sites) {
    // Forecast
    try {
      await putSnapshot(env, site.key, "forecast", await forecast(site));
      results.push({ site: site.key, dataset: "forecast", ok: true });
    } catch (e) {
      results.push({ site: site.key, dataset: "forecast", ok: false, detail: String(e).slice(0, 120) });
    }
    // Climate normals
    try {
      await putSnapshot(env, site.key, "climate", await climateNormals(site, YEAR));
      results.push({ site: site.key, dataset: "climate", ok: true });
    } catch (e) {
      results.push({ site: site.key, dataset: "climate", ok: false, detail: String(e).slice(0, 120) });
    }
    // Holidays
    if (site.holidayCC) {
      try {
        await putSnapshot(env, site.key, "holidays", await holidays(site.holidayCC, YEAR));
        results.push({ site: site.key, dataset: "holidays", ok: true });
      } catch (e) {
        results.push({ site: site.key, dataset: "holidays", ok: false, detail: String(e).slice(0, 120) });
      }
    }
    // Bloom (seasonal sites only; payload skipped when site has no bloom config)
    if (site.bloom) {
      try {
        const payload = await bloom(site, YEAR);
        if (payload) {
          await putSnapshot(env, site.key, "bloom", payload);
          results.push({ site: site.key, dataset: "bloom", ok: true });
        }
      } catch (e) {
        results.push({ site: site.key, dataset: "bloom", ok: false, detail: String(e).slice(0, 120) });
      }
    }
    // Sun tables
    if (site.sunriseSpots) {
      try {
        const cc = site.holidayCC ?? "TW";
        await putSnapshot(env, site.key, "sun", sunTables(site, YEAR, cc));
        results.push({ site: site.key, dataset: "sun", ok: true });
      } catch (e) {
        results.push({ site: site.key, dataset: "sun", ok: false, detail: String(e).slice(0, 120) });
      }
    }
  }

  // THSRC change detector (daily slot only)
  if (slot === "daily") {
    try {
      results.push(await thsrcDetect(env));
    } catch (e) {
      results.push({ site: "taiwantrainprice", dataset: "thsrc", ok: false, detail: String(e).slice(0, 120) });
    }
  }

  return results;
}

async function thsrcDetect(env: Env): Promise<RunResult> {
  const fareUrl = env.THSRC_FARE_URL ?? "https://en.thsrc.com.tw/";
  const timetableUrl = env.THSRC_TIMETABLE_URL ?? "https://www.thsrc.com.tw/timetable";
  const check = await thsrcCheck(fareUrl, timetableUrl);
  const prev = await getThsrcState(env);
  const changed = prev.lastSummary !== null && prev.lastSummary !== check.summary;
  await setThsrcState(env, check.summary, changed);
  if (changed) {
    await sendTelegram(
      env,
      `THSRC change detected (previous check ${prev.changedAt ?? "?"}).\nFare/timetable fingerprint changed. Verify and update taiwantrainprice.com data.\n${fareUrl}`
    );
  }
  return { site: "taiwantrainprice", dataset: "thsrc", ok: true, detail: changed ? "changed" : "no change" };
}

async function runSlot(env: Env, cron: string): Promise<RunResult[]> {
  const slot = cron === "0 3 * * *" ? "daily" : "6h";
  const start = Date.now();
  let results: RunResult[];
  if (slot === "6h") {
    // Quick slot: forecast + FX + moon only
    results = [];
    const sites = Object.values(SITES);
    try {
      const data = await fx();
      const today = new Date().toISOString().slice(0, 10);
      for (const site of sites) {
        await putSnapshot(env, site.key, "fx", data, today);
        results.push({ site: site.key, dataset: "fx", ok: true });
      }
    } catch (e) {
      for (const site of sites) results.push({ site: site.key, dataset: "fx", ok: false, detail: String(e).slice(0, 120) });
    }
    const moon = moonToday();
    for (const site of sites) {
      await putSnapshot(env, site.key, "moon", moon);
      results.push({ site: site.key, dataset: "moon", ok: true });
    }
    for (const site of sites) {
      try {
        await putSnapshot(env, site.key, "forecast", await forecast(site));
        results.push({ site: site.key, dataset: "forecast", ok: true });
      } catch (e) {
        results.push({ site: site.key, dataset: "forecast", ok: false, detail: String(e).slice(0, 120) });
      }
    }
  } else {
    results = await runFull(env, slot);
  }
  await sendTelegram(env, formatRunReport(slot, results, Date.now() - start));
  await env.DATA.put(
    "_meta/lastrun.json",
    JSON.stringify({ slot, finishedAt: new Date().toISOString(), durationMs: Date.now() - start, results }),
    { httpMetadata: { contentType: "application/json" } }
  );
  return results;
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const cron = _event.cron;
    ctx.waitUntil(runSlot(env, cron).catch(async (e) => sendTelegram(env, `seasonal-refresh run CRASHED: ${String(e).slice(0, 300)}`)));
  },

  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/run" && req.method === "POST") {
      const token = req.headers.get("Authorization")?.replace("Bearer ", "");
      if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) return new Response("unauthorized", { status: 401 });
      const slot = url.searchParams.get("slot") === "6h" ? "6h" : "daily";
      const results = await runSlot(env, slot === "6h" ? "0 */6 * * *" : "0 3 * * *");
      return Response.json({ slot, results });
    }
    if (url.pathname === "/lastrun" && req.method === "GET") {
      const obj = await env.DATA.get("_meta/lastrun.json");
      if (!obj) return new Response("no run recorded yet", { status: 404 });
      return new Response(obj.body, { headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname === "/status" && req.method === "GET") {
      const site = url.searchParams.get("site") ?? undefined;
      return Response.json(await getIndex(env, site));
    }
    return new Response("seasonal-refresh up. POST /run (Bearer AUTH_TOKEN) | GET /status?site=", { status: 200 });
  },
};
