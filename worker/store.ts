// R2 + D1 writers.
export type SnapshotMeta = { site: string; dataset: string; fetchedAt: string; validUntil?: string; source: string; bytes: number };

export async function putSnapshot(
  env: { DATA: R2Bucket; DB: D1Database },
  site: string,
  dataset: string,
  payload: unknown,
  validUntil?: string
): Promise<SnapshotMeta> {
  const fetchedAt = new Date().toISOString();
  const body = JSON.stringify({ fetchedAt, validUntil, payload });
  const key = `sites/${site}/${dataset}.json`;
  await env.DATA.put(key, body, {
    httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=3600" },
  });
  const meta: SnapshotMeta = {
    site,
    dataset,
    fetchedAt,
    validUntil,
    source: (payload as { source?: string }).source ?? "unknown",
    bytes: body.length,
  };
  await env.DB.prepare(
    `INSERT INTO snapshots (site, dataset, fetched_at, valid_until, source, bytes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (site, dataset) DO UPDATE SET fetched_at = ?, valid_until = ?, source = ?, bytes = ?`
  )
    .bind(site, dataset, fetchedAt, validUntil ?? null, meta.source, body.length, fetchedAt, validUntil ?? null, meta.source, body.length)
    .run();
  return meta;
}

export async function getIndex(env: { DB: D1Database }, site?: string): Promise<unknown> {
  const q = site
    ? env.DB.prepare("SELECT site, dataset, fetched_at, valid_until, source, bytes FROM snapshots WHERE site = ? ORDER BY dataset").bind(site)
    : env.DB.prepare("SELECT site, dataset, fetched_at, valid_until, source, bytes FROM snapshots ORDER BY site, dataset");
  return (await q.all()).results;
}

export async function getThsrcState(env: { DB: D1Database }): Promise<{ lastSummary: string | null; changedAt: string | null }> {
  const r = (await env.DB.prepare("SELECT last_summary, changed_at FROM thsrc_state WHERE id = 1").first()) as
    | { last_summary: string | null; changed_at: string | null }
    | null;
  return { lastSummary: r?.last_summary ?? null, changedAt: r?.changed_at ?? null };
}

export async function setThsrcState(env: { DB: D1Database }, summary: string, changed: boolean): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO thsrc_state (id, last_summary, changed_at) VALUES (1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET last_summary = ?, changed_at = ?`
  )
    .bind(summary, changed ? new Date().toISOString() : null, summary, changed ? new Date().toISOString() : null)
    .run();
}
