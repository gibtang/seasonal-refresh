// seasonal-refresh worker entry: scheduled runs + manual trigger/status API.
import { SITES, type SiteCfg } from "./config";
import { UA, forecast, fx, holidays, holidaysGoogle, moonToday, sunTables, thsrcCheck } from "./fetchers";
import { formatRunReport, sendTelegram } from "./notify";
import { buildRunAudit } from "./pure";
import { getIndex, getRecentRunAudits, getThsrcState, putSnapshot, recordRunAudit, setThsrcState } from "./store";

type Env = {
  DATA: R2Bucket;
  DB: D1Database;
  AUTH_TOKEN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  THSRC_SEARCH_URL?: string;
};

type RunResult = { site: string; dataset: string; ok: boolean; detail?: string };

function isRunResult(value: unknown): value is RunResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.site === "string" &&
    typeof result.dataset === "string" &&
    typeof result.ok === "boolean" &&
    (result.detail === undefined || typeof result.detail === "string")
  );
}

const DETAIL_MAX = 300;
function detail(e: unknown): string {
  return String(e).slice(0, DETAIL_MAX);
}

async function refreshSite(env: Env, site: SiteCfg, results: RunResult[], year: number): Promise<void> {
  const add = (r: RunResult) => results.push(r);
  // Forecast
  try {
    await putSnapshot(env, site.key, "forecast", await forecast(site));
    add({ site: site.key, dataset: "forecast", ok: true });
  } catch (e) {
    add({ site: site.key, dataset: "forecast", ok: false, detail: detail(e) });
  }
  // Climate + bloom: ingested by GH Action (see scripts/climate-pull.mjs)
  // Holidays handled by sequential runHolidays()
  // Sun tables
  if (site.sunriseSpots) {
    try {
      const cc = site.holidayCC ?? "TW";
      await putSnapshot(env, site.key, "sun", sunTables(site, year, cc));
      add({ site: site.key, dataset: "sun", ok: true });
    } catch (e) {
      add({ site: site.key, dataset: "sun", ok: false, detail: detail(e) });
    }
  }
}

async function runShared(env: Env, results: RunResult[]): Promise<void> {
  const sites = Object.values(SITES);
  try {
    const data = await fx();
    const today = new Date().toISOString().slice(0, 10);
    for (const site of sites) {
      await putSnapshot(env, site.key, "fx", data, today);
      results.push({ site: site.key, dataset: "fx", ok: true });
    }
  } catch (e) {
    for (const site of sites) results.push({ site: site.key, dataset: "fx", ok: false, detail: detail(e) });
  }
  const moon = moonToday();
  for (const site of sites) {
    await putSnapshot(env, site.key, "moon", moon);
    results.push({ site: site.key, dataset: "moon", ok: true });
  }
}

async function runHolidays(env: Env, sites: SiteCfg[], results: RunResult[], year: number): Promise<void> {
  for (const site of sites) {
    if (!site.holidayCC && !site.holidayGoogle) continue;
    try {
      const payload = site.holidayGoogle
        ? await holidaysGoogle(site.holidayGoogle, year)
        : await holidays(site.holidayCC!, year);
      await putSnapshot(env, site.key, "holidays", payload);
      results.push({ site: site.key, dataset: "holidays", ok: true });
    } catch (e) {
      results.push({ site: site.key, dataset: "holidays", ok: false, detail: detail(e) });
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, 800);
    await promise;
  }
}

async function recordAudit(env: Env, slot: string, results: RunResult[], start: number, error?: unknown): Promise<void> {
  // Audit failure must never mask or break the run itself — best effort with a
  // Telegram nudge so a broken audit trail is still observable.
  try {
    await recordRunAudit(env, buildRunAudit({ slot, results, startedMs: start, finishedMs: Date.now(), error }));
  } catch (auditErr) {
    try {
      await sendTelegram(env, `seasonal-refresh run_audit write FAILED: ${String(auditErr).slice(0, 200)}`);
    } catch {
      // A failed audit alert must not mask the run's own outcome.
    }
  }
}

async function runSlot(env: Env, cron: string): Promise<RunResult[]> {
  const start = Date.now();
  const slot = cron === "0 23 * * *" ? "daily" : "6h";
  const year = new Date().getUTCFullYear(); // request scope — module-scope Date is unreliable in Workers
  const results: RunResult[] = [];
  try {
    const sites = Object.values(SITES);
    await runShared(env, results);
    // Climate + bloom come from GitHub Actions (scripts/climate-pull.mjs) — CF Workers
    // egress is hard-throttled (429) by Open-Meteo's archive API. Worker cron keeps
    // forecast/fx/moon/holidays/sun/THSRC only.
    for (let i = 0; i < sites.length; i += 4) {
      await Promise.all(sites.slice(i, i + 4).map((s) => refreshSite(env, s, results, year)));
    }
    // Holidays: nager.date returns empty bodies under concurrent load — run sequentially, paced
    await runHolidays(env, sites, results, year);
    if (slot === "daily") {
      try {
        results.push(await thsrcDetect(env));
      } catch (e) {
        results.push({ site: "taiwantrainprice", dataset: "thsrc", ok: false, detail: detail(e) });
      }
    }
    await sendTelegram(env, formatRunReport(slot, results, Date.now() - start));
    await env.DATA.put(
      "_meta/lastrun.json",
      JSON.stringify({ slot, finishedAt: new Date().toISOString(), durationMs: Date.now() - start, results }),
      { httpMetadata: { contentType: "application/json" } }
    );
    // Durable full-run audit: outcome + every failure payload land in D1 (repo policy),
    // not just the overwritten _meta/lastrun.json snapshot.
    await recordAudit(env, slot, results, start);
    return results;
  } catch (e) {
    // Capture partial dataset results and the original start time for cron and manual runs.
    await recordAudit(env, slot, results, start, e);
    throw e;
  }
}

