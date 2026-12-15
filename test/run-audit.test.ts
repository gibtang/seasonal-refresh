// Run-audit contract tests: every run must persist id, timestamp, status, full
// results payload, and error on failure (repo policy for seasonal-refresh runs).
import { describe, expect, it } from "vitest";
import { buildRunAudit, runAuditStatus, type RunResult } from "../worker/pure";
import { getRecentRunAudits, recordRunAudit } from "../worker/store";

const results: RunResult[] = [
  { site: "japan-like", dataset: "forecast", ok: true },
  { site: "japan-like", dataset: "fx", ok: true },
  { site: "vietnam-like", dataset: "holidays", ok: false, detail: "nager.date -> 429" },
];

describe("runAuditStatus", () => {
  it("all ok -> ok", () => {
    expect(runAuditStatus(results.filter((r) => r.ok))).toBe("ok");
  });
  it("mixed -> partial with failures kept", () => {
    expect(runAuditStatus(results)).toBe("partial");
  });
  it("all failed or empty -> failed", () => {
    expect(runAuditStatus(results.filter((r) => !r.ok))).toBe("failed");
    expect(runAuditStatus([])).toBe("failed");
  });
});

describe("buildRunAudit", () => {
  it("success run: ids, stamps, counts and the FULL results payload", () => {
    const start = Date.UTC(2026, 11, 15, 3, 0, 0);
    const a = buildRunAudit({ slot: "daily", results, startedMs: start, finishedMs: start + 12_340 });
    expect(a.runId).toBe(`daily:${new Date(start).toISOString()}`);
    expect(a.startedAt).toBe("2026-12-15T03:00:00.000Z");
    expect(a.finishedAt).toBe("2026-12-15T03:00:12.340Z");
    expect(a.durationMs).toBe(12_340);
    expect(a.status).toBe("partial");
    expect(a.okCount).toBe(2);
    expect(a.failCount).toBe(1);
    expect(a.error).toBeNull();
    // Failure payloads must survive into the stored JSON, not just counts.
    expect(JSON.parse(a.resultsJson)).toEqual(results);
  });

  it("crashed run: status crashed + error persisted", () => {
    const a = buildRunAudit({ slot: "6h", results: [], startedMs: 1000, finishedMs: 4500, error: "D1 unavailable" });
    expect(a.status).toBe("crashed");
    expect(a.error).toBe("D1 unavailable");
    expect(a.failCount).toBe(0);
    expect(a.runId).toBe(`6h:${new Date(1000).toISOString()}`);
  });
});

describe("recordRunAudit / getRecentRunAudits", () => {
  // Minimal D1Database stub capturing bound values (proves the SQL wiring).
  function stubDb() {
    const store: { sql: string; values: unknown[] }[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              run: async () => {
                store.push({ sql, values });
                return { success: true };
              },
            };
          },
        };
      },
    };
    return { env: { DB: db }, store };
  }

  it("inserts one row with every audit field bound in order", async () => {
    const { env, store } = stubDb();
    const a = buildRunAudit({ slot: "daily", results, startedMs: Date.UTC(2026, 11, 15, 3), finishedMs: Date.UTC(2026, 11, 15, 3, 0, 10) });
    await recordRunAudit(env as never, a);
    expect(store).toHaveLength(1);
    const { sql, values } = store[0];
    expect(sql).toContain("INSERT INTO run_audit");
    expect(values).toEqual([
      a.runId,
      a.slot,
      a.startedAt,
      a.finishedAt,
      a.durationMs,
      a.status,
      a.okCount,
      a.failCount,
      a.resultsJson,
      a.error,
    ]);
  });

  it("reader clamps limit and returns parsed results", async () => {
    let boundLimit: number | null = null;
    const db = {
      prepare(_sql: string) {
        return {
          bind(limit: number) {
            boundLimit = limit;
            return {
              run: async () => ({ success: true }),
              all: async () => ({
                results: [
                  {
                    run_id: "daily:x",
                    slot: "daily",
                    started_at: "2026-12-15T03:00:00.000Z",
                    finished_at: "2026-12-15T03:00:10.000Z",
                    duration_ms: 10_000,
                    status: "partial",
                    ok_count: 2,
                    fail_count: 1,
                    results_json: JSON.stringify(results),
                    error: null,
                  },
                ],
              }),
            };
          },
        };
      },
    };
    const rows = (await getRecentRunAudits({ DB: db } as never, 999)) as { status: string; results: RunResult[] }[];
    expect(boundLimit).toBe(100); // clamped
    expect(rows[0].status).toBe("partial");
    expect(rows[0].results[2]).toEqual({ site: "vietnam-like", dataset: "holidays", ok: false, detail: "nager.date -> 429" });
    expect((rows[0] as unknown as Record<string, unknown>).results_json).toBeUndefined();
  });
});
