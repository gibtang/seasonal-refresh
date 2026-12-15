import { describe, expect, it } from "vitest";
import { buildClimateAuditRequest } from "../scripts/climate-run-audit.mjs";

describe("buildClimateAuditRequest", () => {
  it("preserves complete run identity, timestamps, and dataset results", () => {
    const results = [
      { site: "japan-like", dataset: "climate", ok: true },
      { site: "vietnam-like", dataset: "bloom", ok: false, detail: "archive -> 429" },
    ];

    expect(
      buildClimateAuditRequest({
        runId: "climate:123:2",
        startedMs: 1000,
        finishedMs: 2500,
        results,
      })
    ).toEqual({
      runId: "climate:123:2",
      slot: "climate",
      startedMs: 1000,
      finishedMs: 2500,
      results,
    });
  });

  it("retains bounded error detail for crashed runs", () => {
    const request = buildClimateAuditRequest({
      runId: "climate:123:2",
      startedMs: 1000,
      finishedMs: 2500,
      results: [],
      error: "D1 unavailable",
    });

    expect(request.error).toBe("D1 unavailable");
    expect(request.results).toEqual([]);
  });
});
