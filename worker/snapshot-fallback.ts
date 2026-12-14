// Reference implementation for the page-side stale-snapshot fallback contract
// (gibtang/seasonal-refresh#7). Copy this file ONCE per consuming repo — not per
// page — and resolve every R2 snapshot through it. Contract:
// docs/snapshot-fallback.md in gibtang/seasonal-refresh.

export type SnapshotEnvelope<T> = {
  fetchedAt: string; // ISO-8601 (UTC) — written by seasonal-refresh putSnapshot
  validUntil?: string; // ISO-8601 datetime, or YYYY-MM-DD (= inclusive UTC day)
  payload: T;
};

export type SnapshotState = "fresh" | "stale" | "missing";

// Max age by dataset before the bundled fallback must be rendered instead.
export const STALE_THRESHOLDS_H: Record<string, number> = {
  forecast: 24, // model output ages fast
  fx: 48, // open.er-api.com refreshes daily
};
export const DEFAULT_THRESHOLD_H = 168; // climate, bloom, holidays, sun, moon

export function thresholdHours(dataset: string): number {
  return STALE_THRESHOLDS_H[dataset] ?? DEFAULT_THRESHOLD_H;
}

// Date-only validUntil is inclusive through the end of that UTC day; a malformed
// stamp counts as expired rather than silently never-expiring.
function expired(validUntil: string | undefined, nowMs: number): boolean {
  if (!validUntil) return false;
  const t = Date.parse(validUntil);
  if (Number.isNaN(t)) return true;
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(validUntil) ? t + 86400000 : t;
  return nowMs >= deadline;
}

export function snapshotState(envelope: unknown, dataset: string, now: Date): SnapshotState {
  if (envelope === null || envelope === undefined) return "missing";
  const e = envelope as SnapshotEnvelope<unknown>;
  const fetched = Date.parse(e.fetchedAt ?? "");
  if (!e.fetchedAt || Number.isNaN(fetched)) return "stale";
  if (expired(e.validUntil, now.getTime())) return "stale";
  return now.getTime() - fetched <= thresholdHours(dataset) * 3600000 ? "fresh" : "stale";
}

// Pages call this for every snapshot and render `data` either way — never an
// empty section. On stale/missing they must show the bundled last-known value
// with a visible "as of <fetchedAt>" (or the fallback's own stamp) note.
export function resolveSnapshot<T>(
  envelope: unknown,
  dataset: string,
  now: Date,
  fallback: T
): { state: SnapshotState; data: T; fetchedAt: string | null } {
  const state = snapshotState(envelope, dataset, now);
  const e = (envelope ?? null) as SnapshotEnvelope<T> | null;
  const data = state === "fresh" && e ? e.payload : fallback;
  const fetchedAt =
    e && e.fetchedAt && !Number.isNaN(Date.parse(e.fetchedAt)) ? e.fetchedAt : null;
  return { state, data, fetchedAt };
}
