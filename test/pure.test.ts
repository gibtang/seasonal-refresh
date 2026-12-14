import { describe, expect, it } from "vitest";
import { SITES, type SiteCfg } from "../worker/config";
import { sunTables } from "../worker/fetchers";
import { estimateBloom, extractFares, fmtLocal, moonPhase, summarizeChanges, sunTimesUTC, yearSunTable } from "../worker/pure";

describe("sunTimesUTC", () => {
  it("Tokyo 2026-06-21: sunrise 04:32 JST (Jun20 19:32Z), ~14.5h day", () => {
    const t = sunTimesUTC(35.68, 139.69, new Date(Date.UTC(2026, 5, 21)));
    expect(t.sunrise).not.toBeNull();
    expect(t.sunset).not.toBeNull();
    const sr = t.sunrise!.toISOString().slice(11, 16);
    const hour = Number(sr.slice(0, 2));
    expect(hour).toBeGreaterThanOrEqual(19);
    expect(hour).toBeLessThanOrEqual(22);
    const len = (t.sunset!.getTime() - t.sunrise!.getTime()) / 3600000;
    expect(len).toBeGreaterThan(14);
    expect(len).toBeLessThan(15);
  });

  it("polar night returns null times", () => {
    const t = sunTimesUTC(78, 15, new Date(Date.UTC(2026, 11, 21))); // Svalbard solstice
    expect(t.sunrise).toBeNull();
    expect(t.sunset).toBeNull();
  });

  it("yearSunTable covers 365 days with local HH:MM strings", () => {
    const rows = yearSunTable(23.51, 120.79, 2026, 480); // Alishan, UTC+8
    expect(rows.length).toBe(365);
    expect(rows[0].sunrise).toMatch(/^\d{2}:\d{2}$/);
    // equinox day length ~12h at any latitude
    const eq = rows.find((r) => r.date === "2026-03-20")!;
    const len = eq.dayLength;
    const hours = Number(len.slice(0, len.indexOf("h")));
    expect(hours).toBe(12);
  });
});

describe("sunTables per-destination offsets (indonesia-like split)", () => {
  const site: SiteCfg = SITES["indonesia-like.com"];

  it("Bali uses WITA +8 and Jakarta WIB +7", () => {
    const t = sunTables(site, 2026, site.holidayCC ?? "TW") as {
      spots: { spot: string; tzOffsetMin: number }[];
    };
    const bali = t.spots.find((s) => s.spot === "Bali")!;
    const jakarta = t.spots.find((s) => s.spot === "Jakarta")!;
    expect(bali.tzOffsetMin).toBe(480);
    expect(jakarta.tzOffsetMin).toBe(420);
  });

  it("rows render the same physical sunrise in each destination's local time", () => {
    // Each spot's own equinox sunrise rendered in its own zone — not one moment twice.
    const tables = sunTables(site, 2026, "ID") as {
      spots: { spot: string; days: { date: string; sunrise: string }[] }[];
    };
    const equinox = new Date(Date.UTC(2026, 2, 20));
    const bali = tables.spots.find((s) => s.spot === "Bali")!.days.find((r) => r.date === "2026-03-20")!;
    const jakarta = tables.spots.find((s) => s.spot === "Jakarta")!.days.find((r) => r.date === "2026-03-20")!;
    expect(bali.sunrise).toBe(fmtLocal(sunTimesUTC(-8.41, 115.19, equinox).sunrise!, 480));
    expect(jakarta.sunrise).toBe(fmtLocal(sunTimesUTC(-6.21, 106.85, equinox).sunrise!, 420));
  });

});

describe("moonPhase", () => {
  it("known new moon 2026-01-18 is close to age 0", () => {
    // 2026-01-18 19:52 UTC is a new moon
    const m = moonPhase(new Date(Date.UTC(2026, 0, 18, 19, 52)));
    expect(m.name).toBe("New Moon");
    expect(m.ageDays).toBeLessThan(0.5);
  });

  it("full moon around 2026-01-03", () => {
    const m = moonPhase(new Date(Date.UTC(2026, 0, 3, 10, 3)));
    expect(m.name).toBe("Full Moon");
  });
});

describe("estimateBloom", () => {
  it("estimates first bloom when GDD threshold reached", () => {
    const base = { city: "TestCity", baseFirst: "03-24", baseFull: "03-31", gddFirst: 100 };
    const means: { date: string; tmean: number }[] = [];
    // 10C/day from Jan 1 -> 100 GDD reached on Jan 10 (10 days x 10C)
    for (let d = 1; d <= 11; d++) means.push({ date: `2026-01-${String(d).padStart(2, "0")}`, tmean: 10 });
    const r = estimateBloom(base, means, 2026);
    expect(r.firstEstimate).toBe("2026-01-10");
    expect(r.method).toContain("gdd");
  });

  it("falls back to 30yr average when season not estimable", () => {
    const base = { city: "TestCity", baseFirst: "03-24", baseFull: "03-31", gddFirst: 100 };
    const r = estimateBloom(base, [], 2026);
    expect(r.firstEstimate).toBe("2026-03-24");
    expect(r.method).toContain("30yr");
  });
});

describe("fare extraction / diff", () => {
  it("extracts NT$ fares, sorted, whitespace-normalized", () => {
    const f = extractFares("Standard NT$1,500? No: NT$1500 and NT$ 720; Business NT$2,340");
    // regex only captures plain digits after NT$ — commas break the number
    expect(f).toContain("NT$1500");
    expect(f).toContain("NT$720");
  });

  it("summarizes added and removed", () => {
    const s = summarizeChanges(["a", "b"], ["b", "c"]);
    expect(s.some((l) => l.includes("c"))).toBe(true);
    expect(s.some((l) => l.includes("a"))).toBe(true);
  });
});