async function thsrcDetect(env: Env): Promise<RunResult> {
  const apiUrl = env.THSRC_SEARCH_URL ?? "https://www.thsrc.com.tw/TimeTable/Search";
  const check = await thsrcCheck(apiUrl);
  const prev = await getThsrcState(env);
  const changed = prev.lastSummary !== null && prev.lastSummary !== check.summary;
  await setThsrcState(env, check.summary, changed);
  if (changed) {
    await sendTelegram(
      env,
      `THSRC change detected (previous check ${prev.changedAt ?? "?"}).\n` +
        `${check.trainCount} trains Taipei→Taichung; fares: ${check.fareLines.join("; ")}.\n` +
        `Verify and update taiwantrainprice.com data.\n${apiUrl}`
    );
  }
  return {
    site: "taiwantrainprice",
    dataset: "thsrc",
    ok: true,
    detail: changed ? "changed" : `${check.trainCount} trains, no change`,
  };
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runSlot(env, _event.cron).catch(async (e) => {
        await sendTelegram(env, `seasonal-refresh run CRASHED: ${String(e).slice(0, 300)}`);
      })
    );
  },

  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/run" && req.method === "POST") {
      const token = req.headers.get("Authorization")?.replace("Bearer ", "");
      if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) return new Response("unauthorized", { status: 401 });
      const slot = url.searchParams.get("slot") === "6h" ? "6h" : "daily";
      // Blocking: HTTP requests have no wall limit; client must keep the connection open.
      // (waitUntil dies ~30s after the response — do not fire-and-forget here.)
      const results = await runSlot(env, slot === "6h" ? "0 */6 * * *" : "0 3 * * *");
      return Response.json({ slot, results });
    }
    if (url.pathname === "/lastrun" && req.method === "GET") {
      const obj = await env.DATA.get("_meta/lastrun.json");
      if (!obj) return new Response("no run recorded yet", { status: 404 });
      return new Response(obj.body, { headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname === "/probe" && req.method === "GET") {
      const token = req.headers.get("Authorization")?.replace("Bearer ", "");
      if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) return new Response("unauthorized", { status: 401 });
      const target = url.searchParams.get("url");
      if (!target) return new Response("need url", { status: 400 });
      const r = await fetch(target, { headers: { "User-Agent": UA, Accept: "application/json" } });
      const body = await r.text();
      return new Response(JSON.stringify({ status: r.status, bytes: body.length, head: body.slice(0, 200) }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.pathname === "/ingest" && req.method === "POST") {
      const token = req.headers.get("Authorization")?.replace("Bearer ", "");
      if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) return new Response("unauthorized", { status: 401 });
      const body = (await req.json()) as { site: string; dataset: string; payload: unknown; validUntil?: string };
      if (!body.site || !body.dataset || body.payload === undefined) {
        return new Response("need site + dataset + payload", { status: 400 });
      }
      const meta = await putSnapshot(env, body.site, body.dataset, body.payload, body.validUntil);
      return Response.json({ ok: true, meta });
    }
    if (url.pathname === "/audit" && req.method === "POST") {
      const token = req.headers.get("Authorization")?.replace("Bearer ", "");
      if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) return new Response("unauthorized", { status: 401 });
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return new Response("invalid JSON", { status: 400 });
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return new Response("invalid run audit", { status: 400 });
      }
      const request = body as Record<string, unknown>;
      if (
        request.slot !== "climate" ||
        typeof request.runId !== "string" ||
        !request.runId ||
        typeof request.startedMs !== "number" ||
        !Number.isFinite(request.startedMs) ||
        typeof request.finishedMs !== "number" ||
        !Number.isFinite(request.finishedMs) ||
        request.finishedMs < request.startedMs ||
        !Array.isArray(request.results) ||
        !request.results.every(isRunResult) ||
        (request.error !== undefined && typeof request.error !== "string")
      ) {
        return new Response("invalid run audit", { status: 400 });
      }
      const audit = buildRunAudit({
        slot: "climate",
        results: request.results,
        startedMs: request.startedMs,
        finishedMs: request.finishedMs,
        ...(request.error === undefined ? {} : { error: request.error }),
      });
      audit.runId = request.runId;
      await recordRunAudit(env, audit);
      return Response.json({ ok: true, runId: audit.runId }, { status: 201 });
    }
    if (url.pathname === "/payload" && req.method === "GET") {
      const token = req.headers.get("Authorization")?.replace("Bearer ", "");
      if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) return new Response("unauthorized", { status: 401 });
      const site = url.searchParams.get("site");
      const dataset = url.searchParams.get("dataset");
      if (!site || !dataset) return new Response("need site + dataset", { status: 400 });
      const obj = await env.DATA.get(`sites/${site}/${dataset}.json`);
      if (!obj) return new Response("not found", { status: 404 });
      return new Response(obj.body, { headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname === "/status" && req.method === "GET") {
      const site = url.searchParams.get("site") ?? undefined;
      return Response.json(await getIndex(env, site));
    }
    if (url.pathname === "/runs" && req.method === "GET") {
      const limit = Number(url.searchParams.get("limit") ?? "20");
      return Response.json(await getRecentRunAudits(env, Number.isFinite(limit) ? limit : 20));
    }
    return new Response("seasonal-refresh up. POST /run (Bearer AUTH_TOKEN) | GET /lastrun | GET /status?site= | GET /runs?limit=", { status: 200 });
  },
};
