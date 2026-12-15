import { describe, expect, it } from "vitest";
import worker from "../worker/index";

function auditDb() {
  const rows: { sql: string; values: unknown[] }[] = [];
  const DB = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            run: async () => {
              rows.push({ sql, values });
              return { success: true };
            },
          };
        },
      };
    },
  };
  return { DB, rows };
}

async function postAudit(DB: unknown, body: unknown, token = "test-token") {
  return worker.fetch(
    new Request("https://worker.example/audit", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { AUTH_TOKEN: "test-token", DB } as never,
    {} as never
  );
}

describe("POST /audit", () => {
  it("stores full climate results and derives status/counts", async () => {
    const { DB, rows } = auditDb();
    const results = [
      { site: "japan-like", dataset: "climate", ok: true },
      { site: "vietnam-like", dataset: "bloom", ok: false, detail: "archive -> 429" },
    ];
    const response = await postAudit(DB, {
      runId: "climate:123:2",
      slot: "climate",
      startedMs: 1000,
      finishedMs: 2500,
      results,
    });

    expect(response.status).toBe(201);
    expect(rows).toHaveLength(1);
    expect(rows[0].sql).toContain("INSERT INTO run_audit");
    expect(rows[0].values).toEqual([
      "climate:123:2",
      "climate",
      new Date(1000).toISOString(),
      new Date(2500).toISOString(),
      1500,
      "partial",
      1,
      1,
      JSON.stringify(results),
      null,
    ]);
  });

  it("rejects unauthorized and malformed requests without writing", async () => {
    const { DB, rows } = auditDb();
    const unauthorized = await postAudit(DB, {}, "wrong-token");
    const malformed = await postAudit(DB, { slot: "climate", results: [] });

    expect(unauthorized.status).toBe(401);
    expect(malformed.status).toBe(400);
    expect(rows).toHaveLength(0);
  });
});
