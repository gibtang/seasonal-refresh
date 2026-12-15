import { describe, expect, it } from "vitest";
import { thsrcFixture as fixture } from "./fixtures/thsrc-fixture";
import { estimateBloom, moonPhase, nextFridayTaipei, sha256Hex, sunTimesUTC, thsrcFareLines, thsrcTimetableLines, yearSunTable, fmtLocal } from "../worker/pure";
import { SITES, type SiteCfg } from "../worker/config";
import { sunTables } from "../worker/fetchers";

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

describe("THSRC fingerprint extraction", () => {
  it("one sorted line per train from DepartureTable", () => {
    const lines = thsrcTimetableLines(fixture);
    expect(lines).toEqual([
      "0203 06:30-07:18",
      "0603 06:51-07:51",
      "0803 06:26-07:30",
    ]);
  });

  it("fare rows from PriceTable with real amounts", () => {
    expect(thsrcFareLines(fixture)).toEqual([
      "Business $1250/$625",
      "Coach $700/$350",
      "Unreserved $675/$335",
    ]);
    expect(thsrcFareLines({ data: null })).toEqual([]);
  });

  it("sha256Hex is stable and length-distinguishing is not required", async () => {
    expect(await sha256Hex("abc")).toHaveLength(64);
    expect(await sha256Hex("abc")).toBe(await sha256Hex("abc"));
    expect(await sha256Hex("abd")).not.toBe(await sha256Hex("abc"));
  });

  it("nextFridayTaipei anchors on Asia/Taipei (UTC+8) and rolls to the upcoming Friday", () => {
    // Wed 2026-12-16 00:30Z = Wed 08:30 Taipei → Friday 12/18.
    expect(nextFridayTaipei(new Date(Date.UTC(2026, 11, 16, 0, 30)))).toBe("2026/12/18");
    // Thu 20:00Z is already Friday 04:00 Taipei → same-day Friday 12/18.
    expect(nextFridayTaipei(new Date(Date.UTC(2026, 11, 17, 20, 0)))).toBe("2026/12/18");
    // Sat 04:00 Taipei → next Friday 12/25.
    expect(nextFridayTaipei(new Date(Date.UTC(2026, 11, 18, 20, 0)))).toBe("2026/12/25");
  });
});
