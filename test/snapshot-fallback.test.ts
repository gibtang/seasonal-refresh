// Contract tests for the stale-snapshot fallback helper (issue #7).
import { describe, expect, it } from "vitest";
import {
  DEFAULT_THRESHOLD_H,
  resolveSnapshot,
  snapshotState,
  thresholdHours,
  type SnapshotEnvelope,
} from "../worker/snapshot-fallback";

const T0 = Date.UTC(2026, 11, 15, 3, 0, 0); // 2026-12-15T03:00Z
const at = (ms: number) => new Date(T0 + ms);
const env = (fetchedBeforeT0Ms: number, validUntil?: string): SnapshotEnvelope<{ v: string }> => ({
  fetchedAt: new Date(T0 - fetchedBeforeT0Ms).toISOString(),
  validUntil,
  payload: { v: "live" },
});
const bundled = { v: "bundled" };

describe("thresholdHours", () => {
  it("forecast 24, fx 48, others 168", () => {
    expect(thresholdHours("forecast")).toBe(24);
    expect(thresholdHours("fx")).toBe(48);
    expect(thresholdHours("holidays")).toBe(168);
    expect(thresholdHours("unknown-dataset")).toBe(DEFAULT_THRESHOLD_H);
  });
});

describe("snapshotState age rules", () => {
  it("forecast: fresh under 24h, fresh exactly at 24h, stale beyond", () => {
    expect(snapshotState(env(23 * 3600000), "forecast", at(0))).toBe("fresh");
    expect(snapshotState(env(24 * 3600000), "forecast", at(0))).toBe("fresh"); // boundary inclusive
    expect(snapshotState(env(24 * 3600000 + 1), "forecast", at(0))).toBe("stale");
  });

  it("fx: fresh at 47h, stale at 49h", () => {
    expect(snapshotState(env(47 * 3600000), "fx", at(0))).toBe("fresh");
    expect(snapshotState(env(49 * 3600000), "fx", at(0))).toBe("stale");
  });

  it("holidays: fresh at 7d, stale after", () => {
    expect(snapshotState(env(7 * 86400000), "holidays", at(0))).toBe("fresh");
    expect(snapshotState(env(7 * 86400000 + 1), "holidays", at(0))).toBe("stale");
  });
});

describe("snapshotState validUntil rules", () => {
  it("past datetime validUntil overrides a fresh fetchedAt", () => {
    const e = env(3600000, new Date(T0 - 60000).toISOString());
    expect(snapshotState(e, "fx", at(0))).toBe("stale");
  });

  it("date-only validUntil is inclusive through end of that UTC day", () => {
    // fetched 2026-12-14T22:00Z, validUntil "2026-12-15": fresh at 15T00:00Z …
    const e = env(5 * 3600000, "2026-12-15");
    expect(snapshotState(e, "fx", at(3600000))).toBe("fresh"); // 03:01Z still inside the day
    // … and stale once the day has ended.
    expect(snapshotState(e, "fx", new Date(T0 + 24 * 3600000))).toBe("stale");
  });

  it("malformed fetchedAt is stale, malformed validUntil is expired", () => {
    expect(snapshotState({ fetchedAt: "not-a-date", payload: {} }, "fx", at(0))).toBe("stale");
    expect(snapshotState({ fetchedAt: "", payload: {} }, "fx", at(0))).toBe("stale");
    expect(snapshotState(env(0, "garbage"), "fx", at(0))).toBe("stale");
  });

  it("missing envelope is missing, not stale", () => {
    expect(snapshotState(null, "fx", at(0))).toBe("missing");
    expect(snapshotState(undefined, "fx", at(0))).toBe("missing");
  });
});

describe("resolveSnapshot", () => {
  it("fresh returns live payload with its fetchedAt", () => {
    const r = resolveSnapshot(env(3600000), "forecast", at(0), bundled);
    expect(r.state).toBe("fresh");
    expect(r.data).toEqual({ v: "live" });
    expect(r.fetchedAt).toBe(new Date(T0 - 3600000).toISOString());
  });

  it("stale returns the bundled fallback and keeps the stale stamp visible", () => {
    const r = resolveSnapshot(env(30 * 3600000), "forecast", at(0), bundled);
    expect(r.state).toBe("stale");
    expect(r.data).toEqual(bundled);
    expect(r.fetchedAt).not.toBeNull();
  });

  it("missing returns the fallback with a null fetchedAt (page shows the bundle's own stamp)", () => {
    const r = resolveSnapshot(null, "fx", at(0), bundled);
    expect(r.state).toBe("missing");
    expect(r.data).toEqual(bundled);
    expect(r.fetchedAt).toBeNull();
  });

  it("unparseable envelope object still resolves to the fallback", () => {
    const r = resolveSnapshot({ nope: true }, "climate", at(0), bundled);
    expect(r.state).toBe("stale");
    expect(r.data).toEqual(bundled);
    expect(r.fetchedAt).toBeNull();
  });
});
